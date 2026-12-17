// Items follow the template (owner answer of 2026-12-17, question 5). When
// a new app version changes a template item's nutrients (or a built-in
// limit), each item whose rows came from the template gets the current rows,
// as a whole, in STORED rows: the MCP tools and `itemsByEffect` read those
// on the server.
//
// | Step | Where |
// |---|---|
// | Is a run needed? `TEMPLATE_NUTRIENTS_VERSION` against the value stored for this device, mode and household. No template load, no query | `useTemplateNutrientSyncNeeded` |
// | The run: load the template, compare (`templateNutrientUpdates`), write the changed items in one call | `useTemplateNutrientSyncRun` |
// | Done: store the version. A failed run stores nothing, so the next app start tries again | same |
//
// Only a person who may write the catalog runs it (cloud: `manager` or
// `owner`; local: always). A member's device waits for one of them.
import { useApolloClient } from '@apollo/client/react'
import { useEffect, useRef } from 'react'
import { getShownHouseholdId } from '@/apollo/householdGuard'
import { TEMPLATE_NUTRIENTS_VERSION } from '@/data/templateNutrientsVersion'
import { db } from '@/db'
import {
  getAllItemNutrients,
  getLocalReference,
} from '@/db/referenceOperations'
import {
  AllItemNutrientsDocument,
  type AllItemNutrientsQuery,
  GetItemsDocument,
  type GetItemsQuery,
  NutrientsDocument,
  type NutrientsQuery,
} from '@/generated/graphql'
import {
  type ItemNutrientView,
  itemNutrientViewOfRow,
  itemNutrientViewOfWire,
  nutrientViewOfWire,
  nutrientViewsOf,
} from '@/lib/referenceView'
import { loadTemplate } from '@/lib/templateLoader'
import {
  type NutrientLimitsRow,
  templateNutrientUpdates,
} from '@/lib/templateNutrients'
import { fromNamePairs, type LocalizedNames } from '@/types'
import { useDataMode } from './useDataMode'
import { useReplaceItemNutrients } from './useNutrients'
import { usePermissions } from './usePermissions'

/** The localStorage key of the last synced version. */
export function templateNutrientSyncKey(
  mode: string,
  householdId: string | null,
): string {
  return `template-nutrients-synced:${mode}:${householdId ?? 'local'}`
}

/** The storage key when a run is needed, else `undefined`. */
export function useTemplateNutrientSyncNeeded(): string | undefined {
  const { mode } = useDataMode()
  const { roleKnown, canEditCatalog } = usePermissions()
  if (!canEditCatalog || (mode === 'cloud' && !roleKnown)) return undefined
  const householdId = mode === 'cloud' ? getShownHouseholdId() : null
  if (mode === 'cloud' && !householdId) return undefined
  const key = templateNutrientSyncKey(mode, householdId)
  try {
    if (localStorage.getItem(key) === TEMPLATE_NUTRIENTS_VERSION) {
      return undefined
    }
  } catch {
    return undefined
  }
  return key
}

interface SyncInputs {
  items: { id: string; names?: LocalizedNames; name?: string }[]
  stored: Map<string, ItemNutrientView[]>
  nutrients: NutrientLimitsRow[]
}

/**
 * The run reads once, by itself, and from the server in cloud (not from a
 * cache that may be old): it needs no query hook, so nothing stays active.
 */
export function useTemplateNutrientSyncRun(storageKey: string): void {
  const { mode } = useDataMode()
  const client = useApolloClient()
  const { replaceItemNutrients } = useReplaceItemNutrients()
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    const read = async (): Promise<SyncInputs> => {
      if (mode !== 'cloud') {
        const stored = new Map<string, ItemNutrientView[]>()
        for (const row of await getAllItemNutrients()) {
          const list = stored.get(row.itemId) ?? []
          list.push(itemNutrientViewOfRow(row))
          stored.set(row.itemId, list)
        }
        return {
          items: await db.items.toArray(),
          stored,
          nutrients: nutrientViewsOf(await getLocalReference()),
        }
      }
      const [items, rows, nutrients] = await Promise.all([
        client.query<GetItemsQuery>({
          query: GetItemsDocument,
          fetchPolicy: 'network-only',
        }),
        client.query<AllItemNutrientsQuery>({
          query: AllItemNutrientsDocument,
          fetchPolicy: 'network-only',
        }),
        client.query<NutrientsQuery>({
          query: NutrientsDocument,
          fetchPolicy: 'network-only',
        }),
      ])
      if (!items.data || !rows.data || !nutrients.data) {
        throw new Error('A read gave no data')
      }
      return {
        items: items.data.items.map((item) => ({
          id: item.id,
          names: fromNamePairs(item.names),
        })),
        stored: new Map(
          rows.data.items.map((item) => [
            item.id,
            item.nutrients.map(itemNutrientViewOfWire),
          ]),
        ),
        nutrients: nutrients.data.nutrients.map(nutrientViewOfWire),
      }
    }
    void (async () => {
      try {
        const [inputs, template] = await Promise.all([read(), loadTemplate()])
        await replaceItemNutrients(
          templateNutrientUpdates(
            inputs.items,
            inputs.stored,
            template.templateItems,
            inputs.nutrients,
          ),
        )
        localStorage.setItem(storageKey, TEMPLATE_NUTRIENTS_VERSION)
      } catch {
        // Nothing stored: the next app start tries again
      }
    })()
  }, [mode, client, replaceItemNutrients, storageKey])
}
