import { type NamedRow, shownName } from '@/lib/catalogNameRows'
import type { Language } from '@/lib/language'
import { buildDepthFirstTagList, getTagAndDescendantIds } from '@/lib/tagUtils'
import type { FilterConfig, Item, Tag, TagType } from '@/types'
import { consumableRuleOf, isConsumable } from '@/types'

/**
 * Returns true if `item` matches the given `filterConfig`.
 *
 * Tag filter:  OR within the same tag type, AND between different tag types.
 *              Selected tags are expanded to include all their descendants.
 * Vendor filter: OR within vendors.
 * Recipe filter: OR within recipes.
 * Consumable rule: the item's Consumable flag must have the rule's value. No
 *              rule (or a value that is not a rule) keeps every item.
 */
export function matchesFilterConfig(
  item: Item,
  filterConfig: FilterConfig,
  recipes: { id: string; items: { itemId: string }[] }[],
  tags: Tag[],
): boolean {
  const { tagIds = [], vendorIds = [], recipeIds = [] } = filterConfig
  // Normalize null to [] — FilterConfig fields may be null in backed-up JSONs;
  // destructuring defaults only apply to undefined, not null.
  const safeTagIds = tagIds ?? []
  const safeVendorIds = vendorIds ?? []
  const safeRecipeIds = recipeIds ?? []

  // Consumable rule (shelf consumable design, section 4). An item with no
  // stored value counts as consumable (`isConsumable`).
  const rule = consumableRuleOf(filterConfig.consumable)
  if (rule && isConsumable(item) !== (rule === 'consumable')) return false

  // Tag filter: OR within same tag type, AND between different tag types.
  // Group selected tag IDs by their type, then require the item to match at
  // least one tag per type (OR within type) for every type that has selections
  // (AND between types).
  if (safeTagIds.length > 0) {
    const tagIdsByType = new Map<string, string[]>()
    for (const tagId of safeTagIds) {
      const tag = tags.find((t) => t.id === tagId)
      if (tag) {
        const existing = tagIdsByType.get(tag.typeId) ?? []
        tagIdsByType.set(tag.typeId, [...existing, tagId])
      }
    }
    for (const typeTagIds of tagIdsByType.values()) {
      // Expand each selected tag to include all its descendants, so selecting a
      // parent tag also matches items that carry a child or grandchild tag.
      const expandedIds = new Set(
        typeTagIds.flatMap((id) => getTagAndDescendantIds(id, tags)),
      )
      if (!item.tagIds.some((tid) => expandedIds.has(tid))) return false
    }
  }

  // Vendor filter: OR within vendors
  if (
    safeVendorIds.length > 0 &&
    !safeVendorIds.some((vid) => (item.vendorIds ?? []).includes(vid))
  ) {
    return false
  }

  // Recipe filter: OR within recipes
  if (safeRecipeIds.length > 0) {
    const inRecipe = safeRecipeIds.some((rid) => {
      const recipe = recipes.find((r) => r.id === rid)
      return recipe?.items.some((ri) => ri.itemId === item.id)
    })
    if (!inRecipe) return false
  }

  return true
}

export interface FilterAxisOption {
  id: string
  name: string
  /**
   * 0 for an id the rule names. On a tag axis, the named tag's children follow it with
   * depth 1, grandchildren with depth 2, and so on. Vendor and recipe options are always 0.
   */
  depth: number
}

export interface FilterAxis {
  /**
   * Stable key: the tagTypeId for a tag axis, 'vendor' / 'recipe' /
   * 'consumable' for the other three.
   */
  key: string
  /**
   * A 'consumable' axis has ONE option: its id is the shelf's rule
   * (`'consumable'` or `'notConsumable'`) and its name is `''` (the dialog
   * translates it). It always comes first.
   */
  kind: 'consumable' | 'tag' | 'vendor' | 'recipe'
  /**
   * Tag axes only — the tag TYPE's name, which is what makes a shelf filtering on two
   * tag types legible ("Category" / "Storage"). The other two kinds carry no name here;
   * the dialog translates their labels, because a pure function must not call `t`.
   */
  typeName?: string
  /**
   * Resolvable options only, in `filterConfig` order. Never contains a dangling id.
   * On a tag axis each named tag is followed by its descendants (see `tagAxisOptions`).
   */
  options: FilterAxisOption[]
  /**
   * Set when the item ALREADY satisfies this axis — the configured id that does it.
   * An axis with `metBy` is rendered read-only and is never written.
   */
  metBy?: string
}

/**
 * Whether ANY item could be made to match this config by adding tags/vendors/recipes.
 *
 * Item-independent on purpose — it is a property of the SHELF, so `ShelfDetailView`
 * decides once per shelf whether the tail's bucket 2 gets an actionable `groupAction`
 * or keeps the inert `groupNote`. `ItemSearchTail`'s `groupAction` is one descriptor for
 * the whole section, so a per-row fallback was never available.
 *
 * An axis is unsatisfiable when every id on it points at a deleted entity. We will not
 * write a dangling vendorId onto an item merely to satisfy `matchesFilterConfig`'s
 * `includes` check, and a deleted recipe has no row to append to.
 *
 * TAG axes are never unsatisfiable: `matchesFilterConfig` resolves each configured tag id
 * through `tags.find` and skips the misses, so an all-dangling tag axis creates no entry
 * in `tagIdsByType` and is not a constraint at all.
 */
export function isFilterConfigSatisfiable(
  filterConfig: FilterConfig,
  vendors: { id: string }[],
  recipes: { id: string }[],
): boolean {
  const vendorIds = filterConfig.vendorIds ?? []
  const recipeIds = filterConfig.recipeIds ?? []

  // Recipes hold consumable items only, so a "Not consumable" shelf with a
  // recipe rule can hold nothing (shelf consumable decision C15).
  if (
    consumableRuleOf(filterConfig.consumable) === 'notConsumable' &&
    recipeIds.length > 0
  ) {
    return false
  }
  if (
    vendorIds.length > 0 &&
    !vendorIds.some((id) => vendors.some((v) => v.id === id))
  ) {
    return false
  }
  if (
    recipeIds.length > 0 &&
    !recipeIds.some((id) => recipes.some((r) => r.id === id))
  ) {
    return false
  }
  return true
}

/**
 * Breaks a shelf's `filterConfig` into the axes a press must satisfy for one item.
 *
 * `matchesFilterConfig` ANDs across tags/vendors/recipes and ANDs BETWEEN tag types
 * (OR only WITHIN a type), so one axis per tag type is exactly the granularity at which
 * a user choice is meaningful — and exactly the granularity at which skipping one leaves
 * the item still not matching.
 *
 * Axes carrying `metBy` are already satisfied and MUST NOT be written: adding a second
 * tag of a type the item is already tagged with over-assigns, which is the failure mode
 * the design rejected auto-apply-all for.
 *
 * The met checks mirror `matchesFilterConfig` clause for clause — including descendant
 * expansion on tags — because "every axis met" must mean exactly "the item matches".
 * `shelfUtils.test.ts`'s "agrees with matchesFilterConfig" block pins that equivalence
 * directly, in both directions, across several items (all-met, tag-unmet, vendor-unmet,
 * descendant-met) — not just the all-met case, which an always-`metBy` implementation
 * would also satisfy without actually mirroring anything.
 *
 * `language` is the app language. The dialog shows tag type, tag, vendor and
 * recipe names in it (catalog names, plan task D.3), and the tag options are
 * sorted by those names (task D.4). This file cannot call a hook, so the
 * caller passes `useAppLanguage()`.
 */
export function deriveFilterAxes(
  item: Item,
  filterConfig: FilterConfig,
  tags: Tag[],
  tagTypes: TagType[],
  vendors: Array<{ id: string } & NamedRow>,
  recipes: Array<{ id: string; items: { itemId: string }[] } & NamedRow>,
  language: Language,
): FilterAxis[] {
  const nameOf = (row: NamedRow) => shownName(row, language)
  const { tagIds = [], vendorIds = [], recipeIds = [] } = filterConfig
  const safeTagIds = tagIds ?? []
  const safeVendorIds = vendorIds ?? []
  const safeRecipeIds = recipeIds ?? []
  const axes: FilterAxis[] = []

  // Consumable — FIRST, because it decides whether a recipe axis below it
  // can be written (shelf consumable decision C13). Met when the item
  // already has the rule's value, the same check as `matchesFilterConfig`.
  const rule = consumableRuleOf(filterConfig.consumable)
  if (rule) {
    const met = isConsumable(item) === (rule === 'consumable')
    axes.push({
      key: 'consumable',
      kind: 'consumable',
      options: [{ id: rule, name: '', depth: 0 }],
      ...(met ? { metBy: rule } : {}),
    })
  }

  // Tags — one axis per TYPE, in first-appearance order of the configured ids.
  const tagIdsByType = new Map<string, string[]>()
  for (const tagId of safeTagIds) {
    const tag = tags.find((t) => t.id === tagId)
    if (!tag) continue
    tagIdsByType.set(tag.typeId, [
      ...(tagIdsByType.get(tag.typeId) ?? []),
      tagId,
    ])
  }
  // The whole tag tree, built once, and only when there is a tag axis.
  const tree =
    tagIdsByType.size > 0 ? buildDepthFirstTagList(tags, language) : []
  for (const [typeId, typeTagIds] of tagIdsByType) {
    const metBy = typeTagIds.find((id) =>
      getTagAndDescendantIds(id, tags).some((expanded) =>
        item.tagIds.includes(expanded),
      ),
    )
    axes.push({
      key: typeId,
      kind: 'tag',
      typeName: nameOf(tagTypes.find((tt) => tt.id === typeId) ?? {}),
      options: tagAxisOptions(typeTagIds, tags, tree, nameOf),
      ...(metBy ? { metBy } : {}),
    })
  }

  if (safeVendorIds.length > 0) {
    // The met check uses EVERY configured id (mirroring matchesFilterConfig), while the
    // options offer only resolvable vendors — we read a dangling id as satisfying, but
    // never write one.
    const metBy = safeVendorIds.find((id) =>
      (item.vendorIds ?? []).includes(id),
    )
    axes.push({
      key: 'vendor',
      kind: 'vendor',
      options: safeVendorIds.flatMap((id) => {
        const vendor = vendors.find((v) => v.id === id)
        return vendor ? [{ id, name: nameOf(vendor), depth: 0 }] : []
      }),
      ...(metBy ? { metBy } : {}),
    })
  }

  if (safeRecipeIds.length > 0) {
    const metBy = safeRecipeIds.find((id) =>
      recipes
        .find((r) => r.id === id)
        ?.items.some((ri) => ri.itemId === item.id),
    )
    axes.push({
      key: 'recipe',
      kind: 'recipe',
      options: safeRecipeIds.flatMap((id) => {
        const recipe = recipes.find((r) => r.id === id)
        return recipe ? [{ id, name: nameOf(recipe), depth: 0 }] : []
      }),
      ...(metBy ? { metBy } : {}),
    })
  }

  return axes
}

/**
 * The options of one tag axis: each tag the rule names, followed by its children and
 * grandchildren, in the order the tag settings page shows them (`buildDepthFirstTagList`,
 * which sorts each level by name with `sortTagsByName`).
 *
 * Any of them can be picked. A descendant still makes the item match the shelf, because
 * `matchesFilterConfig` expands each named tag to its descendants.
 *
 * A named tag that is also a descendant of another named tag of the same axis is listed
 * once, under its ancestor, not again as its own top entry.
 *
 * `tree` is `buildDepthFirstTagList(tags, language)`: every tag, parent before children, with its
 * depth from the top of the tree. A subtree is the named tag's row plus the rows after it
 * that are deeper than it.
 */
function tagAxisOptions(
  namedIds: string[],
  tags: Tag[],
  tree: Array<Tag & { depth: number }>,
  nameOf: (row: NamedRow) => string,
): FilterAxisOption[] {
  const roots = namedIds.filter(
    (id) =>
      !namedIds.some(
        (other) =>
          other !== id && getTagAndDescendantIds(other, tags).includes(id),
      ),
  )
  const options: FilterAxisOption[] = []
  for (const rootId of roots) {
    const start = tree.findIndex((t) => t.id === rootId)
    const rootRow = tree[start]
    if (!rootRow) {
      // Not reachable from the top of the tree (a broken parent chain). Offer the
      // named tag alone, as before this feature.
      const tag = tags.find((t) => t.id === rootId)
      if (tag) options.push({ id: tag.id, name: nameOf(tag), depth: 0 })
      continue
    }
    options.push({ id: rootRow.id, name: nameOf(rootRow), depth: 0 })
    for (let i = start + 1; i < tree.length; i++) {
      const row = tree[i]
      if (!row || row.depth <= rootRow.depth) break
      options.push({
        id: row.id,
        name: nameOf(row),
        depth: row.depth - rootRow.depth,
      })
    }
  }
  return options
}

export interface FilterPicks {
  /** One chosen tag id per unmet tag axis. */
  tagIds: string[]
  /** The chosen vendor id, when the vendor axis was unmet. */
  vendorId?: string
  /** The chosen recipe id, when the recipe axis was unmet. */
  recipeId?: string
  /**
   * The Consumable value to write, when the consumable axis was unmet:
   * `true` for "Mark as consumable", `false` for "Mark as not consumable".
   */
  consumable?: boolean
}

/**
 * The picks that need no user input: every UNMET axis whose rule names exactly one id
 * (one depth-0 option). On a tag axis that named tag is picked even when its children
 * are offered below it (owner decision, 2026-11-25).
 *
 * The design's rule is "an axis offering exactly one option needs no interaction —
 * pre-select it" — `ShelfFilterPicksDialog` seeds its initial state with this, so a
 * single-option axis renders its radio group already checked and Confirm is enabled
 * immediately. `ShelfDetailView` no longer calls this itself: it used to apply these
 * picks directly and skip the dialog entirely when they covered every unmet axis, but
 * the designer reversed that bypass (2026-08-28) — the dialog is a double-confirm step,
 * not only a disambiguation step, and now always opens. See the dated addendum in
 * docs/features/items/2026-08-26-unified-item-search-design.md's "Filter shelves"
 * section.
 *
 * Met axes are never included: they are already satisfied, and re-writing one would add a
 * second tag of a type the item is already tagged with.
 */
export function defaultPicksFor(axes: FilterAxis[]): FilterPicks {
  const tagIds: string[] = []
  let vendorId: string | undefined
  let recipeId: string | undefined
  let consumable: boolean | undefined

  for (const axis of axes) {
    if (axis.metBy !== undefined) continue
    // Count only the ids the rule NAMES (depth 0). A tag axis naming one tag with
    // children still has one depth-0 option, and that tag is the default, so pressing
    // Add gives the same result as before child tags were offered. Vendor and recipe
    // options are all depth 0, so for them this is "exactly one option", as before.
    const named = axis.options.filter((o) => o.depth === 0)
    if (named.length !== 1) continue
    const onlyOption = named[0]
    if (!onlyOption) continue

    if (axis.kind === 'tag') {
      tagIds.push(onlyOption.id)
    } else if (axis.kind === 'vendor') {
      vendorId = onlyOption.id
    } else if (axis.kind === 'recipe') {
      recipeId = onlyOption.id
    } else if (axis.kind === 'consumable') {
      // The axis has one option, which cannot be turned off (C13).
      consumable = onlyOption.id === 'consumable'
    }
  }

  return {
    tagIds,
    ...(vendorId ? { vendorId } : {}),
    ...(recipeId ? { recipeId } : {}),
    ...(consumable !== undefined ? { consumable } : {}),
  }
}

/**
 * How many filter OPTIONS a shelf's `filterConfig` selects — the total number of
 * individual badges toggled on across the Filters tab's three sections
 * (`tagIds` + `vendorIds` + `recipeIds`), plus 1 for a Consumable rule
 * (shelf consumable decision C22), so a consumable-only shelf does not read
 * "0 filters".
 *
 * Deliberately NOT the number of AXES `deriveFilterAxes` produces: that collapses
 * every tag of one tag type into a single axis, so a shelf selecting two tags of
 * the same type plus a vendor would report 2 where the user toggled 3 badges. The
 * settings shelf row is a tally of the user's own selections, so options is the
 * right unit.
 *
 * Fields are normalised with `?? []` rather than destructuring defaults: a
 * `filterConfig` restored from a backed-up JSON may carry `null` on any of the
 * three arrays, and a destructuring default only covers `undefined`. An absent
 * `filterConfig` counts as 0.
 */
export function countSelectedFilters(
  filterConfig: FilterConfig | undefined,
): number {
  if (!filterConfig) return 0
  const { tagIds, vendorIds, recipeIds } = filterConfig
  return (
    (tagIds ?? []).length +
    (vendorIds ?? []).length +
    (recipeIds ?? []).length +
    (consumableRuleOf(filterConfig.consumable) ? 1 : 0)
  )
}

/**
 * The ONE place that builds a shelf's `filterConfig` from the stored one and a
 * change (shelf consumable decision C21). The Filters tab, the shelf's Info
 * tab and `AddShelfDialog` use it, so a new key cannot be lost in one of
 * three hand-made copies.
 *
 * - A key the patch HAS wins, also when its value is `undefined`. So
 *   `{ consumable: undefined }` means "All" and removes the rule.
 * - A key the patch does not have is kept from `base`.
 * - An empty id list is left out, as before. A value that is not a rule
 *   (`consumableRuleOf`) is left out too.
 */
export type FilterConfigPatch = {
  [K in keyof FilterConfig]?: FilterConfig[K] | undefined
}

export function buildFilterConfig(
  base: FilterConfig | undefined,
  patch: FilterConfigPatch,
): FilterConfig {
  const from = <K extends keyof FilterConfig>(
    key: K,
  ): FilterConfig[K] | undefined => (key in patch ? patch[key] : base?.[key])
  const ids = (key: 'tagIds' | 'vendorIds' | 'recipeIds') => {
    const value = from(key)
    return value && value.length > 0 ? { [key]: value } : {}
  }
  const consumable = consumableRuleOf(from('consumable'))
  return {
    ...ids('tagIds'),
    ...ids('vendorIds'),
    ...ids('recipeIds'),
    ...(consumable ? { consumable } : {}),
  }
}
