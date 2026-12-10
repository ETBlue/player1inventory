import type { LocalizedNames } from '@p1i/types'
import { HOUSEHOLD, TAGS } from '../documents.js'
import { type HouseholdRow, type NamePair, namesMap, type PlaceRef, placeRef, type QueryRunner } from '../shared.js'

// The `list_tags` tool (catalog templates plan PR M1, task M1.6; design 9.5).
// Input `{}`. Every tag type and tag of the household, so an agent can read a
// tag, its type and its parent (`get_shopping_needs` gives each item's
// `tagIds`). Read through `runQuery`, like every read tool.

interface TagTypeQueryRow {
  id: string
  names: NamePair[]
  description?: string | null
}

interface TagQueryRow extends TagTypeQueryRow {
  typeId: string
  parentId: string | null
}

export interface ListTagsAnswer {
  household: PlaceRef
  tagTypes: { id: string; names: LocalizedNames; description: string | null }[]
  tags: { id: string; names: LocalizedNames; description: string | null; typeId: string; parentId: string | null }[]
}

/** The answer from the query results. Pure. */
export function shapeTags(household: HouseholdRow, types: readonly TagTypeQueryRow[], tags: readonly TagQueryRow[]): ListTagsAnswer {
  return {
    household: placeRef(household),
    tagTypes: types.map((t) => ({ id: t.id, names: namesMap(t.names), description: t.description ?? null })),
    tags: tags.map((t) => ({
      id: t.id,
      names: namesMap(t.names),
      description: t.description ?? null,
      typeId: t.typeId,
      parentId: t.parentId ?? null,
    })),
  }
}

export async function listTags(query: QueryRunner): Promise<ListTagsAnswer> {
  const [{ household }, { tagTypes, tags }] = await Promise.all([
    query<{ household: HouseholdRow }>(HOUSEHOLD),
    query<{ tagTypes: TagTypeQueryRow[]; tags: TagQueryRow[] }>(TAGS),
  ])
  return shapeTags(household, tagTypes, tags)
}
