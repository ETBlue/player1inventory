// Template tags the household does not have yet (catalog names, plan task
// P.4; design *Tags that do not exist yet*).
//
// The apply dialog lists a template tag with no matching household tag as
// "not in this household yet". When the person chooses some of them, a
// second dialog (`CreateTemplateTagsDialog`) asks to create them. This
// module decides WHAT is created and in which order (`templateTagPlan`, pure),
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
// tag made from the item Tags tab. The caller says so and applies the rest.
import {
  type TemplateTag,
  type TemplateTagType,
  templateTags,
  templateTagTypes,
} from '@/data/template'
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

export interface TemplateTagRunResult {
  /** The new tag ids by template key (parents included) */
  tagIds: Record<string, string>
  /** The first failure; the run stopped there. `undefined`: all made. */
  error: unknown
}

/**
 * Creates the plan's rows in order: the types, then the tags. Stops at the
 * first failure (see the header). Never throws.
 */
export async function runTemplateTagPlan(
  plan: TemplateTagPlan,
  actions: CreateTemplateTagsActions,
): Promise<TemplateTagRunResult> {
  const typeIds: Record<string, string> = {}
  const tagIds: Record<string, string> = {}
  const resolve = (ref: PlanRef, ids: Record<string, string>) =>
    'id' in ref ? ref.id : ids[ref.key]
  try {
    for (const type of plan.tagTypes) {
      const created = await actions.createTagType({
        name: mirrorName(type.names),
        names: { ...type.names },
        color: type.color,
      })
      if (!created) throw new Error(`The tag type ${type.key} was not created`)
      typeIds[type.key] = created.id
    }
    for (const tag of plan.tags) {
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
    return { tagIds, error }
  }
  return { tagIds, error: undefined }
}
