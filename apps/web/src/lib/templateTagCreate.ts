// Template tags the household does not have yet (catalog names, plan task
// P.4; since the template fill form, design
// docs/features/items/2026-12-04-template-fill-form-design.md, B3, B4, T16,
// T20, T25).
//
// Add Item (`NewItemDialog`) shows a template tag with no matching household
// tag as a "new" badge, and Create makes the selected ones before the item.
// This module decides WHAT is created and in which order (`templateTagPlan`, pure),
// and runs the creates in that order (`runTemplateTagPlan`, with the create
// functions handed in, so the order is tested without the UI).
//
// The rules:
// - A tag the household has (`matchTemplateTags`: a tag whose names equal
//   either template name; with several, the one under the template's tag
//   type) is used, never created again. That holds for a parent too.
// - A missing parent is created before its child, top-down, so each child
//   gets its parent's NEW id.
// - A created tag's type: its parent's type when it has a parent (so the
//   tag tree stays in one type); else the household tag type whose names
//   equal either template type name; else a new type, created first.
// - Every created row gets both template names, and its mirror `name` from
//   them (`mirrorName`).
//
// A create can fail half way (offline, a role taken away). The run stops at
// the first failure and returns the ids made so far with the error. Nothing
// is rolled back: the tags made so far stay in the household, the same as a
// tag made from the item Tags tab. Add Item then stops before the item.
//
// A rerun (template fill form, plan task F.4, design T16) passes the `made`
// map of the failed run back in. A planned row whose key is in `made` is not
// created again; its id is used, also as a parent or a type. The result's
// `made` holds the given map plus what this run made.
// The tags only, never `@/data/template`: the rest of the template loads on
// demand (`lib/templateLoader.ts`)
import { templateTags, templateTagTypes } from '@/data/template/tags'
import type { TemplateTag, TemplateTagType } from '@/data/template/types'
import {
  type LocalizedNames,
  mirrorName,
  NAME_LANGUAGES,
  namesEqual,
  type Tag,
  type TagColor,
  type TagType,
} from '@/types'
import { matchTemplateTags } from './applyTemplate'
import { rowNames } from './catalogNameRows'

/** An id the household has, or the key of a row this plan creates first */
export type PlanRef = { id: string } | { key: string }

export interface PlannedTagType {
  key: string
  names: Required<LocalizedNames>
  color: TagColor
}

export interface PlannedTag {
  key: string
  names: Required<LocalizedNames>
  type: PlanRef
  /** Left out: a top-level tag */
  parent?: PlanRef
  /**
   * `true`: the person chose it, so the item gets it. `false`: it is made
   * only because a chosen tag needs it as a parent.
   */
  chosen: boolean
}

export interface TemplateTagPlan {
  /** Created first */
  tagTypes: PlannedTagType[]
  /** Created after the types, each parent before its children */
  tags: PlannedTag[]
}

type HouseholdTag = Pick<Tag, 'id' | 'name' | 'names' | 'typeId'>
type HouseholdTagType = Pick<TagType, 'id' | 'name' | 'names'>

const templateTag = (key: string): TemplateTag | undefined =>
  templateTags.find((tag) => tag.key === key)

const templateType = (key: string): TemplateTagType | undefined =>
  templateTagTypes.find((type) => type.key === key)

/**
 * What to create for the chosen missing template tags (by key). A key the
 * household already has is skipped; an unknown key is ignored.
 */
export function templateTagPlan(
  chosenKeys: readonly string[],
  tags: readonly HouseholdTag[],
  tagTypes: readonly HouseholdTagType[],
): TemplateTagPlan {
  const plan: TemplateTagPlan = { tagTypes: [], tags: [] }
  const chosen = new Set(chosenKeys)
  // Each key's place in the plan: an existing tag id, or the planned row
  const placed = new Map<string, PlanRef>()

  const existingTag = (key: string): string | undefined =>
    matchTemplateTags([key], tags, tagTypes)[0]?.tagId

  const typeRef = (key: string): PlanRef | undefined => {
    const template = templateType(key)
    if (!template) return undefined
    const match = tagTypes.find((type) =>
      NAME_LANGUAGES.some((lang) =>
        namesEqual(rowNames(type), template.names[lang]),
      ),
    )
    if (match) return { id: match.id }
    if (!plan.tagTypes.some((type) => type.key === key)) {
      plan.tagTypes.push({
        key,
        names: { ...template.names },
        color: template.color,
      })
    }
    return { key }
  }

  // The type a tag would get: its parent's when it has one
  const typeOfRef = (ref: PlanRef): PlanRef | undefined => {
    if ('id' in ref) {
      const tag = tags.find((candidate) => candidate.id === ref.id)
      return tag ? { id: tag.typeId } : undefined
    }
    return plan.tags.find((tag) => tag.key === ref.key)?.type
  }

  const place = (key: string): PlanRef | undefined => {
    const known = placed.get(key)
    if (known) return known
    const existing = existingTag(key)
    if (existing !== undefined) {
      const ref = { id: existing }
      placed.set(key, ref)
      return ref
    }
    const template = templateTag(key)
    if (!template) return undefined
    // The parent first, so it lands earlier in `plan.tags`
    const parent =
      template.parentKey !== undefined ? place(template.parentKey) : undefined
    const type = (parent && typeOfRef(parent)) ?? typeRef(template.typeKey)
    if (!type) return undefined
    const ref = { key }
    plan.tags.push({
      key,
      names: { ...template.names },
      type,
      ...(parent ? { parent } : {}),
      chosen: chosen.has(key),
    })
    placed.set(key, ref)
    return ref
  }

  for (const key of chosenKeys) place(key)
  return plan
}

/** The two creates the run needs (the hooks' `mutateAsync`) */
export interface CreateTemplateTagsActions {
  createTagType: (input: {
    name: string
    names: LocalizedNames
    color: TagColor
  }) => Promise<{ id: string } | undefined>
  createTag: (input: {
    name: string
    names: LocalizedNames
    typeId: string
    parentId?: string
  }) => Promise<{ id: string } | undefined>
}

/**
 * The rows made so far, by template key. Two maps, because a tag type key
 * and a tag key are different lists (`category` is a type key only).
 */
export interface TemplateTagMade {
  tagTypes: Record<string, string>
  tags: Record<string, string>
}

export interface TemplateTagRunResult {
  /** The `made` map given, plus the rows this run made (parents included) */
  made: TemplateTagMade
  /** The first failure; the run stopped there. `undefined`: all made. */
  error: unknown
}

/**
 * Creates the plan's rows in order: the types, then the tags. A row whose
 * key is in `made` is skipped and its id used. Stops at the first failure
 * (see the header). Never throws. Does not change the `made` it is given.
 */
export async function runTemplateTagPlan(
  plan: TemplateTagPlan,
  actions: CreateTemplateTagsActions,
  made: TemplateTagMade = { tagTypes: {}, tags: {} },
): Promise<TemplateTagRunResult> {
  const typeIds: Record<string, string> = { ...made.tagTypes }
  const tagIds: Record<string, string> = { ...made.tags }
  const resolve = (ref: PlanRef, ids: Record<string, string>) =>
    'id' in ref ? ref.id : ids[ref.key]
  const result = (error: unknown): TemplateTagRunResult => ({
    made: { tagTypes: typeIds, tags: tagIds },
    error,
  })
  try {
    for (const type of plan.tagTypes) {
      if (typeIds[type.key] !== undefined) continue
      const created = await actions.createTagType({
        name: mirrorName(type.names),
        names: { ...type.names },
        color: type.color,
      })
      if (!created) throw new Error(`The tag type ${type.key} was not created`)
      typeIds[type.key] = created.id
    }
    for (const tag of plan.tags) {
      if (tagIds[tag.key] !== undefined) continue
      const typeId = resolve(tag.type, typeIds)
      const parentId = tag.parent ? resolve(tag.parent, tagIds) : undefined
      if (typeId === undefined || (tag.parent && parentId === undefined)) {
        throw new Error(`The tag ${tag.key} has no type or parent id`)
      }
      const created = await actions.createTag({
        name: mirrorName(tag.names),
        names: { ...tag.names },
        typeId,
        ...(parentId !== undefined ? { parentId } : {}),
      })
      if (!created) throw new Error(`The tag ${tag.key} was not created`)
      tagIds[tag.key] = created.id
    }
  } catch (error) {
    return result(error)
  }
  return result(undefined)
}
