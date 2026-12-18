import { GraphQLError } from 'graphql'
import {
  requireCatalogIds,
  requireCatalogRole,
  requireOwnRowOrUnclaimed,
} from '../lib/authz.js'
import { namePairsOf, namesForWrite } from '../lib/catalogNames.js'
import { descriptionForWrite } from '../lib/longText.js'
import { prisma } from '../lib/prisma.js'
import { setCatalogItems } from '../lib/setCatalogItems.js'
import { publishHouseholdChange } from '../lib/publishChange.js'
import { requireAuth } from '../context.js'
import type { Resolvers, Tag, TagType } from '../generated/graphql.js'
import type { TagColor } from '@prisma/client'

// ── Household scope (households H3a, task 3.7) ──
//
// Every read needs household role `member` and every write `manager`
// (design, *Household roles*), through `requireCatalogRole` (lib/authz.ts).
// Reads are filtered by the caller's household.
//
// Every write below that names an existing row then asks
// `requireOwnRowOrUnclaimed` (lib/authz.ts). It throws FORBIDDEN for a row of
// another household, so a refused call writes nothing. A `typeId` or
// `parentId` the tag will POINT AT goes through `requireCatalogIds`: another
// household's row is FORBIDDEN, and an id no row holds is BAD_USER_INPUT (as
// since `fix/catalog-write-scope`; before that it failed later, as a
// foreign-key error from Postgres). No call site here compares a `userId` or
// a `householdId`: root CLAUDE.md forbids that as an authorization check.
// Before 2026-11-04 these writes used `where: { id }` alone — see
// docs/global/bugs/2026-11-04-bug-unscoped-catalog-writes.md.
//
// ── Live events (households H3c-2 task D.4) ──
//
// Every write sends one household-level `CATALOG` event AFTER it has
// saved, for the household `requireCatalogRole` returned: every row here is
// written in that household. A call that is refused, finds nothing, or fails
// sends nothing, because nothing changed.

export const tagResolvers: Pick<Resolvers, 'Query' | 'Mutation' | 'Tag' | 'TagType'> = {
  // `names` is stored as a `Json` object and answered as a list of pairs
  // (catalog names in two languages, lib/catalogNames.ts).
  TagType: {
    names: (row) => namePairsOf((row as unknown as { names: unknown }).names),
  },
  Tag: {
    names: (row) => namePairsOf((row as unknown as { names: unknown }).names),
  },
  Query: {
    tagTypes: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.tagType.findMany({ where: { householdId } }) as unknown as Promise<TagType[]>
    },
    tags: async (_, __, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.tag.findMany({ where: { householdId } }) as unknown as Promise<Tag[]>
    },
    tagsByType: async (_, { typeId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.tag.findMany({ where: { householdId, typeId } }) as unknown as Promise<Tag[]>
    },
    tagCountByType: async (_, { typeId }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'member')
      return prisma.tag.count({ where: { householdId, typeId } })
    },
  },
  Mutation: {
    // The tag Items tab's Save (location Items tab plan PR L1). The rules
    // are on `setCatalogItems` (lib/setCatalogItems.ts).
    setTagItems: (_, { tagId, addItemIds, removeItemIds }, ctx) =>
      setCatalogItems(ctx, 'tag', tagId, addItemIds, removeItemIds),

    createTagType: async (_, { name, names, color, description }, ctx) => {
      requireAuth(ctx)
      const householdId = await requireCatalogRole(ctx, 'manager')
      const created = await prisma.tagType.create({
        data: { ...namesForWrite({ names, name }), ...descriptionForWrite({ description }), color: color as TagColor, householdId },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return created as unknown as TagType
    },
    updateTagType: async (_, { id, name, names, color, description }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'tagType', id, householdId)) === 'unclaimed') {
        throw new GraphQLError('TagType not found', { extensions: { code: 'NOT_FOUND' } })
      }
      // Only `name` (an old bundle) keeps the other languages, so it reads
      // the stored map first. Scoped by household, like the check above.
      const stored =
        names == null && name != null
          ? (await prisma.tagType.findFirst({ where: { id, householdId }, select: { names: true } }))?.names
          : undefined
      const data: Record<string, unknown> = { ...namesForWrite({ names, name, stored }), ...descriptionForWrite({ description }) }
      if (color !== undefined) data.color = color as TagColor
      let saved: unknown
      try {
        saved = await prisma.tagType.update({ where: { id }, data })
      } catch {
        throw new GraphQLError('TagType not found', { extensions: { code: 'NOT_FOUND' } })
      }
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return saved as TagType
    },
    deleteTagType: async (_, { id }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // The row check FIRST, so a refused call deletes none of the
      // household's own tags either. A missing type returns false, as before.
      if ((await requireOwnRowOrUnclaimed(ctx, 'tagType', id, householdId)) === 'unclaimed') return false
      // Cascade: delete all tags of this type (and their ItemTag rows via DB cascade), then delete the type.
      // Only the household's tags. Tag_typeId_fkey is ON DELETE NO ACTION (it
      // was RESTRICT before the add_households migration; both refuse here),
      // so if another household holds a tag of this type (`createTag` did not
      // check `typeId` before 2026-11-04), the type delete fails and this
      // returns false.
      //
      // ONE interactive transaction, so that failure also undoes the tag
      // cleanup. Before task 3.7's review the two writes ran on their own:
      // the household's tags were deleted, then the type delete failed, and
      // the caller got `false` with their tags gone. The error is caught
      // OUTSIDE the transaction: caught inside, the callback would return
      // normally and the cleanup would commit. Any error in either write
      // returns false, as a failed type delete always did.
      try {
        await prisma.$transaction(async (tx) => {
          await tx.tag.deleteMany({ where: { typeId: id, householdId } })
          await tx.tagType.delete({ where: { id } })
        })
      } catch {
        return false
      }
      // After the transaction has committed, never inside it.
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },
    createTag: async (_, { name, names, typeId, parentId, description }, ctx) => {
      requireAuth(ctx)
      const householdId = await requireCatalogRole(ctx, 'manager')
      // Before any read of the type or the parent: a refused `names` writes
      // nothing and reads nothing more.
      const nameData = { ...namesForWrite({ names, name }), ...descriptionForWrite({ description }) }
      await requireCatalogIds(ctx, householdId, 'tagType', [typeId])
      // `parentId: null` (or omitted) means a top-level tag, and is allowed.
      if (parentId != null) await requireCatalogIds(ctx, householdId, 'tag', [parentId])
      const created = await prisma.tag.create({
        data: { ...nameData, typeId, householdId, parentId: parentId ?? null },
      })
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return created as unknown as Tag
    },
    updateTag: async (_, { id, name, names, typeId, parentId, description }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      if ((await requireOwnRowOrUnclaimed(ctx, 'tag', id, householdId)) === 'unclaimed') {
        throw new GraphQLError('Tag not found', { extensions: { code: 'NOT_FOUND' } })
      }
      // `typeId: null` cannot be written (the column is NOT NULL), so it is
      // left to Prisma to refuse, as before.
      if (typeId != null) await requireCatalogIds(ctx, householdId, 'tagType', [typeId])
      if (parentId != null) await requireCatalogIds(ctx, householdId, 'tag', [parentId])
      // Only `name` (an old bundle) keeps the other languages, so it reads
      // the stored map first. Scoped by household, like the check above.
      const stored =
        names == null && name != null
          ? (await prisma.tag.findFirst({ where: { id, householdId }, select: { names: true } }))?.names
          : undefined
      const data: Record<string, unknown> = { ...namesForWrite({ names, name, stored }), ...descriptionForWrite({ description }) }
      if (typeId !== undefined) data.typeId = typeId
      // parentId: null means "unset parent"; undefined means "no change"
      if (parentId !== undefined) data.parentId = parentId ?? null
      let saved: unknown
      try {
        saved = await prisma.tag.update({ where: { id }, data })
      } catch {
        throw new GraphQLError('Tag not found', { extensions: { code: 'NOT_FOUND' } })
      }
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return saved as Tag
    },
    deleteTag: async (_, { id, deleteChildren }, ctx) => {
      const householdId = await requireCatalogRole(ctx, 'manager')
      // The ROOT is checked first, so a refused call changes nothing.
      const scope = await requireOwnRowOrUnclaimed(ctx, 'tag', id, householdId)
      // A missing tag keeps the results it had before: true with
      // deleteChildren (an empty bulk delete), false without (a failed delete).
      // Nothing was deleted either way, so no event.
      if (scope === 'unclaimed') return Boolean(deleteChildren)

      // The descendant walk and the orphaning step below are scoped to the
      // household's rows by a `householdId` FILTER, not a guard. They must be:
      // until 2026-11-04 `createTag` did not check `parentId`, so another
      // household's tag may sit under this one. That tag is not deleted and
      // not written here. When this root is deleted, Postgres sets its
      // `parentId` to null (Tag_parentId_fkey is ON DELETE SET NULL).
      if (deleteChildren) {
        // Collect all descendant IDs recursively, then delete in bulk
        const collectDescendants = async (parentId: string): Promise<string[]> => {
          const children = await prisma.tag.findMany({
            where: { parentId, householdId },
            select: { id: true },
          })
          const childIds = children.map((c) => c.id)
          const nested = await Promise.all(childIds.map(collectDescendants))
          return [...childIds, ...nested.flat()]
        }
        const descendantIds = await collectDescendants(id)
        // Every id here is the household's: the root passed the check above,
        // and the walk reads only the household's rows. So the bulk delete
        // below needs no filter of its own.
        const allIds = [id, ...descendantIds]
        // ItemTag rows are deleted by DB cascade (onDelete: Cascade on ItemTag.tag)
        await prisma.tag.deleteMany({ where: { id: { in: allIds } } })
        await publishHouseholdChange(ctx, ['CATALOG'], householdId)
        return true
      }

      // Orphan children: clear their parentId so they become top-level
      const orphaned = await prisma.tag.updateMany({
        where: { parentId: id, householdId },
        data: { parentId: null },
      })
      // ItemTag rows for this tag are deleted by DB cascade
      try {
        await prisma.tag.delete({ where: { id } })
      } catch {
        // The children were already moved to the top level. Other tabs
        // must see that, even though the tag itself is still there.
        if (orphaned.count > 0) await publishHouseholdChange(ctx, ['CATALOG'], householdId)
        return false
      }
      await publishHouseholdChange(ctx, ['CATALOG'], householdId)
      return true
    },
  },
}
