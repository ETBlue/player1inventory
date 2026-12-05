import type { BulkEditAccess } from '@/hooks/useBulkItemEdit'
import type { BulkItem } from '@/lib/bulkItemEdit'
import type { ItemStock } from '@/types'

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
    scope: 'device',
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
    scope: 'household',
    ...extra,
  })
}
