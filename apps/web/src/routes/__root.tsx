import { useAuth } from '@clerk/react'
import {
  createRootRoute,
  Outlet,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { useEffect } from 'react'
import { HouseholdChangeGuard } from '@/apollo/HouseholdChangeGuard'
import { ClientTooOldGate } from '@/components/app-shell/ClientTooOldScreen'
import { HouseholdChangedNotice } from '@/components/app-shell/HouseholdChangedNotice'
import { Layout } from '@/components/app-shell/Layout'
import { OfflineBanner } from '@/components/app-shell/OfflineBanner'
import { PostLoginMigrationDialog } from '@/components/app-shell/PostLoginMigrationDialog'
import { NoHouseholdGate } from '@/components/household/NoHouseholdGate'
import { OwnershipOfferBanner } from '@/components/household/OwnershipOfferBanner'
import { Toaster } from '@/components/ui/sonner'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import { useDataMode } from '@/hooks/useDataMode'
import { useIsOffline } from '@/hooks/useIsOffline'
import { useItems } from '@/hooks/useItems'
import { useLanguage } from '@/hooks/useLanguage'
import { useNavigationTracker } from '@/hooks/useNavigationTracker'
import { isCopyPromptPausedPath } from '@/hooks/usePostLoginMigration'
import { useServiceWorkerUpdate } from '@/hooks/useServiceWorkerUpdate'
import { useTags } from '@/hooks/useTags'
import {
  useTemplateNutrientSyncNeeded,
  useTemplateNutrientSyncRun,
} from '@/hooks/useTemplateNutrientSync'
import { useVendors } from '@/hooks/useVendors'
import { isAuthPage } from '@/lib/authPages'
import { shouldRedirectToOnboarding } from './shouldRedirectToOnboarding'

// E2E test mode: VITE_E2E_TEST_USER_ID bypasses Clerk, so CloudAuthGuard
// must not mount (it calls useAuth() which requires ClerkProvider context).
//
// This flag no longer gates PostLoginMigrationDialog — see the JSX below.
const isE2ETestMode = !!import.meta.env.VITE_E2E_TEST_USER_ID

export function CloudAuthGuard() {
  const { isSignedIn, isLoaded } = useAuth()
  const navigate = useNavigate()
  const offline = useIsOffline()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const searchStr = useRouterState({ select: (s) => s.location.searchStr })

  useEffect(() => {
    // Do not redirect while offline. Clerk cannot confirm the session
    // without a network, and a sign-in page cannot be finished offline.
    // The user's cached data is on the device and should stay reachable.
    if (offline) return
    if (isLoaded && !isSignedIn) {
      // Already on the sign-in or the sign-up page. Navigating again would
      // replace the return path with the page's own URL, and on `/sign-up`
      // it would also take the person away from the form they asked for.
      if (isAuthPage(pathname)) return
      // Come back to this page after sign-in (households H5b, decision
      // T24). A person who opens an invite link must land on it again, also
      // after signing UP. `/sign-in` checks the value with
      // `safeRedirectPath`, because anyone can write it into a URL.
      const redirect = pathname + searchStr
      navigate({
        to: '/sign-in',
        search: redirect === '/' ? {} : { redirect },
      })
    }
  }, [isLoaded, isSignedIn, navigate, offline, pathname, searchStr])

  return null
}

/**
 * The empty-data redirect to `/onboarding`. It must render INSIDE
 * `ActiveLocationProvider`: `useItems()` reads the active location, and
 * outside the provider it gets the `'local'` sentinel. In cloud mode that id
 * names no location, so `PantryData` stayed skipped, the items never
 * "loaded", and a new cloud account was never sent to onboarding (found by
 * the cloud run of `e2e/tests/onboarding.spec.ts`, catalog templates plan PR
 * T2; until then the spec ran in local mode only).
 */
function OnboardingRedirect() {
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const offline = useIsOffline()
  const { mode } = useDataMode()
  const itemsResult = useItems()
  const tagsResult = useTags()
  const vendorsResult = useVendors()
  // Only redirect after all three queries have loaded at least once
  // (data === undefined means the query hasn't resolved yet)
  const allLoaded =
    itemsResult.data !== undefined &&
    tagsResult.data !== undefined &&
    vendorsResult.data !== undefined
  const isEmpty =
    (itemsResult.data?.length ?? 0) === 0 &&
    (tagsResult.data?.length ?? 0) === 0 &&
    (vendorsResult.data?.length ?? 0) === 0

  useEffect(() => {
    // Skip redirect if the user explicitly chose "Start from scratch",
    // or if E2E tests set the skip flag via addInitScript.
    const dismissed =
      localStorage.getItem('onboarding-dismissed') === 'true' ||
      localStorage.getItem('e2e-skip-onboarding') === 'true'
    if (
      shouldRedirectToOnboarding({
        allLoaded,
        isEmpty,
        mode,
        offline,
        pathname,
        dismissed,
      })
    ) {
      navigate({ to: '/onboarding' })
    }
  }, [allLoaded, isEmpty, pathname, navigate, offline, mode])

  return null
}

/**
 * Items follow the template's nutrients (`hooks/useTemplateNutrientSync.ts`).
 * The reads and the template load start only when the stored version is
 * old.
 */
function TemplateNutrientSync() {
  const storageKey = useTemplateNutrientSyncNeeded()
  return storageKey ? <TemplateNutrientSyncRun storageKey={storageKey} /> : null
}

function TemplateNutrientSyncRun({ storageKey }: { storageKey: string }) {
  useTemplateNutrientSyncRun(storageKey)
  return null
}

/** `/settings` and every page below it */
function isSettingsPath(pathname: string): boolean {
  return pathname === '/settings' || pathname.startsWith('/settings/')
}

function RootComponent() {
  // Global navigation tracking for all pages
  useNavigationTracker()
  // Sync language preference on app load
  useLanguage()
  // Ask the user to reload when a new version is ready, and look for one
  // every hour and when the page comes back. Never reloads by itself.
  useServiceWorkerUpdate()

  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { mode } = useDataMode()

  return (
    // When the server refuses this web as too old (`CLIENT_TOO_OLD`), the
    // whole page becomes the "new version" screen (client version check,
    // docs/global/pwa/2026-12-10-client-version-check-design.md, D8).
    <ClientTooOldGate>
      <ActiveLocationProvider>
        {/*
          Not mounted on a Settings page: its `useItems()` would keep a
          `PantryData` query active there, and a "Clear & import" restore's
          read-again would then refetch it for a location the clear just
          deleted, which refused the whole import (measured in the T2 cloud
          run of `settings/import-households.spec.ts`). The redirect never
          fires on a Settings page anyway (`shouldRedirectToOnboarding`).
        */}
        {!isSettingsPath(pathname) && <OnboardingRedirect />}
        {/* Not on a Settings page either, for the same reason */}
        {!isSettingsPath(pathname) && <TemplateNutrientSync />}
        {/*
        CloudAuthGuard stays gated off in E2E test mode: it calls useAuth(),
        which needs ClerkProvider context the E2E cloud tree does not render,
        and it would send the run to /sign-in.
      */}
        {mode === 'cloud' && !isE2ETestMode && <CloudAuthGuard />}
        {/*
        PostLoginMigrationDialog mounts in E2E test mode as well. It is the only
        mount site of usePostLoginMigration, so without this the whole
        sign-in-then-copy path — including the destructive `clear` strategy —
        could not be driven by a test at all (issue #334). This is a change to
        shipped code made so a test can reach that path.

        The dialog carries the Clerk/E2E split itself, and the comment on it
        records why mounting a destructive path in every cloud spec is
        contained.
      */}
        {mode === 'cloud' && (
          <PostLoginMigrationDialog paused={isCopyPromptPausedPath(pathname)} />
        )}
        {/*
        HouseholdChangeGuard mounts in E2E test mode too, beside the dialog
        above: it calls no Clerk hook. When the server answers a different
        household (a join, a leave, a removal), it clears the cache and
        reloads (households H5b, decision T23).
      */}
        {mode === 'cloud' && <HouseholdChangeGuard />}
        <Layout>
          {mode === 'cloud' && <OfflineBanner />}
          {/*
          The one-time message after this tab was moved to another household
          because the server refused it with HOUSEHOLD_CHANGED (households H7
          task L.3, owner decision O51-A). It shows nothing on every other
          load.
        */}
          {mode === 'cloud' && <HouseholdChangedNotice />}
          {/*
          Asks the person to become the owner of a household: an owner's
          transfer offer, or a hand-over after the owner's account was
          deleted (households H6b, task K.6). Outside `NoHouseholdGate`, like
          the offline banner: an offer may be for the person's OTHER
          household. It shows nothing when there is no open offer.
        */}
          {mode === 'cloud' && <OwnershipOfferBanner />}
          {/*
          In cloud mode, a person in NO household (after a leave or a
          removal) sees the no-household screen instead of the page
          (households H5b, task G.8). Not on `/join/…`, `/sign-in` or
          `/sign-up`. The
          gate does nothing in local mode.
        */}
          <NoHouseholdGate>
            <Outlet />
          </NoHouseholdGate>
        </Layout>
        <Toaster />
        {/* <TanStackRouterDevtools /> */}
      </ActiveLocationProvider>
    </ClientTooOldGate>
  )
}

export const Route = createRootRoute({
  component: RootComponent,
})
