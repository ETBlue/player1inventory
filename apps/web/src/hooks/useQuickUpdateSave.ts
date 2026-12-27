import { useCallback, useMemo } from 'react'
import { useRefetchAfterWrite } from '@/apollo/refetchAfterWrite'
import { PantryDataDocument } from '@/generated/graphql'
import {
  type ItemSettingsPlan,
  locationRolesStatus,
  planItemSettingsChange,
  planRewritesMore,
  type QuickUpdateSettingsAccess,
  type QuickUpdateSettingsChange,
  type QuickUpdateStockValues,
  recipeUpdatesFor,
  type StockSettingsValues,
  settingsToItemUpdates,
} from '@/lib/itemSettingsChange'
import type { Item, PantryItem, StockFields } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useDataMode } from './useDataMode'
import { useAppLanguage } from './useDisplayName'
import { useItemStocks } from './useItemStocks'
import { useApplyUnitSwitch, useUpdateItem } from './useItems'
import { useLocations } from './useLocations'
import { usePermissions } from './usePermissions'
import { useRecipes } from './useRecipes'
import { useSubLocationView } from './useSubLocationView'

// The save behind the pantry's quick edit dialog, for all four pantry views
// (plan `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`,
// task Q.5, decisions 5 to 7). It replaces the four copies of the same save
// code, and it adds the stock settings (three at first, nine since the
// Advanced section of 2026-12-04, decision Q6).
//
// `settingsAccess` is what the dialog needs to show the settings. `save` is
// what the view's `onSubmit` calls, inside its own pending `try`/`finally`.
// `save` rejects when a write fails; the dialog shows `common.saveFailed`.
//
// | Case | Writes |
// |---|---|
// | no setting changed | `updateItem` with the stock fields only (today's write) |
// | a setting changed, the plan rewrites nothing else | ONE `updateItem` with the settings and the stock fields |
// | a setting changed, the plan rewrites more | `applyUnitSwitch` (settings, every location of the plan, recipes), then `updateItem` with the stock fields only |
//
// In the last case the ACTIVE location's conversion is in the first write too
// (the plan builds it from the STORED row). So when the second write fails,
// the item and every location are already in the new state, and nothing is
// left in mixed units. The second write keeps today's stock count log rule:
// the unit switch writes no log row.
export function useQuickUpdateSave(item: PantryItem | null): {
  settingsAccess: QuickUpdateSettingsAccess
  save: (
    stock: QuickUpdateStockValues,
    settings?: QuickUpdateSettingsChange,
  ) => Promise<void>
} {
  const { mode } = useDataMode()
  // The plan's recipe names and the package unit's mirror are in the app
  // language (catalog names, D.4 and D.5).
  const language = useAppLanguage()
  const { canEditCatalog, roleKnown, canEditLocation } = usePermissions()
  const updateItem = useUpdateItem()
  const applyUnitSwitch = useApplyUnitSwitch()
  const { activeLocationId } = useActiveLocation()
  const { totalView } = useSubLocationView()
  const { refetchAfterWrite } = useRefetchAfterWrite()

  const itemId = item?.id ?? ''
  const { data: recipes, isError: recipesFailed } = useRecipes()
  // `''` turns the read off (both modes skip an empty id).
  const { data: stocks, isError: stocksFailed } = useItemStocks(itemId)
  // Only names and orders the plan's rows; a missing name falls back to the
  // location id. So the plan does not wait for it (the Info tab's rule).
  const { data: locations, isError: locationsFailed } = useLocations()
  const locationRoles = locationRolesStatus({
    data: locations,
    isError: locationsFailed,
  })

  // Keyed on `data`, not `isLoading`: a read that failed with nothing cached
  // has no data and is not loading either.
  const readsMissing = recipes === undefined || stocks === undefined
  const readsFailed = readsMissing && (recipesFailed || stocksFailed)

  const plan = useMemo(() => {
    if (!item || readsMissing) return null
    return (next: StockSettingsValues): ItemSettingsPlan =>
      planItemSettingsChange({
        item,
        // The dialog's own unit and package size (quick edit settings UX,
        // decisions Q4 and Q7): Track in measurement can change there, and
        // Consumable off moves an item to packages. Until 2026-12-04 the
        // dialog could not change them, so the plan read the stored ones.
        next,
        recipes,
        stocks,
        locations,
        language,
      })
  }, [item, readsMissing, recipes, stocks, locations, language])

  // The location the dialog edits: the item's joined stock row. A location
  // name, not a catalog name: destructured, so the catalog name read guard
  // (`catalogNameReads.guard.test.ts`) does not count it.
  const { name: locationName = '' } =
    locations?.find((l) => l.id === item?.locationId) ?? {}

  const settingsAccess = useMemo<QuickUpdateSettingsAccess>(
    () => ({
      canEdit: canEditCatalog,
      showReadOnlyNote: roleKnown && !canEditCatalog,
      scope: mode === 'cloud' ? 'household' : 'device',
      plan,
      readsFailed,
      canEditLocation,
      locationRoles,
      locationName,
    }),
    [
      canEditCatalog,
      roleKnown,
      mode,
      plan,
      readsFailed,
      canEditLocation,
      locationRoles,
      locationName,
    ],
  )

  const { mutateAsync: updateItemAsync } = updateItem
  const { mutateAsync: applyUnitSwitchAsync } = applyUnitSwitch

  const save = useCallback(
    async (
      stock: QuickUpdateStockValues,
      settings?: QuickUpdateSettingsChange,
    ) => {
      if (!item) throw new Error('useQuickUpdateSave: no item to save.')
      // The place the dialog edits (sub-locations plan PR W2): on the total
      // view `item` can be a sub-location's own row. Sent only when it is
      // not the active location, so the own view writes as before.
      const place =
        item.locationId && item.locationId !== activeLocationId
          ? { locationId: item.locationId }
          : {}
      // Cloud: `useUpdateItem` reads the place's own list again, not the
      // total view's (`includeSubLocations`). The tab that wrote must read
      // it itself; the live event goes to other tabs only.
      const refetchTotal = async () => {
        if (mode !== 'cloud' || !totalView) return
        await refetchAfterWrite([
          {
            query: PantryDataDocument,
            variables: {
              locationId: activeLocationId,
              includeSubLocations: true,
            },
          },
        ])
      }
      const stockWrite = async () => {
        await updateItemAsync({ id: item.id, updates: stockUpdates, ...place })
        await refetchTotal()
      }
      // `dueDate?: Date | undefined` (the dialog's conditional presence) vs
      // `StockFields`' `dueDate?: Date`: the key's presence is the message,
      // see the comment on `QuickUpdateDialogProps`.
      const stockUpdates = stock as Partial<StockFields>
      // A person who may not edit the catalog never sends a setting, even
      // when a dialog bug hands one over. The server would refuse it, and the
      // stock change in the same Update would fail with it, every time.
      const write =
        settings && canEditCatalog
          ? settingsToItemUpdates(settings.updates, language)
          : undefined
      const changed = write?.updates
      // A changed package unit: its map, sent on purpose (catalog names,
      // D.5). The hooks never send a map from `updates`.
      const newNames = write?.newNames ? { newNames: write.newNames } : {}

      // No setting changed (or none may be sent): exactly today's write.
      if (!settings || !changed || Object.keys(changed).length === 0) {
        await stockWrite()
        return
      }

      // A setting changed, and nothing else moves: one write. Local: one
      // Dexie transaction. Cloud: `updateItem`, then `upsertItemStock`
      // (`useUpdateItem` splits them in that order).
      if (!planRewritesMore(settings.plan)) {
        await updateItemAsync({
          id: item.id,
          updates: { ...(changed as Partial<Item>), ...stockUpdates },
          ...newNames,
          ...place,
        })
        await refetchTotal()
        return
      }

      // The plan rewrites more: the unit switch first, in one transaction,
      // then the stock fields of the active location. A failed first write
      // throws here, so no stock write is sent.
      await applyUnitSwitchAsync({
        itemId: item.id,
        updates: changed as Partial<Item>,
        ...newNames,
        // The dialog's numbers, not the plan's: the person may have typed
        // other whole numbers in the confirm, and the active location's row
        // holds the numbers of the dialog itself (shelf design C29, C34).
        stockConversions: settings.stockConversions.map((conversion) => ({
          locationId: conversion.locationId,
          quantities: conversion.after as Partial<StockFields>,
        })),
        // Resolved before any write: the Dexie batch must be handed finished
        // rows (see `applyUnitSwitchBatch`).
        recipeUpdates: recipeUpdatesFor(settings.plan, recipes, item.id),
      })
      await stockWrite()
    },
    [
      item,
      canEditCatalog,
      language,
      recipes,
      updateItemAsync,
      applyUnitSwitchAsync,
      activeLocationId,
      mode,
      totalView,
      refetchAfterWrite,
    ],
  )

  return { settingsAccess, save }
}
