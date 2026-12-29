import type { BulkEditAccess } from '@/hooks/useBulkItemEdit'
import type { BulkItem } from '@/lib/bulkItemEdit'
import {
  type ItemStock,
  type Tag,
  TagColor,
  type TagType,
  type Vendor,
} from '@/types'

// Fixtures for `BulkEditDialog`'s `access` prop (bulk edit items, plan task
// B.5). Tests and stories of the dialog use these instead of the real
// `useBulkItemEdit`, so they need no Dexie or Apollo.

/** A picked item joined with its row at the active location. */
export function bulkItem(id: string, extra: Partial<BulkItem> = {}): BulkItem {
  return {
    id,
    name: id,
    names: { en: id },
    targetUnit: 'package',
    consumeAmount: 1,
    packageUnitNames: { en: 'bag' },
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    isActive: true,
    consumable: true,
    expirationMode: 'disabled',
    ...extra,
  }
}

/** An item tracked in grams, 500 g per package. */
export function gramsItem(id: string, extra: Partial<BulkItem> = {}) {
  return bulkItem(id, {
    targetUnit: 'measurement',
    measurementUnitNames: { en: 'g' },
    amountPerPackage: 500,
    consumeAmount: 100,
    targetQuantity: 750,
    refillThreshold: 250,
    ...extra,
  })
}

/** One stock row, for `stocksByItem`. */
export function stockRow(
  itemId: string,
  locationId: string,
  extra: Partial<ItemStock> = {},
): ItemStock {
  const now = new Date('2026-12-01T00:00:00.000Z')
  return {
    id: `${itemId}-${locationId}`,
    itemId,
    locationId,
    packedQuantity: 1,
    unpackedQuantity: 0,
    targetQuantity: 2,
    refillThreshold: 1,
    createdAt: now,
    updatedAt: now,
    ...extra,
  }
}

export const HOME = 'home'
export const OFFICE = 'office'

/** An owner or manager with every read done. No stock rows, no recipes. */
export function editableAccess(
  extra: Partial<BulkEditAccess> = {},
): BulkEditAccess {
  return {
    canEditCatalog: true,
    showMemberNote: false,
    locationId: HOME,
    locationName: 'Home',
    recipes: [],
    stocksByItem: new Map(),
    locations: [
      {
        id: HOME,
        name: 'Home',
        order: 0,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
      {
        id: OFFICE,
        name: 'Office',
        order: 1,
        createdAt: new Date(0),
        updatedAt: new Date(0),
      },
    ],
    readsFailed: false,
    canEditLocation: () => true,
    locationRoles: 'ready',
    tagTypes: [],
    tags: [],
    vendors: [],
    ...extra,
  }
}

/** A household member who is a participant at the active location (B21). */
export function memberAccess(
  extra: Partial<BulkEditAccess> = {},
): BulkEditAccess {
  return editableAccess({
    canEditCatalog: false,
    showMemberNote: true,
    ...extra,
  })
}

/**
 * Demo tag types, tags and vendors for the tag and vendor tick lists
 * (issue #715): two tag types, a child tag, and vendors whose names keep
 * their own casing.
 */
export function linkCatalog(): Pick<
  BulkEditAccess,
  'tagTypes' | 'tags' | 'vendors'
> {
  const at = new Date(0)
  const tagType = (id: string): TagType => ({
    id,
    name: id,
    names: { en: id },
    color: TagColor.blue,
  })
  const tag = (id: string, typeId: string, parentId?: string): Tag => ({
    id,
    name: id,
    names: { en: id },
    typeId,
    ...(parentId ? { parentId } : {}),
  })
  const vendor = (id: string, name: string): Vendor => ({
    id,
    name,
    names: { en: name },
    createdAt: at,
  })
  return {
    tagTypes: [tagType('category'), tagType('storage')],
    tags: [
      tag('dairy', 'category'),
      tag('cheese', 'category', 'dairy'),
      tag('vegetables', 'category'),
      tag('fridge', 'storage'),
      tag('pantry shelf', 'storage'),
    ],
    vendors: [
      vendor('costco', 'Costco'),
      vendor('iherb', 'iHerb'),
      vendor('7-eleven', '7-Eleven'),
    ],
  }
}
