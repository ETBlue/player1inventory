import { namesOrLegacy } from '@/lib/catalogRows'
import {
  consumableRuleOf,
  fromNamePairs,
  type Item,
  type ItemStock,
  type Link,
  type LocalizedNames,
  type Location,
  type NamePair,
  namesFromLegacyName,
  normaliseNames,
  type Recipe,
  type Shelf,
  type ShoppingCart,
  storedLinksOf,
  type Tag,
  type TagType,
  type Vendor,
} from '@/types'

// Catalog names (design 2026-11-28; plan task W.1). GraphQL answers a names
// map as a list of `{ lang, value }` pairs, and the web keeps a map
// (`LocalizedNames`). This turns one field into a map:
//
// | The field holds | The map |
// |---|---|
// | a list of pairs (a GraphQL result) | `fromNamePairs` |
// | a map (a backup file row: `importData.ts` runs those through `deserializeRecipe`) | `normaliseNames` |
// | nothing (a cache entry saved before task W.4, or a document that does not select the map, such as `CreateItem` for the units) | `namesFromLegacyName` of the old field |
//
// Every catalog deserializer below calls it, so a cloud row a QUERY hook
// returns always has its maps, the same as a local row read through
// `lib/catalogRows.ts`. Since task W.4 the cloud write hooks run their
// mutation results through them too.
export function namesFromWire(value: unknown, legacy: unknown): LocalizedNames {
  if (Array.isArray(value)) return fromNamePairs(value as NamePair[])
  if (value != null && typeof value === 'object') {
    return normaliseNames(value as Record<string, unknown>)
  }
  return namesFromLegacyName(typeof legacy === 'string' ? legacy : undefined)
}

// For `names` only: a map with no name counts as missing, the same rule as
// `namesOrLegacy` in lib/catalogRows.ts. The unit maps call `namesFromWire`
// directly, because an empty unit map is valid and means "no unit".
export function withWireNames(raw: Record<string, unknown>): {
  names: LocalizedNames
} {
  return {
    names: namesOrLegacy(
      namesFromWire(raw.names, raw.name),
      typeof raw.name === 'string' ? raw.name : undefined,
    ),
  }
}

// Descriptions (notes design 2026-12-07, D1, D4; notes plan task 5.3). GraphQL
// answers `description: null` for "no description", and the web types say
// `description?: string`. So the row keeps every other key and gets
// `description` only when it is a string.
//
// `item: true` also reads an item's old `note` (a backup file written before
// notes PR 5, or a cache entry saved before it), when there is no
// `description`, and drops `note` (trap T8). Only items: an inventory log has
// its own `note`, and does not come through here.
export function withWireDescription(
  raw: Record<string, unknown>,
  item = false,
): Record<string, unknown> {
  const { description, ...rest } = raw
  let text = typeof description === 'string' ? description : undefined
  if (item) {
    const { note, ...withoutNote } = rest
    if (text === undefined && typeof note === 'string') text = note
    return text === undefined
      ? withoutNote
      : { ...withoutNote, description: text }
  }
  return text === undefined ? rest : { ...rest, description: text }
}

// Links (catalog templates plan task L2.3). GraphQL answers
// `links: [{ url, kind: null, __typename: 'Link' }]`; the web types say
// `{ url, kind?, title? }`. `storedLinksOf` keeps `url`, a non-empty `kind`
// and a non-empty `title` (plan PR L1b) only,
// so neither `__typename` nor `kind: null` reaches a row, and a row sent back
// as a `LinkInput` passes GraphQL validation. A result that did not select
// `links` keeps no key: readers use `row.links ?? []`.
export function withWireLinks(raw: Record<string, unknown>): {
  links?: Link[]
} {
  return Array.isArray(raw.links) ? { links: storedLinksOf(raw.links) } : {}
}

// GraphQL returns createdAt/updatedAt as ISO strings; convert to Date.
//
// The return type is `Item`, the global catalog shape: cloud locations PR 5
// removed the five stock STATE fields from the cloud `Item`
// (`apps/server/src/schema/item.graphql`), so there is nothing per-location
// left to carry and no `dueDate` to convert. A quantity or a due date reaches
// the UI only through `deserializeItemStock` and `joinItemStock`
// (`hooks/useItems.ts`).
export function deserializeItem(raw: Record<string, unknown>): Item {
  return {
    ...withWireDescription(raw, true),
    ...withWireNames(raw),
    ...withWireLinks(raw),
    packageUnitNames: namesFromWire(raw.packageUnitNames, raw.packageUnit),
    measurementUnitNames: namesFromWire(
      raw.measurementUnitNames,
      raw.measurementUnit,
    ),
    // `parseWireDate`, not `new Date(raw)`: the `UpdateItem` and
    // `ApplyUnitSwitch` results select no `createdAt`, and `new Date(undefined)`
    // is an Invalid Date (issue #263). Epoch is the fallback, as for the others.
    createdAt: parseWireDate(raw.createdAt) ?? new Date(0),
    updatedAt: parseWireDate(raw.updatedAt) ?? new Date(0),
  } as Item
}

// GraphQL declares ItemStock's createdAt/updatedAt as `String!` and dueDate as
// `String` (`apps/server/src/schema/itemStock.graphql`), all ISO — the same
// wire shape `deserializeLocation` handles, and parsed the same way, so a
// missing or epoch-millis value cannot become an Invalid Date (issue #263).
//
// `__typename` is dropped rather than spread through: the joined result is an
// `Item` shape, and `joinItemStock` spreads the row's remaining keys onto it,
// so keeping it would stamp `__typename: 'ItemStock'` onto a pantry item.
export function deserializeItemStock(raw: Record<string, unknown>): ItemStock {
  const { __typename, ...rest } = raw as Record<string, unknown> & {
    __typename?: string
  }
  void __typename
  return {
    ...rest,
    dueDate: parseWireDate(rest.dueDate),
    createdAt: parseWireDate(rest.createdAt) ?? new Date(0),
    updatedAt: parseWireDate(rest.updatedAt) ?? new Date(0),
  } as ItemStock
}

// GraphQL Vendor has no createdAt (absent from the SDL, from Prisma, and from
// every selection set); only a local backup carries one, as an ISO string. Use
// epoch as a safe fallback. See `parseWireDate` below for why an Invalid Date
// is never an acceptable outcome here.
export function deserializeVendor(raw: Record<string, unknown>): Vendor {
  return {
    ...withWireDescription(raw),
    ...withWireNames(raw),
    ...withWireLinks(raw),
    createdAt: parseWireDate(raw.createdAt) ?? new Date(0),
  } as Vendor
}

// GraphQL Recipe has no createdAt/updatedAt (absent from the SDL, from Prisma,
// and from every selection set); only a local backup carries them, as ISO
// strings. Use epoch as a safe fallback. `lastCookedAt` *is* in the schema and
// arrives as an ISO string.
export function deserializeRecipe(raw: Record<string, unknown>): Recipe {
  return {
    ...withWireDescription(raw),
    ...withWireNames(raw),
    createdAt: parseWireDate(raw.createdAt) ?? new Date(0),
    updatedAt: parseWireDate(raw.updatedAt) ?? new Date(0),
    lastCookedAt: raw.lastCookedAt
      ? new Date(raw.lastCookedAt as string)
      : undefined,
  } as Recipe
}

// GraphQL Shelf has no createdAt/updatedAt; use epoch as a safe fallback.
// GraphQL may return null for filterConfig array fields when no filters are set;
// normalize nulls to empty arrays so callers can safely call .length / .includes.
// `consumable: null` (no rule) becomes NO key, the same as a local shelf: "no
// key" is the one way the web says "All" (shelf consumable B.2).
export function deserializeShelf(raw: Record<string, unknown>): Shelf {
  const filterConfig = raw.filterConfig as
    | {
        tagIds: string[] | null
        vendorIds: string[] | null
        recipeIds: string[] | null
        consumable?: string | null
      }
    | undefined
    | null
  const { consumable, ...lists } = filterConfig ?? {}
  const rule = consumableRuleOf(consumable)

  return {
    ...withWireDescription(raw),
    ...withWireNames(raw),
    createdAt: parseWireDate(raw.createdAt) ?? new Date(0),
    updatedAt: parseWireDate(raw.updatedAt) ?? new Date(0),
    ...(filterConfig != null && {
      filterConfig: {
        ...lists,
        tagIds: filterConfig.tagIds ?? [],
        vendorIds: filterConfig.vendorIds ?? [],
        recipeIds: filterConfig.recipeIds ?? [],
        ...(rule ? { consumable: rule } : {}),
      },
    }),
  } as Shelf
}

// GraphQL Tag and TagType carry no dates, so the names map is the only field
// to convert. Before these existed `useTags.ts` cast the result straight to
// `Tag[]` / `TagType[]`, so `names` would have been a list of pairs at run time
// while `tsc` saw a map.
export function deserializeTag(raw: Record<string, unknown>): Tag {
  return { ...withWireDescription(raw), ...withWireNames(raw) } as Tag
}

export function deserializeTagType(raw: Record<string, unknown>): TagType {
  return { ...withWireDescription(raw), ...withWireNames(raw) } as TagType
}

// GraphQL Location declares createdAt/updatedAt as `String!`
// (apps/server/src/schema/location.graphql), so both are present on the live
// wire as ISO strings. They still go through `parseWireDate` rather than
// `new Date(raw)`: a local backup or an older payload can carry a missing or
// epoch-millis value, and `new Date(undefined)` yields an *Invalid Date* whose
// NaN `getTime()` survives `??` and silently no-ops every comparator that
// touches it. That is issue #263 exactly. Epoch is the safe fallback, matching
// `deserializeShelf` / `deserializeVendor`.
export function deserializeLocation(raw: Record<string, unknown>): Location {
  return {
    ...withWireDescription(raw),
    createdAt: parseWireDate(raw.createdAt) ?? new Date(0),
    updatedAt: parseWireDate(raw.updatedAt) ?? new Date(0),
  } as Location
}

// `Cart.lastPurchasedAt` has reached the client in two wire formats. ISO 8601 is
// the intended one, restored by the server's `Cart` type resolver. Between
// Jun 10 2026 (when that type resolver was dropped) and its restoration, the raw
// Prisma `Date` sat in the schema's `String` slot and graphql-js serialized it
// via `Date.prototype.valueOf()` — shipping epoch millis as a digit-string
// ("1787827334343"). `new Date()` parses ISO but yields an *Invalid Date* for
// the digit form, so parse that form explicitly.
//
// This matters beyond the live wire: every cloud backup exported in that window
// still stores the digit-string, and `importData` re-reads them.
//
// An unparseable value yields `undefined` rather than an Invalid Date — an
// Invalid Date's NaN `getTime()` is not caught by `?? 0`, so it silently turns
// every comparator that touches it into a no-op (which is exactly how the
// shopping page's "last purchased" sort stopped sorting).
export function parseWireDate(raw: unknown): Date | undefined {
  if (raw == null) return undefined
  const date =
    raw instanceof Date
      ? raw
      : typeof raw === 'number'
        ? new Date(raw)
        : /^-?\d+$/.test(String(raw))
          ? new Date(Number(raw))
          : new Date(String(raw))
  return Number.isNaN(date.getTime()) ? undefined : date
}

// Converts lastPurchasedAt to a Date, tolerating both wire formats. See
// `parseWireDate` above. A server `description: null` becomes no description,
// and the links lose `__typename` and `kind: null`, so a cloud cart has the
// same shape as a local one (cart description design 6.1).
export function deserializeCart(raw: Record<string, unknown>): ShoppingCart {
  return {
    ...withWireDescription(raw),
    ...withWireLinks(raw),
    lastPurchasedAt: parseWireDate(raw.lastPurchasedAt),
  } as ShoppingCart
}
