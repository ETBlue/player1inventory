// The mode-neutral description of a seeded fixture.
//
// A fixture is written ONCE as plain data and translated per data mode:
// `seedLocalFixture` (helpers/localSeed.ts) writes it to IndexedDB, and
// `seedCloudFixture` (helpers/cloudSeed.ts) writes it through GraphQL. Both
// return the same `Record<locationKey, realLocationId>` map.
//
// Describing it once is what keeps the two paths from drifting. A cloud fixture
// that has quietly stopped matching its local twin still passes, while proving
// something different — the failure root `CLAUDE.md` calls a vacuous test.
//
// LOCATIONS ARE REFERENCED BY A SYMBOLIC `key`, NEVER BY AN ID. Local ids are
// the spec's own constants (the default location is the `'local'` sentinel);
// cloud ids are server-generated cuids, because the import schema has no
// `LocationInput` until PR 4. A spec that hardcoded `'local'` as the home
// location id would silently name nothing in cloud mode.

export type FixtureLocation = {
  /** Symbolic name used by `stocks[].location`. Not an id in either mode. */
  key: string
  name: string
  /**
   * Exactly one location must set this. It marks the HOME location.
   *
   * LOCAL: the row is written with `isDefault: true` and the `'local'` id,
   * which is what Dexie's own default looks like.
   *
   * CLOUD: the server has no default location any more (households H3a task
   * 3.14 dropped the column). `seedCloudFixture` maps this entry onto the
   * location first sign-in creates ("Home", `order` 0) and renames it to
   * `name` when the two differ. So a fixture that calls it "My Home" shows
   * "My Home" in both projects.
   */
  isDefault?: boolean
}

export type FixtureTagType = {
  id: string
  name: string
  /** A `TagColor` value — 'blue', 'green', … (packages/types/src/index.ts). */
  color: string
}

export type FixtureTag = {
  id: string
  name: string
  /** A `tagTypes[].id`. `bulkCreateTags` DROPS a tag whose type is missing. */
  typeId: string
  /** Another `tags[].id`. Omit for a top-level tag. */
  parentId?: string
}

export type FixtureItem = {
  id: string
  name: string
  /**
   * The item's names map (catalog names, PR 4 task D.6). OPTIONAL: an item
   * without it gets the map the app builds from `name` in both modes.
   *
   * LOCAL writes it as given, and `name` is written as the mirror, so a spec
   * chooses the mirror. CLOUD sends it as `names` pairs, and the server writes
   * its own mirror, `mirrorName(map)` (EN first). So `name` is not the mirror
   * in cloud when the map has an EN name that differs from it.
   */
  names?: { en?: string; tw?: string }
  /**
   * `tags[].id` values. Omitting it gives an item with no tags in both modes.
   *
   * In cloud this becomes `ItemInput.tagIds`, and `bulkCreateItems`
   * (apps/server/src/resolvers/import.resolver.ts line 476) keeps only the ids
   * that already exist as a `Tag` row — it drops the rest in silence. So the
   * fixture's `tagTypes` and `tags` are written BEFORE its items, and a spec
   * that asserts on a tag link must assert the LINK, not just that the item
   * rendered: an item whose tagIds were dropped still appears on a tag's Items
   * tab, in the unassigned group.
   */
  tagIds?: string[]
  vendorIds?: string[]
  /**
   * The item's global step size. Omitting it gives **1** in both modes — the
   * product default (`createItem` writes `consumeAmount ?? 1`, Prisma declares
   * `@default(1)`). Set it only when the spec needs a different step.
   *
   * 0 means "no step size configured" and is NOT the same as 1. `ItemForm`
   * (apps/web/src/components/item/ItemForm/ItemForm.tsx line 355) computes
   * `quantityStep = consumeAmount > 0 ? consumeAmount : 'any'`, and that value
   * becomes the `step` attribute of three number inputs: Unpacked (line 802),
   * Target Quantity (line 921, only while `targetUnit === 'measurement'`) and
   * Refill When Below (line 956). A 0 also makes the form show the
   * "Must be greater than 0." error (line 342), which no app-created item hits.
   *
   * Do NOT set 0 to make a decimal-input test pass. Measured 2026-09-24: the
   * decimal test in `item-stock-input.spec.ts` is green at 0 and at 1. `step`
   * does not change the text the browser keeps while the field has focus.
   */
  consumeAmount?: number
  /**
   * 'package' or 'measurement'. Omitting it gives **'package'** in both modes,
   * matching `createItem`. Set it only when the spec needs 'measurement'.
   */
  targetUnit?: 'package' | 'measurement'
  /**
   * How many measurement units one package holds. Omitting it leaves the field
   * unset in both modes, which is what `createItem` writes for an item sold
   * only in whole packs.
   *
   * SET IT WHEN A SPEC TESTS A PACKED TOTAL. `getPackedTotal`
   * (apps/web/src/lib/quantityUtils.ts) returns `packedQuantity +
   * unpackedQuantity` when this field is unset or 0, and `packedQuantity +
   * unpackedQuantity / amountPerPackage` when it is set. So a fixture that
   * omits it cannot tell the conversion from the plain sum, and any test of the
   * conversion passes against code that does not convert. The field is global
   * item configuration, so `ItemStockInput` has no place for it — it has to be
   * written here, with the item.
   */
  amountPerPackage?: number
  /**
   * `false` for an item that is not used up (cups). Omitting it gives a
   * consumable item in both modes, the product default (`createItem` writes
   * `consumable ?? true`, Prisma declares `@default(true)`).
   */
  consumable?: boolean
  /**
   * The measurement unit name ("g", "ml"). Omitting it leaves the field unset
   * in both modes. A `targetUnit: 'measurement'` item needs it, or its Info
   * tab opens with the "measurement unit" error.
   */
  measurementUnit?: string
}

export type FixtureFilterConfig = {
  tagIds?: string[]
  vendorIds?: string[]
  recipeIds?: string[]
  // The shelf's Consumable rule. No key: any item. Both seeders pass the
  // whole object, so the rule reaches Dexie and the server unchanged.
  consumable?: 'consumable' | 'notConsumable'
}

export type FixtureShelf = {
  id: string
  name: string
  /** 'filter' or 'selection'. A filter shelf needs `filterConfig`. */
  type: string
  order: number
  itemIds: string[]
  /**
   * Which axes a FILTER shelf matches on. OPTIONAL, and meaningless on a
   * selection shelf, whose members are `itemIds`.
   *
   * The two shapes are already identical, so no translation is needed:
   * `FilterConfig` (packages/types/src/index.ts) and `FilterConfigInput`
   * (apps/server/src/schema/shelf.graphql) both declare the same three
   * optional string arrays.
   *
   * EVERY ID IN HERE MUST ALREADY EXIST when the shelf is written. The ids
   * name `tags[].id`, `vendors[].id` and `recipes[].id`, and nothing checks
   * them: `bulkCreateShelves` (apps/server/src/resolvers/import.resolver.ts
   * line 900) stores `filterConfig` as an opaque JSON column, so an id naming
   * no row is written without complaint in BOTH modes. A filter shelf whose
   * axis names a deleted entity renders an inert `groupNote` instead of an
   * action button (ShelfDetailView.tsx line 215) — so a wrong id here does
   * not fail the seed, it silently removes the button a spec is about to
   * press.
   */
  filterConfig?: FixtureFilterConfig
}

export type FixtureStock = {
  itemId: string
  /** A `locations[].key`. */
  location: string
  targetQuantity?: number
  refillThreshold?: number
  packedQuantity?: number
  unpackedQuantity?: number
  /**
   * The "Active here" switch (`ItemStock.isActive`). OPTIONAL, and existing
   * fixtures leave it out ON PURPOSE.
   *
   * Omitted, the two modes write DIFFERENT rows:
   * - LOCAL: `seedLocalFixture` writes the row with no `isActive` key. The
   *   app reads a missing value with the old rule (`isStockActive` in
   *   @p1i/types): target 0 is inactive, any other target is active.
   * - CLOUD: `seedCloudFixture` sends no `isActive`, and `upsertItemStock`
   *   opens a NEW row active (`isActive ?? true`, owner question Q1). So a
   *   target-0 row is ACTIVE in cloud and INACTIVE in local.
   *
   * A spec that cares whether a row is active must set this, so both modes
   * seed the same row.
   */
  isActive?: boolean
}

export type Fixture = {
  locations: FixtureLocation[]
  vendors: { id: string; name: string }[]
  /**
   * Tag types, written before `tags`. OPTIONAL, unlike the six keys around it:
   * 13 fixture literals existed when this key was added and none of them has a
   * tag, so requiring it would have added `tagTypes: []` to 13 specs that say
   * nothing about tags. `items[].tagIds` is optional for the same reason.
   */
  tagTypes?: FixtureTagType[]
  /** Tags, written after `tagTypes` and before `items`. See `FixtureTagType`. */
  tags?: FixtureTag[]
  items: FixtureItem[]
  stocks: FixtureStock[]
  shelves: FixtureShelf[]
  recipes: {
    id: string
    name: string
    items: { itemId: string; defaultAmount: number }[]
  }[]
}

// Quantities a stock row opens at unless the fixture overrides them. 3 of a
// target of 4, above a refill threshold of 1 — neither empty nor low, so no
// health badge text competes with a "N not stocked here" assertion.
export const STOCK_DEFAULTS = {
  targetQuantity: 4,
  refillThreshold: 1,
  packedQuantity: 3,
  unpackedQuantity: 0,
} as const

export function stockQuantities(stock: FixtureStock): {
  targetQuantity: number
  refillThreshold: number
  packedQuantity: number
  unpackedQuantity: number
} {
  return {
    targetQuantity: stock.targetQuantity ?? STOCK_DEFAULTS.targetQuantity,
    refillThreshold: stock.refillThreshold ?? STOCK_DEFAULTS.refillThreshold,
    packedQuantity: stock.packedQuantity ?? STOCK_DEFAULTS.packedQuantity,
    unpackedQuantity: stock.unpackedQuantity ?? STOCK_DEFAULTS.unpackedQuantity,
  }
}

/** The one location the fixture marks `isDefault`. Throws if there is not exactly one. */
export function defaultFixtureLocation(fixture: Fixture): FixtureLocation {
  const defaults = fixture.locations.filter((loc) => loc.isDefault)
  if (defaults.length !== 1) {
    throw new Error(
      `Fixture must mark exactly one location isDefault, found ${defaults.length}`,
    )
  }
  return defaults[0]
}
