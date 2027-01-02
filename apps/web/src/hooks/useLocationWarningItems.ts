import { useApolloClient } from '@apollo/client/react'
import {
  type StockWarningFlags,
  stockWarningFlags,
  type WarningItem,
} from '@p1i/types'
import { liveQuery } from 'dexie'
import { useEffect, useMemo, useState } from 'react'
import {
  getLocalStockWarningRows,
  type LocalStockWarningRow,
} from '@/db/operations'
import {
  LastPurchaseDatesDocument,
  type LastPurchaseDatesQuery,
  type LastPurchaseDatesQueryVariables,
  useLocationWarningStockQuery,
} from '@/generated/graphql'
import { namesFromWire } from '@/lib/deserialization'
import {
  hasWarningSwitch,
  locationSwitchesOf,
  WARNING_KINDS,
  type WarningKind,
} from '@/lib/locationWarnings'
import type { Location } from '@/types'
import { useDataMode } from './useDataMode'
import type { NamedRow } from './useDisplayName'
import { useLocations } from './useLocations'
import { useLocationWarnings } from './useLocationWarnings'

export { WARNING_KINDS, type WarningKind }

/** One row of the warning panel's list: one stock row with its warnings. */
export interface WarningListEntry {
  itemId: string
  /** The location of the stock row: the panel's location or one below it. */
  locationId: string
  item: NamedRow
  /** Its warnings, in the order of `WARNING_KINDS`; never empty. */
  kinds: WarningKind[]
}

const SWITCH_OF: Record<WarningKind, keyof Location> = {
  expiring: 'warnExpiring',
  notChecked: 'warnNotChecked',
  low: 'warnLowStock',
}

/**
 * The items behind one location's warning mark, for the warning panel
 * (sub-locations plan PR W3, owner review of #763; one list since the owner
 * request of 2027-01-01): the warnings that are on (`kinds`) at the location
 * or at a place that feeds its mark
 * (`useLocationWarnings().placesOf`: the sub-locations only with "Include
 * sub-locations" AND "Show warnings from sub-locations"), and ONE entry per stock
 * row with at least one warning, with all of its warnings (`entries`, in no
 * set order: the list orders them). Each row is judged by its OWN location's
 * switches (`stockWarningFlags`, the rule of the counts), so the list matches
 * the mark.
 *
 * | Mode | Source |
 * |---|---|
 * | local | a Dexie `liveQuery` of `getLocalStockWarningRows` |
 * | cloud | `LocationWarningStock` (in `QUERIES_BY_KIND` STOCK and CATALOG), plus `LastPurchaseDates` per place for the "days from purchase" items |
 *
 * Read only while `enabled` (the panel is open). Known gap: a low
 * interchangeable group counts in the mark (cloud) but is not listed.
 */
export function useLocationWarningItems(
  locationId: string,
  enabled: boolean,
): { kinds: WarningKind[]; entries: WarningListEntry[]; isLoading: boolean } {
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const { data: rows = [] } = useLocations()
  const { placesOf } = useLocationWarnings()
  const placeIds = placesOf(locationId)
  const placeKey = placeIds.join(',')
  // biome-ignore lint/correctness/useExhaustiveDependencies: `placeKey` stands for `placeIds`
  const places = useMemo(() => {
    const byId = new Map(rows.map((row) => [row.id, row]))
    return placeIds
      .map((id) => byId.get(id))
      .filter(
        (row): row is Location => row !== undefined && hasWarningSwitch(row),
      )
  }, [rows, placeKey])
  const kinds = useMemo(
    () =>
      WARNING_KINDS.filter((kind) =>
        places.some((place) => place[SWITCH_OF[kind]] === true),
      ),
    [places],
  )
  const active = enabled && places.length > 0

  const local = useLocalRows(!isCloud && active ? placeIds : null)
  const cloud = useCloudRows(isCloud && active, locationId, places)

  const flagged = isCloud ? cloud.rows : local
  const entries = useMemo(() => {
    if (!flagged) return []
    return flagged.map(({ itemId, locationId: at, item, flags }) => ({
      itemId,
      locationId: at,
      item,
      kinds: WARNING_KINDS.filter((kind) => flags[kind]),
    }))
  }, [flagged])
  return {
    kinds: active ? kinds : [],
    entries: active ? entries : [],
    isLoading: active && flagged === undefined,
  }
}

interface FlaggedRow {
  itemId: string
  locationId: string
  item: WarningListEntry['item']
  flags: StockWarningFlags
}

function useLocalRows(placeIds: string[] | null): FlaggedRow[] | undefined {
  const [data, setData] = useState<LocalStockWarningRow[] | undefined>()
  const key = placeIds?.join(',') ?? null
  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` stands for `placeIds`
  useEffect(() => {
    if (key === null || !placeIds) {
      setData(undefined)
      return
    }
    const subscription = liveQuery(() =>
      getLocalStockWarningRows(placeIds),
    ).subscribe({ next: setData, error: () => setData([]) })
    return () => subscription.unsubscribe()
  }, [key])
  return data
}

function useCloudRows(
  enabled: boolean,
  locationId: string,
  places: Location[],
): { rows: FlaggedRow[] | undefined } {
  const client = useApolloClient()
  const placeIds = places.map((place) => place.id)
  const stock = useLocationWarningStockQuery({
    // The subtree is needed when ANY place below the location warns, also
    // when the location itself has every warning off (then `places` holds
    // only sub-locations: owner request 2027-01-02)
    variables: {
      locationId,
      includeSubLocations: places.some((place) => place.id !== locationId),
    },
    skip: !enabled,
    fetchPolicy: 'cache-and-network',
  })
  const data = stock.data
  // "Days from purchase" items count from their last purchase at the place
  // (the rule of `locationWarnings`): one `LastPurchaseDates` per place with
  // "Expiring soon" on, only for those items.
  const purchaseItems = useMemo(() => {
    if (!data) return []
    const fromPurchase = new Set(
      data.items
        .filter((item) => item.expirationMode === 'days from purchase')
        .map((item) => item.id),
    )
    return places
      .filter((place) => place.warnExpiring)
      .map((place) => ({
        locationId: place.id,
        itemIds: data.itemStocks
          .filter(
            (row) =>
              row.locationId === place.id && fromPurchase.has(row.itemId),
          )
          .map((row) => row.itemId),
      }))
      .filter((entry) => entry.itemIds.length > 0)
  }, [data, places])
  const purchaseKey = JSON.stringify(purchaseItems)
  // Read with the client, not a hook per place (the number of places
  // changes). A failed read counts no "days from purchase" item as expiring.
  const [dates, setDates] = useState<{
    key: string
    map: Map<string, Date>
  } | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: `purchaseKey` stands for `purchaseItems`
  useEffect(() => {
    if (!enabled || data === undefined) return
    if (purchaseItems.length === 0) {
      setDates({ key: purchaseKey, map: new Map() })
      return
    }
    let live = true
    const result = new Map<string, Date>()
    Promise.all(
      purchaseItems.map(async ({ locationId: at, itemIds }) => {
        const answer = await client.query<
          LastPurchaseDatesQuery,
          LastPurchaseDatesQueryVariables
        >({
          query: LastPurchaseDatesDocument,
          variables: { itemIds, locationId: at },
          fetchPolicy: 'network-only',
        })
        for (const row of answer.data?.lastPurchaseDates ?? []) {
          if (row.date) result.set(`${at}:${row.itemId}`, new Date(row.date))
        }
      }),
    )
      .catch(() => undefined)
      .then(() => {
        if (live) setDates({ key: purchaseKey, map: result })
      })
    return () => {
      live = false
    }
  }, [enabled, data === undefined, purchaseKey, client])
  const dateMap = dates?.key === purchaseKey ? dates.map : undefined

  // biome-ignore lint/correctness/useExhaustiveDependencies: `placeIds` follows `places`
  const rows = useMemo(() => {
    if (!enabled || !data || !dateMap) return undefined
    const items = new Map(data.items.map((item) => [item.id, item]))
    const switchesOf = new Map(
      places.map((place) => [place.id, locationSwitchesOf(place)]),
    )
    const now = new Date()
    const result: FlaggedRow[] = []
    for (const at of placeIds) {
      const switches = switchesOf.get(at)
      if (!switches) continue
      for (const row of data.itemStocks) {
        if (row.locationId !== at) continue
        const item = items.get(row.itemId)
        if (!item) continue
        const flags = stockWarningFlags(
          {
            ...row,
            dueDate: row.dueDate ? new Date(row.dueDate) : null,
            lastCheckedAt: row.lastCheckedAt
              ? new Date(row.lastCheckedAt)
              : null,
          },
          item as WarningItem,
          switches,
          now,
          dateMap.get(`${at}:${row.itemId}`),
        )
        if (flags.expiring || flags.notChecked || flags.low)
          result.push({
            itemId: row.itemId,
            locationId: at,
            item: {
              name: item.name,
              names: namesFromWire(item.names, item.name),
            },
            flags,
          })
      }
    }
    return result
  }, [enabled, data, dateMap, places])
  return { rows }
}
