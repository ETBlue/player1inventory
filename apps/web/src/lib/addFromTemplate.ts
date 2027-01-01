// "Add from template" (catalog templates design 6.4, 7.2, 7.3; plan PR T2,
// task T2.1). Onboarding and Settings › Add from template both use it.
//
// Two steps, so the preview shows exactly what the write does:
//
// 1. `planTemplateAdd` (pure): the picked template items and stores, matched
//    against the household's rows by `templateMatchKey`, give the rows to
//    create, with ids made here, on the client (like a restore).
// 2. `runTemplatePlanLocal` writes the plan to Dexie through
//    `db/operations.ts`; `runTemplatePlanCloud` sends it through the existing
//    bulk imports, in the order of design 7.3. No new server mutation.
//
// The rules (design 6.4):
// - A household row matches a template row of the same kind when the key of
//   ANY of its names equals the key of ANY template name. It is used as it
//   is: its names and its type are never changed.
// - More than one match: the first by creation date (or list order when the
//   kind has no date) is used, and the plan lists the name in `severalMatches`.
// - A matched store with NO links gets the template links. A store with links
//   keeps them: links are added, never replaced. This is how a household's
//   existing stores get their links (owner request 2026-12-12).
// - A template tag type with no match goes under the household type that
//   holds the matched tags of that template type, when they are all under ONE
//   type. Else a new type.
// - A new tag with a parent takes its parent's type, so a tag tree stays in
//   one type (the rule of `lib/templateTagCreate.ts`).
// - A template item that matches a household item is not added again
//   (`skippedItemKeys`). So running the same add twice creates nothing the
//   second time.
// - Each new item is linked to the picked stores whose kind sells its
//   `shopping` kind (`SHOPPING_STORE_KINDS`), plus its picked `fixedVendorKeys`.
// - Stock only when `stockAt` names a location: one row per NEW item there,
//   with quantity 0 (the app does not know what the household owns), a target
//   of one package (`oneTemplatePackage`, decision D25 of the catalog names
//   design: the template has no target field), refill 0, and "Active here" on.
// - An emergency pack (`pack`, emergency supplies addendum 4.3 and 4.4; plan
//   PR T4) stocks its ticked rows (`packItemKeys`) at the pack location
//   (`packAt`), the ones the household has too (unless `alreadyStocked`
//   says it is stocked there), with the pack's target and refill
//   (`packStockTarget`). The normal picks (`itemKeys`) still go to `stockAt`
//   as without a pack (owner decision 2026-12-25). With `newLocationName`
//   the pack location does not exist yet: the plan stocks at
//   `NEW_LOCATION_ID`, and the writer creates the location first (inside
//   `newLocationParentId` for a sub-location, sub-locations plan W4.1), then
//   turns its three warning switches on (`warningsAt`, decision N9).
import type { ApolloClient } from '@apollo/client'
import type {
  ShoppingKind,
  StoreKind,
  TemplateItem,
  TemplateTag,
  TemplateTagType,
  TemplateVendor,
} from '@/data/template/types'
import { templateUnits, type UnitKey } from '@/data/units'
import {
  createItem,
  createLocation,
  createTag,
  createTagType,
  createVendor,
  getItemStock,
  updateLocation,
  updateVendor,
  upsertItemStock,
} from '@/db/operations'
import {
  BulkCreateItemStocksDocument,
  BulkCreateItemsDocument,
  BulkCreateTagsDocument,
  BulkCreateTagTypesDocument,
  BulkCreateVendorsDocument,
  CreateLocationDocument,
  type CreateLocationMutation,
  type CreateLocationMutationVariables,
  UpdateLocationDocument,
  UpdateVendorDocument,
} from '@/generated/graphql'
import {
  DEFAULT_LOCATION_ID,
  type Link,
  type LocalizedNames,
  type TagColor,
} from '@/types'
import { type NamedRow, rowNames } from './catalogNameRows'
import {
  type ItemUnits,
  PACK_LOCATION_WARNINGS,
  type PackSettings,
  type PackTarget,
  packStockTarget,
  templateItemUnits,
} from './emergencyPack'
import {
  toItemInput,
  toItemStockInput,
  toTagInput,
  toTagTypeInput,
  toVendorInput,
} from './importData'
import type { Language } from './language'
import { templateMatchKey } from './templateMatch'

/** Which store kinds sell each item kind (design 6.2, owner answer 9). */
export const SHOPPING_STORE_KINDS: Record<ShoppingKind, readonly StoreKind[]> =
  {
    food: ['supermarket', 'hypermarket', 'warehouse'],
    // Supermarkets, hypermarkets and warehouse stores: owner review of #698
    // (2026-12-21)
    // Pharmacies: the medicine, drinks and kitchen batch (2026-12-23). 大樹藥局
    // and 杏一 moved from `drugstore` to `pharmacy` and keep their items
    'personal-care': [
      'drugstore',
      'pharmacy',
      'supermarket',
      'hypermarket',
      'warehouse',
    ],
    // Drugstores and warehouse stores: owner review of #697 (2026-12-19)
    household: [
      'supermarket',
      'hypermarket',
      'home-goods',
      'drugstore',
      'pharmacy',
      'warehouse',
    ],
    'ready-meal': ['convenience'],
    bread: ['bakery', 'supermarket'],
    outdoor: ['sports-outdoor', 'home-goods', 'hypermarket'],
    // Worship goods: supermarkets and hypermarkets have a worship aisle.
    // Most home-goods stores (IKEA, NITORI, MUJI) and drugstores do not, so
    // 小北百貨 is a fixed store on the rows instead (owner review of #697)
    worship: ['supermarket', 'hypermarket'],
    // Pet goods: pet stores; supermarkets and hypermarkets have a pet aisle,
    // and Costco sells pet food, litter and pads (costco.com.tw/c/WH16)
    // (baby, kids and pets batch; owner review of #700, 2026-12-22)
    pet: ['pet', 'supermarket', 'hypermarket', 'warehouse'],
    // Baby and kids goods: baby stores, and where personal care goods are
    // sold (owner review of #700, 2026-12-22)
    baby: [
      'baby',
      'drugstore',
      'pharmacy',
      'supermarket',
      'hypermarket',
      'warehouse',
    ],
    // Medicines: under 藥事法 a 處方藥, 指示藥 or 甲類成藥 is sold only where
    // a pharmacist works, so only pharmacies get them (medicine, drinks and
    // kitchen batch, 2026-12-23). Owner review of #701: 康是美, 丁丁, 日藥本舖
    // and 松本清 are pharmacies too
    medicine: ['pharmacy'],
    // Only 乙類成藥 (綠油精, 白花油…) may also be sold by general shops. A
    // 甲類成藥 needs a pharmacist, so it is `medicine` (owner review of #701,
    // rounds 1 and 2)
    'otc-medicine': [
      'pharmacy',
      'drugstore',
      'supermarket',
      'hypermarket',
      'convenience',
    ],
    // 特殊營養食品 (口服電解液): pharmacies and drugstores; 全聯 does not sell
    // it (owner review of #701, round 2)
    'special-food': ['pharmacy', 'drugstore'],
    // 桶裝瓦斯: gas companies deliver it; no template store sells it
    'no-store': [],
    // Stationery: bookstores and stationery stores (owner review of #703),
    // supermarkets, hypermarkets, home-goods stores, drugstores and Costco
    // sell it; pharmacies do not (stationery and home tools batch,
    // 2026-12-24, the batch sources doc)
    stationery: [
      'bookstore',
      'supermarket',
      'hypermarket',
      'home-goods',
      'drugstore',
      'warehouse',
    ],
    // Hand tools and repair supplies: hardware stores (振宇五金),
    // home-goods stores (特力屋, 小北百貨, 大創) and hypermarkets
    hardware: ['hardware', 'home-goods', 'hypermarket'],
    // Bulbs, cords and batteries: every store of `household`, plus hardware
    // stores (owner review of #703, round 1). Adding hardware stores to
    // `household` itself would send toilet paper and detergent to them
    electrical: [
      'supermarket',
      'hypermarket',
      'home-goods',
      'drugstore',
      'pharmacy',
      'warehouse',
      'hardware',
    ],
  }

/** The template rows the plan reads (a part of `loadTemplate()`'s answer). */
export interface TemplateRows {
  templateItems: readonly TemplateItem[]
  templateTags: readonly TemplateTag[]
  templateTagTypes: readonly TemplateTagType[]
  templateVendors: readonly TemplateVendor[]
}

/** The household's rows the plan matches against. */
export interface HouseholdCatalog {
  items: readonly (NamedRow & {
    id: string
    createdAt?: Date | string
    /** The unit setup, for a pack target (absent: counted by the package) */
    targetUnit?: 'package' | 'measurement'
    amountPerPackage?: number | undefined
    measurementUnit?: string | undefined
    measurementUnitNames?: LocalizedNames | undefined
    /** For the unit in a pack's preview line */
    packageUnit?: string | undefined
    packageUnitNames?: LocalizedNames | undefined
  })[]
  tags: readonly (NamedRow & { id: string; typeId: string })[]
  tagTypes: readonly (NamedRow & { id: string })[]
  vendors: readonly (NamedRow & {
    id: string
    links?: readonly Link[] | null
    createdAt?: Date | string
  })[]
}

export interface TemplateAddInput {
  itemKeys: readonly string[]
  vendorKeys: readonly string[]
  /** Stock the new picked items at this location. Absent: catalog only. */
  stockAt?: string | undefined
  /**
   * An emergency pack (plan PR T4): its ticked rows (`packItemKeys`) are
   * stocked at `packAt` (or the new location), with the pack's targets.
   */
  pack?: PackSettings | undefined
  /** The ticked rows of the pack (template keys) */
  packItemKeys?: readonly string[] | undefined
  /** The existing pack location */
  packAt?: string | undefined
  /** The pack location does not exist yet: the writer creates it first */
  newLocationName?: string | undefined
  /** The new pack location goes inside this location (a sub-location) */
  newLocationParentId?: string | undefined
  /** The parent's name, for the preview line */
  newLocationParentName?: string | undefined
  /** Household item ids already stocked at the pack location: no second row */
  alreadyStocked?: ReadonlySet<string> | undefined
  /** The language of each new row's mirror `name` */
  language: Language
}

interface NamedNew {
  id: string
  names: Required<LocalizedNames>
  name: string
}

export interface PlannedTagType extends NamedNew {
  color: TagColor
}

export interface PlannedTag extends NamedNew {
  typeId: string
  parentId?: string
}

export interface PlannedVendor extends NamedNew {
  links: Link[]
}

/** A household store that has no links and gets the template ones */
export interface PlannedVendorLinks {
  id: string
  names: LocalizedNames
  links: Link[]
}

export interface PlannedItem extends NamedNew {
  /** The template row it comes from */
  key: string
  shopping: ShoppingKind
  tagIds: string[]
  vendorIds: string[]
  links: Link[]
  /** The template description in the app language, if the row has one */
  description?: string
  packageUnit?: string
  packageUnitNames?: LocalizedNames
  measurementUnit?: string
  measurementUnitNames?: LocalizedNames
  amountPerPackage?: number
  targetUnit: 'package' | 'measurement'
  consumeAmount: number
  consumable: boolean
  expirationMode?: NonNullable<TemplateItem['expirationMode']>
  expirationThreshold?: number
  createdAt: Date
  updatedAt: Date
}

export interface PlannedStock {
  id: string
  /** A new item's plan id, or the id of the household item it matched */
  itemId: string
  /** The template row it comes from */
  key: string
  /** True for a household item the pack stocks at its location */
  existingItem: boolean
  /** True for a row of the pack, at the pack location */
  inPack: boolean
  /** The pack rule behind the target, for the preview */
  packTarget?: PackTarget
  locationId: string
  targetQuantity: number
  refillThreshold: number
  packedQuantity: 0
  unpackedQuantity: 0
  isActive: true
  createdAt: Date
  updatedAt: Date
}

/** A template row and the household row it matched */
export interface TemplateMatch {
  key: string
  id: string
  names: LocalizedNames
}

export interface TemplatePlan {
  tagTypes: PlannedTagType[]
  /** Parents before their children */
  tags: PlannedTag[]
  vendors: PlannedVendor[]
  vendorLinks: PlannedVendorLinks[]
  items: PlannedItem[]
  stocks: PlannedStock[]
  /** Picked template items the household has already */
  skippedItemKeys: string[]
  matchedTags: TemplateMatch[]
  matchedVendors: TemplateMatch[]
  /** Template names that matched more than one household row */
  severalMatches: LocalizedNames[]
  /** Where the normal picks are stocked (absent: catalog only) */
  stockAt: string | undefined
  /** Where the pack rows are stocked (`NEW_LOCATION_ID` until it exists) */
  packAt?: string
  /** Set when the writer must create the pack location first */
  newLocation?: { name: string; parentId?: string; parentName?: string }
  /**
   * The pack location the writer made: its three warning switches still
   * go on (decision N9). Kept in the plan, so a second Add after a failure
   * sends them again and creates no second location.
   */
  warningsAt?: string
}

/** The stand-in id of a pack location that the writer creates first */
export const NEW_LOCATION_ID = 'new-pack-location'

/** The match keys of every name of a row */
function keysOf(names: LocalizedNames): Set<string> {
  const keys = new Set<string>()
  for (const value of Object.values(names)) {
    if (typeof value === 'string' && value.trim() !== '') {
      keys.add(templateMatchKey(value))
    }
  }
  return keys
}

function timeOf(value: Date | string | undefined): number {
  if (value === undefined) return Number.POSITIVE_INFINITY
  const time = new Date(value).getTime()
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time
}

/**
 * The household rows that match the template names, oldest first. A row
 * with no date keeps its list place after the dated ones (a stable sort).
 */
function matchesOf<T extends NamedRow & { createdAt?: Date | string }>(
  rows: readonly T[],
  templateNames: LocalizedNames,
): T[] {
  const wanted = keysOf(templateNames)
  const found = rows.filter((row) => {
    for (const key of keysOf(rowNames(row))) {
      if (wanted.has(key)) return true
    }
    return false
  })
  return found
    .map((row, index) => ({ row, index }))
    .sort(
      (a, b) =>
        timeOf(a.row.createdAt) - timeOf(b.row.createdAt) || a.index - b.index,
    )
    .map(({ row }) => row)
}

const unitNamesByKey = new Map<UnitKey, Record<Language, string>>(
  templateUnits.map((unit) => [unit.key, unit.names]),
)

/** One unit of a template item: both names and the mirror, or nothing */
function unitFields(
  field: 'packageUnit' | 'measurementUnit',
  key: UnitKey | undefined,
  language: Language,
): Partial<PlannedItem> {
  const names = key === undefined ? undefined : unitNamesByKey.get(key)
  if (names === undefined) return {}
  return { [`${field}Names`]: { ...names }, [field]: names[language] }
}

/**
 * The stock target of a new template item: one package, counted in its
 * `targetUnit` (decision D25): `1` for 'package', `amountPerPackage` for
 * 'measurement' (milk: 936 mL). `template.test.ts` checks every
 * measurement item has an amount, so the `?? 1` is only for the type.
 */
export function oneTemplatePackage(item: {
  targetUnit: 'package' | 'measurement'
  amountPerPackage?: number | undefined
}): number {
  return item.targetUnit === 'measurement' ? (item.amountPerPackage ?? 1) : 1
}

function namesAndMirror(
  names: Required<LocalizedNames>,
  language: Language,
): { names: Required<LocalizedNames>; name: string } {
  return { names: { ...names }, name: names[language] }
}

/**
 * What "Add" will write (design 6.4, 7.2). Pure: the same input gives the
 * same plan, except the ids, which `makeId` makes.
 */
export function planTemplateAdd(
  template: TemplateRows,
  household: HouseholdCatalog,
  input: TemplateAddInput,
  makeId: () => string = () => crypto.randomUUID(),
  now: Date = new Date(),
): TemplatePlan {
  const { language } = input
  const severalMatches: LocalizedNames[] = []
  const firstMatch = <T extends NamedRow & { createdAt?: Date | string }>(
    rows: readonly T[],
    names: Required<LocalizedNames>,
  ): T | undefined => {
    const found = matchesOf(rows, names)
    if (found.length > 1) severalMatches.push({ ...names })
    return found[0]
  }

  // Items: the picked ones and the ticked pack rows the household does not
  // have yet
  const itemKeys = new Set(input.itemKeys)
  const packKeys = new Set(input.pack ? (input.packItemKeys ?? []) : [])
  const pickedItems = template.templateItems.filter(
    (item) => itemKeys.has(item.key) || packKeys.has(item.key),
  )
  const skippedItemKeys: string[] = []
  const newItems: TemplateItem[] = []
  const matchedItems: {
    item: TemplateItem
    row: HouseholdCatalog['items'][number]
  }[] = []
  for (const item of pickedItems) {
    const found = firstMatch(household.items, item.names)
    if (found) {
      skippedItemKeys.push(item.key)
      matchedItems.push({ item, row: found })
    } else newItems.push(item)
  }

  // Tags: the ones the new items use. A new tag's parent is resolved when
  // the tag is made (`resolveTag`), so a matched tag needs no parent.
  const tagByKey = new Map(template.templateTags.map((tag) => [tag.key, tag]))
  const neededTagKeys = new Set<string>(
    newItems.flatMap((item) => item.tagKeys),
  )

  // Which household tag each template tag matches (all of them, not only the
  // needed ones: the tag type rule looks at every tag of a type)
  const householdTagByKey = new Map<string, HouseholdCatalog['tags'][number]>()
  for (const tag of template.templateTags) {
    const found = matchesOf(household.tags, tag.names)[0]
    if (found) householdTagByKey.set(tag.key, found)
  }

  const tagTypes: PlannedTagType[] = []
  const typeIdByKey = new Map<string, string>()
  const typeIdFor = (typeKey: string): string | undefined => {
    const known = typeIdByKey.get(typeKey)
    if (known !== undefined) return known
    const templateType = template.templateTagTypes.find(
      (type) => type.key === typeKey,
    )
    if (!templateType) return undefined
    let id = firstMatch(household.tagTypes, templateType.names)?.id
    if (id === undefined) {
      // The household keeps the template's tags under one of its own types
      const types = new Set<string>()
      for (const tag of template.templateTags) {
        if (tag.typeKey !== typeKey) continue
        const found = householdTagByKey.get(tag.key)
        if (found) types.add(found.typeId)
      }
      if (types.size === 1) id = [...types][0]
    }
    if (id === undefined) {
      id = makeId()
      tagTypes.push({
        id,
        ...namesAndMirror(templateType.names, language),
        color: templateType.color,
      })
    }
    typeIdByKey.set(typeKey, id)
    return id
  }

  const tags: PlannedTag[] = []
  const matchedTags: TemplateMatch[] = []
  const tagIdByKey = new Map<string, string>()
  const tagTypeIdById = new Map<string, string>(
    household.tags.map((tag) => [tag.id, tag.typeId]),
  )
  const resolveTag = (tag: TemplateTag): string | undefined => {
    const known = tagIdByKey.get(tag.key)
    if (known !== undefined) return known
    const found = firstMatch(household.tags, tag.names)
    if (found) {
      tagIdByKey.set(tag.key, found.id)
      matchedTags.push({ key: tag.key, id: found.id, names: rowNames(found) })
      return found.id
    }
    const parent =
      tag.parentKey === undefined ? undefined : tagByKey.get(tag.parentKey)
    const parentId = parent ? resolveTag(parent) : undefined
    const typeId =
      (parentId !== undefined ? tagTypeIdById.get(parentId) : undefined) ??
      typeIdFor(tag.typeKey)
    if (typeId === undefined) return undefined
    const id = makeId()
    tags.push({
      id,
      ...namesAndMirror(tag.names, language),
      typeId,
      ...(parentId !== undefined ? { parentId } : {}),
    })
    tagIdByKey.set(tag.key, id)
    tagTypeIdById.set(id, typeId)
    return id
  }
  for (const tag of template.templateTags) {
    if (neededTagKeys.has(tag.key)) resolveTag(tag)
  }

  // Stores: a matched one is used; one with no links gets the template links
  const vendorKeys = new Set(input.vendorKeys)
  const vendors: PlannedVendor[] = []
  const vendorLinks: PlannedVendorLinks[] = []
  const matchedVendors: TemplateMatch[] = []
  const vendorIdByKey = new Map<string, string>()
  const pickedVendors = template.templateVendors.filter((vendor) =>
    vendorKeys.has(vendor.key),
  )
  for (const vendor of pickedVendors) {
    const found = firstMatch(household.vendors, vendor.names)
    if (found) {
      vendorIdByKey.set(vendor.key, found.id)
      matchedVendors.push({
        key: vendor.key,
        id: found.id,
        names: rowNames(found),
      })
      if ((found.links ?? []).length === 0 && vendor.links.length > 0) {
        vendorLinks.push({
          id: found.id,
          names: rowNames(found),
          links: vendor.links.map((link) => ({ ...link })),
        })
      }
      continue
    }
    const id = makeId()
    vendorIdByKey.set(vendor.key, id)
    vendors.push({
      id,
      ...namesAndMirror(vendor.names, language),
      links: vendor.links.map((link) => ({ ...link })),
    })
  }

  // Items, with their tags, stores and links
  const items: PlannedItem[] = newItems.map((item) => {
    const storeKinds = SHOPPING_STORE_KINDS[item.shopping]
    const vendorIds: string[] = []
    for (const vendor of pickedVendors) {
      const byKind = storeKinds.includes(vendor.kind)
      const fixed = item.fixedVendorKeys?.includes(vendor.key) ?? false
      const id = vendorIdByKey.get(vendor.key)
      if ((byKind || fixed) && id !== undefined && !vendorIds.includes(id)) {
        vendorIds.push(id)
      }
    }
    const tagIds = item.tagKeys
      .map((key) => tagIdByKey.get(key))
      .filter((id): id is string => id !== undefined)
    // A pack's home water takes the bottle size of the pack settings (Q33)
    const amountPerPackage =
      input.pack && packKeys.has(item.key)
        ? templateItemUnits(item, input.pack).amountPerPackage
        : item.amountPerPackage
    return {
      id: makeId(),
      key: item.key,
      shopping: item.shopping,
      ...namesAndMirror(item.names, language),
      tagIds: [...new Set(tagIds)],
      vendorIds,
      links: (item.links ?? []).map((link) => ({ ...link })),
      ...(item.description !== undefined
        ? { description: item.description[language] }
        : {}),
      ...unitFields('packageUnit', item.packageUnit, language),
      ...unitFields('measurementUnit', item.measurementUnit, language),
      ...(amountPerPackage !== undefined ? { amountPerPackage } : {}),
      targetUnit: item.targetUnit,
      consumeAmount: item.consumeAmount,
      consumable: item.consumable ?? true,
      ...(item.expirationMode !== undefined
        ? { expirationMode: item.expirationMode }
        : {}),
      ...(item.expirationThreshold !== undefined
        ? { expirationThreshold: item.expirationThreshold }
        : {}),
      createdAt: now,
      updatedAt: now,
    }
  })

  const pack = input.pack
  const stockAt = input.stockAt
  const packAt = pack
    ? input.newLocationName !== undefined
      ? NEW_LOCATION_ID
      : input.packAt
    : undefined
  const stockRow = (
    itemId: string,
    item: TemplateItem,
    units: ItemUnits,
    existingItem: boolean,
    locationId: string,
    inPack: boolean,
  ): PlannedStock => {
    const packTarget =
      pack && inPack ? packStockTarget(item, pack, units) : undefined
    return {
      id: makeId(),
      itemId,
      key: item.key,
      existingItem,
      inPack,
      ...(packTarget ? { packTarget } : {}),
      locationId,
      targetQuantity:
        packTarget?.targetQuantity ??
        oneTemplatePackage({
          targetUnit: units.targetUnit,
          amountPerPackage: units.amountPerPackage,
        }),
      refillThreshold: packTarget?.refillThreshold ?? 0,
      packedQuantity: 0,
      unpackedQuantity: 0,
      isActive: true,
      createdAt: now,
      updatedAt: now,
    }
  }
  const stocks: PlannedStock[] = []
  newItems.forEach((item, index) => {
    const planned = items[index]
    if (!planned) return
    const units: ItemUnits = {
      targetUnit: planned.targetUnit,
      amountPerPackage: planned.amountPerPackage,
      sameMeasurementUnit: true,
    }
    const packRow = packAt !== undefined && packKeys.has(item.key)
    if (packRow) {
      stocks.push(stockRow(planned.id, item, units, false, packAt, true))
    }
    // A normal pick, where it goes without a pack (one row per place)
    if (
      stockAt !== undefined &&
      itemKeys.has(item.key) &&
      !(packRow && stockAt === packAt)
    ) {
      stocks.push(stockRow(planned.id, item, units, false, stockAt, false))
    }
  })
  // A pack stocks the household's own matching items at its location too
  if (packAt !== undefined) {
    for (const { item, row } of matchedItems) {
      if (!packKeys.has(item.key)) continue
      if (input.alreadyStocked?.has(row.id)) continue
      stocks.push(
        stockRow(row.id, item, householdUnits(row, item), true, packAt, true),
      )
    }
  }

  return {
    tagTypes,
    tags,
    vendors,
    vendorLinks,
    items,
    stocks,
    skippedItemKeys,
    matchedTags,
    matchedVendors,
    severalMatches,
    stockAt,
    ...(packAt !== undefined ? { packAt } : {}),
    ...(input.newLocationName !== undefined && packAt !== undefined
      ? {
          newLocation: {
            name: input.newLocationName.trim(),
            ...(input.newLocationParentId !== undefined
              ? {
                  parentId: input.newLocationParentId,
                  parentName: input.newLocationParentName ?? '',
                }
              : {}),
          },
        }
      : {}),
  }
}

/**
 * The unit setup of a household item, for a pack target. A measured
 * template amount applies only when the item's measurement unit has one of
 * the template unit's names.
 */
function householdUnits(
  row: HouseholdCatalog['items'][number],
  item: TemplateItem,
): ItemUnits {
  const wanted =
    item.measurementUnit === undefined
      ? undefined
      : unitNamesByKey.get(item.measurementUnit)
  const names = [
    ...Object.values(row.measurementUnitNames ?? {}),
    row.measurementUnit,
  ].filter((name): name is string => typeof name === 'string')
  const same =
    wanted === undefined ||
    names.some((name) =>
      Object.values(wanted).some(
        (unit) => unit.trim().toLowerCase() === name.trim().toLowerCase(),
      ),
    )
  return {
    targetUnit: row.targetUnit ?? 'package',
    amountPerPackage: row.amountPerPackage,
    sameMeasurementUnit: same,
  }
}

/**
 * The plan with its pack rows at a real location: the id the writer got
 * when it created the pack location. The normal picks keep their place.
 */
export function planAtLocation(
  plan: TemplatePlan,
  locationId: string,
): TemplatePlan {
  const { newLocation, ...rest } = plan
  return {
    ...rest,
    packAt: locationId,
    // The location the writer just made gets its switches (decision N9)
    ...(newLocation ? { warningsAt: locationId } : {}),
    stocks: plan.stocks.map((stock) =>
      stock.locationId === NEW_LOCATION_ID ? { ...stock, locationId } : stock,
    ),
  }
}

/**
 * The template items and stores the household has already, by key: the
 * items show "Already added" (design 7.2 step 1), the stores start ticked
 * (step 2). The same match as `planTemplateAdd`.
 */
export function templateKeysInHousehold(
  template: Pick<TemplateRows, 'templateItems' | 'templateVendors'>,
  household: Pick<HouseholdCatalog, 'items' | 'vendors'>,
): { items: Set<string>; vendors: Set<string> } {
  return {
    items: new Set(
      template.templateItems
        .filter((item) => matchesOf(household.items, item.names).length > 0)
        .map((item) => item.key),
    ),
    vendors: new Set(
      template.templateVendors
        .filter(
          (vendor) => matchesOf(household.vendors, vendor.names).length > 0,
        )
        .map((vendor) => vendor.key),
    ),
  }
}

/**
 * The template item a household item matches, by the same name match as
 * `planTemplateAdd` (any name, either language), or `undefined`. The
 * nutrient suggestions of an item come from this row (design 10.3.5).
 */
export function templateItemOf(
  row: NamedRow,
  templateItems: readonly TemplateItem[],
): TemplateItem | undefined {
  const keys = keysOf(rowNames(row))
  if (keys.size === 0) return undefined
  return templateItems.find((item) => {
    for (const key of keysOf(item.names)) if (keys.has(key)) return true
    return false
  })
}

/** True when the plan writes nothing */
export function isEmptyPlan(plan: TemplatePlan): boolean {
  return (
    plan.tagTypes.length === 0 &&
    plan.tags.length === 0 &&
    plan.vendors.length === 0 &&
    plan.vendorLinks.length === 0 &&
    plan.items.length === 0 &&
    plan.stocks.length === 0
  )
}

export interface TemplateRunOptions {
  /** Called after each step with the steps done and the steps in all */
  onProgress?: ((done: number, total: number) => void) | undefined
  /**
   * Called as soon as the pack location exists, with its id. When a later
   * step fails the location stays: the caller keeps the id, so pressing Add
   * again stocks there and makes no second location.
   */
  onLocationCreated?: ((locationId: string) => void) | undefined
}

/**
 * Local mode: write the plan to Dexie through `db/operations.ts`. The
 * operations make their own ids, so the plan's ids are mapped to them.
 * Answers the new items' ids by template key.
 * `cartLocationId` is where a new store's cart is made (the active
 * location), as when a store is made by hand.
 */
export async function runTemplatePlanLocal(
  givenPlan: TemplatePlan,
  cartLocationId: string,
  { onProgress, onLocationCreated }: TemplateRunOptions = {},
): Promise<Map<string, string>> {
  // Each new item is made with its first stock row; every other row (a
  // household item's, or a new item's second place) is one more step
  const firstStockIds = new Set<string>()
  {
    const seen = new Set<string>()
    for (const stock of givenPlan.stocks) {
      if (stock.existingItem || seen.has(stock.itemId)) continue
      seen.add(stock.itemId)
      firstStockIds.add(stock.id)
    }
  }
  const extraStocks = givenPlan.stocks.filter(
    (stock) => !firstStockIds.has(stock.id),
  )
  const total =
    (givenPlan.newLocation ? 1 : 0) +
    (givenPlan.newLocation || givenPlan.warningsAt ? 1 : 0) +
    givenPlan.tagTypes.length +
    givenPlan.tags.length +
    givenPlan.vendors.length +
    givenPlan.vendorLinks.length +
    givenPlan.items.length +
    extraStocks.length
  let done = 0
  const step = () => {
    done++
    onProgress?.(done, total)
  }
  // The pack location first (addendum 4.3, step 6)
  let plan = givenPlan
  if (givenPlan.newLocation) {
    const parentId = givenPlan.newLocation.parentId
    const made = await createLocation(
      givenPlan.newLocation.name,
      parentId !== undefined ? { parentId } : {},
    )
    plan = planAtLocation(givenPlan, made.id)
    onLocationCreated?.(made.id)
    step()
  }
  // A location a pack makes turns its three warning switches on (N9)
  if (plan.warningsAt !== undefined) {
    await updateLocation(plan.warningsAt, { ...PACK_LOCATION_WARNINGS })
    step()
  }
  const firstStockByItemId = new Map(
    plan.stocks
      .filter((stock) => firstStockIds.has(stock.id))
      .map((stock) => [stock.itemId, stock]),
  )
  const ids = new Map<string, string>()
  const real = (id: string) => ids.get(id) ?? id
  // The id of each new item, by its template key (the nutrient step writes to them)
  const itemIds = new Map<string, string>()

  for (const type of plan.tagTypes) {
    const made = await createTagType({
      names: type.names,
      name: type.name,
      color: type.color,
    })
    ids.set(type.id, made.id)
    step()
  }
  for (const tag of plan.tags) {
    const made = await createTag({
      names: tag.names,
      name: tag.name,
      typeId: real(tag.typeId),
      ...(tag.parentId !== undefined ? { parentId: real(tag.parentId) } : {}),
    })
    ids.set(tag.id, made.id)
    step()
  }
  for (const vendor of plan.vendors) {
    const made = await createVendor(
      { names: vendor.names, name: vendor.name },
      cartLocationId,
      { links: vendor.links },
    )
    ids.set(vendor.id, made.id)
    step()
  }
  for (const update of plan.vendorLinks) {
    await updateVendor(update.id, { links: update.links })
    step()
  }
  for (const item of plan.items) {
    const {
      id: _id,
      key: _key,
      shopping: _shopping,
      createdAt: _createdAt,
      updatedAt: _updatedAt,
      ...fields
    } = item
    const stock = firstStockByItemId.get(item.id)
    const made = await createItem(
      {
        ...fields,
        tagIds: item.tagIds.map(real),
        vendorIds: item.vendorIds.map(real),
        // The first stock row's state (written only when there is one)
        targetQuantity: stock?.targetQuantity ?? oneTemplatePackage(item),
        refillThreshold: stock?.refillThreshold ?? 0,
        packedQuantity: 0,
        unpackedQuantity: 0,
      },
      stock?.locationId ?? DEFAULT_LOCATION_ID,
      // Not a count: nobody looked at the shelf (cloud writes these rows
      // with `bulkCreateItemStocks`, whose payload has no check time)
      { catalogOnly: stock === undefined, counted: false },
    )
    ids.set(item.id, made.id)
    itemIds.set(item.key, made.id)
    step()
  }
  // The other rows: a household item's at the pack location, a new item's
  // second place. A row that is there stays
  for (const stock of plan.stocks) {
    if (firstStockIds.has(stock.id)) continue
    const itemId = real(stock.itemId)
    const there = await getItemStock(itemId, stock.locationId)
    if (!there) {
      await upsertItemStock(itemId, stock.locationId, {
        targetQuantity: stock.targetQuantity,
        refillThreshold: stock.refillThreshold,
        packedQuantity: 0,
        unpackedQuantity: 0,
        isActive: true,
      })
    }
    step()
  }
  onProgress?.(total, total)
  return itemIds
}

const BATCH_SIZE = 50

function chunk<T>(rows: readonly T[]): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += BATCH_SIZE) {
    out.push(rows.slice(i, i + BATCH_SIZE))
  }
  return out
}

/**
 * Cloud: send the plan through the existing imports, in the order of design
 * 7.3 (tag types, tags, stores, items, stock), at most 50 rows a call. A
 * store that gets template links is one `updateVendor` each. Each import asks
 * household `manager`; `bulkCreateItemStocks` asks `participant` at the
 * stock location. A failed call stops the run: the rows already sent stay,
 * and a second run matches them, so nothing is made twice.
 */
export async function runTemplatePlanCloud(
  client: ApolloClient,
  givenPlan: TemplatePlan,
  { onProgress, onLocationCreated }: TemplateRunOptions = {},
): Promise<Map<string, string>> {
  // The pack location first (addendum 4.3, step 6): the existing
  // `createLocation`, which makes the caller `organizer` there, so the
  // stock import passes its `participant` check
  let plan = givenPlan
  let done = 0
  const steps = (calls: number) => calls + (givenPlan.newLocation ? 1 : 0)
  if (givenPlan.newLocation) {
    const result = await client.mutate<
      CreateLocationMutation,
      CreateLocationMutationVariables
    >({
      mutation: CreateLocationDocument,
      variables: {
        name: givenPlan.newLocation.name,
        ...(givenPlan.newLocation.parentId !== undefined
          ? { parentId: givenPlan.newLocation.parentId }
          : {}),
      },
    })
    const id = result.data?.createLocation.id
    if (!id) throw new Error('createLocation gave no location')
    plan = planAtLocation(givenPlan, id)
    onLocationCreated?.(id)
    done++
  }
  const calls: (() => Promise<unknown>)[] = []
  // A location a pack makes turns its three warning switches on (N9). The
  // creator is its organizer (or, for a sub-location, an organizer of its
  // top), which `updateLocation` asks
  const warningsAt = plan.warningsAt
  if (warningsAt !== undefined) {
    calls.push(() =>
      client.mutate({
        mutation: UpdateLocationDocument,
        variables: { id: warningsAt, input: { ...PACK_LOCATION_WARNINGS } },
      }),
    )
  }
  for (const batch of chunk(plan.tagTypes)) {
    calls.push(() =>
      client.mutate({
        mutation: BulkCreateTagTypesDocument,
        variables: { tagTypes: batch.map((row) => toTagTypeInput({ ...row })) },
      }),
    )
  }
  for (const batch of chunk(plan.tags)) {
    calls.push(() =>
      client.mutate({
        mutation: BulkCreateTagsDocument,
        variables: { tags: batch.map((row) => toTagInput({ ...row })) },
      }),
    )
  }
  for (const batch of chunk(plan.vendors)) {
    calls.push(() =>
      client.mutate({
        mutation: BulkCreateVendorsDocument,
        variables: { vendors: batch.map((row) => toVendorInput({ ...row })) },
      }),
    )
  }
  for (const update of plan.vendorLinks) {
    calls.push(() =>
      client.mutate({
        mutation: UpdateVendorDocument,
        variables: { id: update.id, links: update.links },
      }),
    )
  }
  for (const batch of chunk(plan.items)) {
    calls.push(() =>
      client.mutate({
        mutation: BulkCreateItemsDocument,
        variables: {
          items: batch.map(({ key: _key, shopping: _shopping, ...row }) =>
            toItemInput({ ...row }),
          ),
        },
      }),
    )
  }
  for (const batch of chunk(plan.stocks)) {
    calls.push(() =>
      client.mutate({
        mutation: BulkCreateItemStocksDocument,
        variables: {
          itemStocks: batch.map((row) => toItemStockInput({ ...row })),
        },
      }),
    )
  }
  const total = steps(calls.length)
  if (done > 0) onProgress?.(done, total)
  for (const call of calls) {
    await call()
    done++
    onProgress?.(done, total)
  }
  onProgress?.(total, total)
  // The bulk import keeps the plan's ids
  return new Map(plan.items.map((item) => [item.key, item.id]))
}
