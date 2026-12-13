import { useQueryClient } from '@tanstack/react-query'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { toast } from 'sonner'
import { bootstrapCarts, getLocations } from '@/db/operations'
import {
  type LocationRole,
  useBootstrapCartsMutation,
  useMarkLocationVisitedMutation,
} from '@/generated/graphql'
import { useLocations } from '@/hooks/useLocations'
import i18n from '@/i18n'
import type { DataMode } from '@/lib/dataMode'
import { locationRoleAtLeast } from '@/lib/locationRole'
import { registerSeenLocations } from '@/lib/seenLocations'
import { DEFAULT_LOCATION_ID, type Location } from '@/types'
import { useDataMode } from './useDataMode'

// The LEGACY localStorage key for the globally active location id, written back
// when both data modes shared one slot. It is read once and migrated into the
// local slot (below), so an existing user is not reset by the upgrade. It can
// only ever have named a *local* location — cloud mode had no locations of its
// own while it was in use — which is why it migrates to 'local' and nowhere else.
export const ACTIVE_LOCATION_STORAGE_KEY = 'active-location-id'

// The active id is stored PER DATA MODE — 'active-location-id:local' /
// 'active-location-id:cloud'. The two modes have disjoint id spaces (local seeds
// the `DEFAULT_LOCATION_ID` sentinel; cloud ids are server-generated cuids), so
// one shared slot hands each mode an id belonging to the other: sign into cloud
// and the stored local id names no cloud location at all.
export function activeLocationStorageKey(mode: DataMode): string {
  return `${ACTIVE_LOCATION_STORAGE_KEY}:${mode}`
}

// Pure read — the legacy key is consulted as a fallback here and moved by
// `migrateLegacyStoredLocationId` below, so this can run during render.
//
// Exported for the CROSS-MODE data paths (import / export / migration), which
// need one mode's id while the app is running in the other. They must not use
// `useActiveLocation().activeLocationId`: since the slot became per-mode that
// is the CURRENT mode's id, and the two id spaces are disjoint.
export function readStoredLocationId(mode: DataMode): string {
  try {
    const stored = localStorage.getItem(activeLocationStorageKey(mode))
    if (stored !== null) return stored
    if (mode === 'local') {
      const legacy = localStorage.getItem(ACTIVE_LOCATION_STORAGE_KEY)
      if (legacy !== null) return legacy
    }
    return DEFAULT_LOCATION_ID
  } catch {
    return DEFAULT_LOCATION_ID
  }
}

// Move the legacy bare key into the local slot, once, on first mount. The
// read-through above already keeps an existing user on their location without
// this; the move is what makes it a one-time upgrade rather than a fallback
// consulted forever, and it stops a stale bare key from outliving the choice
// the user later makes in local mode.
function migrateLegacyStoredLocationId(): void {
  try {
    const legacy = localStorage.getItem(ACTIVE_LOCATION_STORAGE_KEY)
    if (legacy === null) return
    const localKey = activeLocationStorageKey('local')
    if (localStorage.getItem(localKey) === null) {
      localStorage.setItem(localKey, legacy)
    }
    localStorage.removeItem(ACTIVE_LOCATION_STORAGE_KEY)
  } catch {
    // ignore read/write failures (e.g. private mode)
  }
}

// The local mode's own active location, validated against the LOCAL `locations`
// table — usable from either mode.
//
// A cloud → local copy synthesises `ItemStock` rows and has to place them in
// one location, and that location has to exist in the table those rows are
// written to. `useActiveLocation().activeLocationId` cannot supply it while the
// app is in cloud mode: that id is a server-generated cuid naming a cloud
// `Location`, so stock written under it belongs to no local location and the
// user lands on an empty pantry after the switch.
//
// The fallback rule matches the provider's own validation effect: the local
// `isDefault` row, then any row, then the seed sentinel for a table that has
// not been populated yet.
export async function resolveLocalActiveLocationId(): Promise<string> {
  const stored = readStoredLocationId('local')
  const locations = await getLocations()
  if (locations.some((loc) => loc.id === stored)) return stored
  return (
    locations.find((loc) => loc.isDefault === true)?.id ??
    locations[0]?.id ??
    DEFAULT_LOCATION_ID
  )
}

/**
 * Asked before the person's own location switch (gap G4 follow-up, owner
 * request 2026-12-13). Return `true` to take the switch over: the blocker
 * then calls `proceed` later (Discard) or never (Cancel). Return `false` to
 * let it go. The notes panel uses it so a switch never drops an unsaved
 * note draft without asking (`NoteDraftGuard`).
 */
export type LocationSwitchBlocker = (proceed: () => void) => boolean

interface ActiveLocationContextValue {
  activeLocationId: string
  /**
   * The person's own switch (the switcher, an import's "switch to the new
   * location"). It asks every registered `LocationSwitchBlocker` first.
   * The app's own moves (a lost or deleted location, a data mode change)
   * never ask: the old location is gone, so nothing could be saved there.
   */
  setActiveLocationId: (id: string) => void
  activeLocation: Location | undefined
  /** Adds a blocker; the returned function removes it. */
  registerLocationSwitchBlocker: (blocker: LocationSwitchBlocker) => () => void
}

const ActiveLocationContext = createContext<ActiveLocationContextValue | null>(
  null,
)

export function ActiveLocationProvider({ children }: { children: ReactNode }) {
  const { data: locations, isFromServer } = useLocations()
  const { mode } = useDataMode()
  const queryClient = useQueryClient()
  // Always called (Rules of Hooks). Safe in local mode: main.tsx wraps every
  // render with a no-op ApolloProvider, and the cloud effect below never fires.
  const [cloudBootstrapCarts] = useBootstrapCartsMutation()
  const [cloudMarkVisited] = useMarkLocationVisitedMutation()
  const [activeLocationId, setActiveLocationIdState] = useState<string>(() =>
    readStoredLocationId(mode),
  )

  // Re-read the stored id whenever the DATA MODE changes, not only on mount:
  // each mode has its own slot and the id held for one is meaningless in the
  // other. This is React's documented "adjust state when an input changes"
  // pattern — done during render rather than in an effect so children never
  // get a pass with the other mode's id.
  const [lastMode, setLastMode] = useState<DataMode>(mode)
  if (lastMode !== mode) {
    setLastMode(mode)
    setActiveLocationIdState(readStoredLocationId(mode))
  }

  useEffect(() => {
    migrateLegacyStoredLocationId()
  }, [])

  // The switch itself, with no question. The fallback effect below uses it
  // directly; everything else goes through `setActiveLocationId`.
  const applyActiveLocationId = useCallback(
    (id: string) => {
      setActiveLocationIdState(id)
      try {
        localStorage.setItem(activeLocationStorageKey(mode), id)
      } catch {
        // ignore write failures (e.g. private mode)
      }
    },
    [mode],
  )

  // The blockers of the person's own switch (see `LocationSwitchBlocker`).
  // A ref, not state: adding one must not render the whole app again.
  const switchBlockersRef = useRef<Set<LocationSwitchBlocker>>(new Set())
  const registerLocationSwitchBlocker = useCallback(
    (blocker: LocationSwitchBlocker) => {
      switchBlockersRef.current.add(blocker)
      return () => {
        switchBlockersRef.current.delete(blocker)
      }
    },
    [],
  )
  const setActiveLocationId = useCallback(
    (id: string) => {
      if (id !== activeLocationId) {
        const proceed = () => applyActiveLocationId(id)
        // The first blocker that takes the switch over asks; the others
        // are not asked, so the person sees one dialog
        for (const blocker of switchBlockersRef.current) {
          if (blocker(proceed)) return
        }
      }
      applyActiveLocationId(id)
    },
    [activeLocationId, applyActiveLocationId],
  )

  // ── THE LOST-ACCESS NOTICE (households H5c task H.7, owner decision O27-A,
  // decision T45) ──
  //
  // When the active location leaves the list, the person lost it: someone
  // removed their role, they left it, or it was deleted. The effect below
  // moves the tab. It also shows one toast, `common.lostLocationAccess`, with
  // the location's name as stored.
  //
  // The toast shows only for a location THIS tab has seen in a list the server
  // sent during this page visit. `seenLocationsRef` (id → name) holds those.
  // So:
  // - a stored id from an earlier visit is not in it: no toast on a cold load;
  // - a list the server has not confirmed in this mount is not recorded
  //   (`isFromServer`): the restored cache, also when the first read failed
  //   offline, can still name a location lost since the last visit;
  // - the `'local'` sentinel is never in a cloud list;
  // - a household switch reloads the page (`HouseholdChangeGuard`), so the
  //   map starts empty. It is a ref, not module state, on purpose.
  // Cloud only: local mode has no roles to lose.
  //
  // No toast for the person's OWN act (review of H.7): deleting a location
  // and a `clear` import call `expectLocationLoss` (`lib/seenLocations.ts`)
  // first, which puts the ids in `expectedLossRef`. Sign-out (`clearCache`)
  // calls `forgetSeenLocations`, so the next person never reads this
  // person's location name. A caller whose write fails takes its mark back.
  // A mark that stays costs nothing: its location is gone for good (deleted,
  // or replaced by a clear import), so its id never comes back.
  //
  // One loss shows one toast. The toast is in the same effect run that moves
  // the tab off the lost id, so the next run no longer finds the loss. A
  // second read of the same list, or React StrictMode running the effect
  // again, finds the tab already moved. The id is also taken out of the map
  // at the toast. No test can easily show why: `useLocations()` gives a new
  // array on every render, so this effect runs on every render, and a render
  // of higher priority could commit before the fallback update lands.
  const seenLocationsRef = useRef<Map<string, string>>(new Map())
  const expectedLossRef = useRef<Set<string>>(new Set())

  useEffect(
    () =>
      registerSeenLocations({
        expectLoss: (ids) => {
          const marked = ids ? [...ids] : [...seenLocationsRef.current.keys()]
          for (const id of marked) expectedLossRef.current.add(id)
          return () => {
            for (const id of marked) expectedLossRef.current.delete(id)
          }
        },
        forget: () => {
          // Every location seen so far is marked as expected, then the map is
          // emptied. Marking, not only emptying: until the cache reset
          // reaches this component, a render can record the old list again.
          for (const id of seenLocationsRef.current.keys()) {
            expectedLossRef.current.add(id)
          }
          seenLocationsRef.current.clear()
        },
      }),
    [],
  )

  // Once the location list has loaded, an active id matching none of its
  // entries is stale — a deleted location, or an id belonging to the other data
  // mode — and falls back to the first location in cloud, the default in
  // local.
  //
  // NO id is special-cased as always-valid. This effect used to return early
  // when the active id equalled `DEFAULT_LOCATION_ID`, which made the local
  // sentinel 'local' permanently "valid" in cloud mode, where it names nothing:
  // it was never corrected and every location-scoped query came back empty —
  // a silently empty pantry rather than a cosmetic fallback.
  //
  // The fallback target, by mode:
  //   - local: the `isDefault` row ("My Home"), then any row;
  //   - cloud: the FIRST location. A household has no default location
  //     (task 3.12) and cloud rows carry no `isDefault`. The server returns
  //     the list by `order`, so "first" is the top row of the locations page.
  // Never the `'local'` literal: in cloud it names nothing.
  //
  // A CLOUD list that has loaded but is EMPTY clears the active id: the
  // stored id is removed and the state goes back to the `'local'` sentinel,
  // which names no cloud location. Since households H5 task F.7 an empty
  // household is real (its last location was deleted, or a member was added
  // with no location role), so the old id names a location that is gone or
  // was never visible. `NoLocationsGate` shows the empty screen; when a
  // location is created, the fallback below picks it.
  //
  // Until F.7 an empty list left the id untouched, with the reason "an empty
  // list is usually transient". That is not true here: a refetch in flight
  // and a failed read both keep `locations` as it was (or `undefined`), they
  // do not give `[]`. `[]` is the server saying "no location".
  //
  // LOCAL mode keeps the old rule: local seeds a default location on
  // populate and refuses to delete it, so an empty local list is not a real
  // state, and nothing changes there.
  useEffect(() => {
    if (!locations) return
    if (mode === 'cloud') {
      const seen = seenLocationsRef.current
      const expected = expectedLossRef.current
      const stillThere = locations.some((loc) => loc.id === activeLocationId)
      const lostName = stillThere ? undefined : seen.get(activeLocationId)
      if (lostName !== undefined) {
        seen.delete(activeLocationId)
        if (!expected.has(activeLocationId)) {
          toast.info(
            i18n.t('common.lostLocationAccess', { location: lostName }),
          )
        }
      }
      if (isFromServer) {
        for (const loc of locations) seen.set(loc.id, loc.name)
      }
    }
    if (locations.length === 0) {
      if (mode !== 'cloud') return
      try {
        localStorage.removeItem(activeLocationStorageKey(mode))
      } catch {
        // ignore write failures (e.g. private mode)
      }
      if (activeLocationId !== DEFAULT_LOCATION_ID) {
        setActiveLocationIdState(DEFAULT_LOCATION_ID)
      }
      return
    }
    if (locations.some((loc) => loc.id === activeLocationId)) return
    const fallbackId =
      mode === 'cloud'
        ? locations[0]?.id
        : (locations.find((loc) => loc.isDefault === true)?.id ??
          locations[0]?.id)
    // Never asks a blocker: the old location is gone (or names nothing)
    if (fallbackId) applyActiveLocationId(fallbackId)
  }, [mode, locations, isFromServer, activeLocationId, applyActiveLocationId])

  // `getCart` is a pure read (see db/operations.ts) — it no longer creates a
  // missing cart on demand. Bootstrap the no-vendor + per-vendor carts for
  // whichever location is active, then invalidate any cart query that may
  // have already resolved before the bootstrap finished. Local mode only:
  // cloud mode's carts live behind Apollo/GraphQL, not local Dexie.
  //
  // `cancelled` guards the in-flight promise's success path settling after
  // this effect's cleanup: it skips the (now-pointless) invalidation instead
  // of surfacing an unhandled promise rejection from a stale closure. The
  // `.catch` is intentionally NOT gated on `cancelled` — a real bootstrap
  // failure (e.g. a genuine Dexie error) is worth logging even when it
  // resolves after the effect was superseded by a location switch; that is
  // exactly the case where losing the log would hide the most.
  useEffect(() => {
    if (mode !== 'local') return
    let cancelled = false
    bootstrapCarts(activeLocationId)
      .then(() => {
        if (!cancelled) queryClient.invalidateQueries({ queryKey: ['cart'] })
      })
      .catch((err) => {
        console.error('bootstrapCarts failed', err)
      })
    return () => {
      cancelled = true
    }
  }, [mode, activeLocationId, queryClient])

  // The CLOUD half of the same rule (PR 3b Task 4). `createVendor` pre-creates
  // a vendor's cart at ONE location — the one the caller was looking at — so
  // every other location lacks that vendor's cart until something fills it in.
  // The `bootstrapCarts` mutation is that something, and this is the moment
  // local mode picks to call its own version: when the active location changes.
  //
  // Gated on the active id being in the LOADED location list. On a fresh cloud
  // session `activeLocationId` is still the `'local'` sentinel, which names no
  // cloud `Location`, and `bootstrapCarts` asks for the `participant` location role on it —
  // so an ungated call is refused with FORBIDDEN and the carts are never
  // created. The validation effect above then corrects the id, this effect
  // re-runs with a real one, and the bootstrap lands. The list itself is the
  // gate here rather than `useCloudLocationKnown`, because this component
  // already holds the list.
  //
  // `AllCarts` is refetched by name so the shopping index picks up the carts
  // that were just created; it is a read of existing rows only. `VendorCart`
  // is NOT refetched — that query creates its own cart when it is missing, so
  // the cart page is already correct without this mutation.
  //
  // ── WHY THE REF, AND WHY A BOOLEAN IN THE DEPS ──
  //
  // This effect MUST NOT re-run on every render. `useLocations()` maps its
  // cloud result through `deserializeLocation`, so `locations` is a NEW ARRAY
  // on every render even when the data has not changed. Putting it in the
  // dependency list makes: effect -> mutation -> `AllCarts` refetch -> render
  // -> new `locations` identity -> effect ... an endless loop of writes. Cloud
  // E2E caught it as `/shopping` never reaching `networkidle`.
  //
  // So the list holds a BOOLEAN derived from the list, and `bootstrappedRef`
  // records what has already been done. `bootstrapCarts` is idempotent, so a
  // repeat is harmless on the server; the loop is what is not.
  //
  // No `cancelled` flag, unlike the local effect above: there is no follow-up
  // step here to skip. Apollo owns the refetch.
  const activeLocationIsKnown = !!locations?.some(
    (loc) => loc.id === activeLocationId,
  )
  // `bootstrapCarts` creates rows, so the server asks `participant` for it. A
  // location `viewer` would be refused with FORBIDDEN on every switch, so the
  // call is made only where the caller may write (households H5 task F.6,
  // decision T7). A viewer still READS the carts: `vendorCart` answers a
  // viewer with an unsaved empty cart, and `allCarts` lists what exists.
  // Read from the same list as `activeLocationIsKnown`, which carries
  // `myRole`; a boolean again, for the same reason (see below).
  const activeLocationIsWritable = locationRoleAtLeast(
    (
      locations?.find((loc) => loc.id === activeLocationId) as
        | { myRole?: LocationRole | null }
        | undefined
    )?.myRole,
    'participant',
  )
  const bootstrappedRef = useRef<string | null>(null)
  useEffect(() => {
    if (mode !== 'cloud') return
    // A fresh cloud session still holds the `'local'` sentinel, which names no
    // cloud `Location`; `bootstrapCarts` asks for the `participant` location role on it, so
    // an ungated call is refused with FORBIDDEN and the carts are never made.
    // The validation effect above corrects the id, and this effect then runs
    // again with a real one.
    if (!activeLocationIsKnown) return
    const key = `${mode}:${activeLocationId}`
    // Not for a viewer. The ref still MOVES, to a viewer marker that is not
    // `key`, with no call. So:
    // - a switch back to the location before (participant, then viewer,
    //   then the first again) bootstraps again, like any other switch. Until
    //   the review of H5 task F.6 the ref stayed at the first location and
    //   the second bootstrap never came;
    // - if the role here rises to participant later, `key` is not the marker,
    //   so the effect bootstraps then.
    if (!activeLocationIsWritable) {
      bootstrappedRef.current = `viewer:${key}`
      return
    }
    if (bootstrappedRef.current === key) return
    bootstrappedRef.current = key
    cloudBootstrapCarts({
      variables: { locationId: activeLocationId },
      refetchQueries: ['AllCarts'],
    }).catch((err) => {
      console.error('cloud bootstrapCarts failed', err)
    })
  }, [
    mode,
    activeLocationId,
    activeLocationIsKnown,
    activeLocationIsWritable,
    cloudBootstrapCarts,
  ])

  // ── THE VISIT (households H7b, decision T80, owner decision O55-A) ──
  //
  // A location counts as visited when it BECOMES the active location: picked
  // in the switcher, opened from a link, or picked by the app because the
  // old one is gone. The first active location after a page load counts
  // too. O55-A names "picked by the app", and opening the app on a location
  // is a visit in the plain sense. The server writes at most once a minute
  // per person and location (it answers `false` and writes nothing when the
  // last visit is under 60 seconds old), so a reload or a burst of switches
  // costs no extra rows.
  //
  // Cloud only: local mode has no visits (owner decision O54-B). Gated on
  // the id being in the loaded list, like the cart bootstrap above: the
  // `'local'` sentinel of a fresh session names no cloud location and would
  // be refused with FORBIDDEN. A location in the list has a role, and the
  // server asks only `viewer`, so a viewer's visit counts too.
  //
  // `visitedRef` holds the last id sent. The effect's deps are already
  // stable (a boolean, not the `locations` array, which is new on every
  // render; see the cart bootstrap), so the ref only covers the list going
  // unknown and known again with the same active id, for example during the
  // `resetStore()` at the end of an import. Without it that would send one
  // more visit, which the server's 60-second rule then mostly skips. No test
  // pins the ref: removing it leaves every test green. When the server wrote
  // the visit, the cached
  // `Location.lastVisitedAt` is set to now, so a list sorted by "Last
  // visited" moves at once. A failed call changes nothing and is not
  // retried; the next change of location sends again.
  const visitedRef = useRef<string | null>(null)
  useEffect(() => {
    if (mode !== 'cloud') return
    if (!activeLocationIsKnown) return
    if (visitedRef.current === activeLocationId) return
    visitedRef.current = activeLocationId
    const locationId = activeLocationId
    cloudMarkVisited({
      variables: { locationId },
      update: (cache, { data }) => {
        if (!data?.markLocationVisited) return
        const id = cache.identify({ __typename: 'Location', id: locationId })
        if (!id) return
        cache.modify({
          id,
          fields: { lastVisitedAt: () => new Date().toISOString() },
        })
      },
    }).catch(() => {
      // A lost visit only moves a sort; nothing to tell the person.
    })
  }, [mode, activeLocationId, activeLocationIsKnown, cloudMarkVisited])

  const activeLocation = useMemo(
    () => locations?.find((loc) => loc.id === activeLocationId),
    [locations, activeLocationId],
  )

  const value = useMemo<ActiveLocationContextValue>(
    () => ({
      activeLocationId,
      setActiveLocationId,
      activeLocation,
      registerLocationSwitchBlocker,
    }),
    [
      activeLocationId,
      setActiveLocationId,
      activeLocation,
      registerLocationSwitchBlocker,
    ],
  )

  return (
    <ActiveLocationContext.Provider value={value}>
      {children}
    </ActiveLocationContext.Provider>
  )
}

// Fallback used when no ActiveLocationProvider is mounted. In the real app the
// provider is always mounted in __root.tsx; this fallback exists so that
// isolated unit/story renders (and any hook now reading the active location to
// scope its data) default to a location without requiring every test to wrap in
// a provider. Switching is a no-op here.
//
// It KEEPS `DEFAULT_LOCATION_ID` deliberately — this was not missed when the
// provider stopped special-casing the sentinel. There is no location list to
// consult here (that is the provider's job), so the local seed's id is the only
// id available; a provider-less render has no cloud data to scope anyway.
const FALLBACK_ACTIVE_LOCATION: ActiveLocationContextValue = {
  activeLocationId: DEFAULT_LOCATION_ID,
  setActiveLocationId: () => {},
  activeLocation: undefined,
  registerLocationSwitchBlocker: () => () => {},
}

export function useActiveLocation(): ActiveLocationContextValue {
  const ctx = useContext(ActiveLocationContext)
  return ctx ?? FALLBACK_ACTIVE_LOCATION
}

/**
 * Asks `blocker` before every switch of the active location by the person,
 * while it is not `null`. Pass a stable function (`useCallback`): a new one
 * registers again. Without a provider it does nothing.
 */
export function useLocationSwitchBlocker(
  blocker: LocationSwitchBlocker | null,
): void {
  const { registerLocationSwitchBlocker } = useActiveLocation()
  useEffect(() => {
    if (!blocker) return
    return registerLocationSwitchBlocker(blocker)
  }, [blocker, registerLocationSwitchBlocker])
}
