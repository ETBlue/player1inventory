import { CLIENT_API_LEVEL } from '@p1i/types'
import { useSyncExternalStore } from 'react'

// ── The web's answer to `CLIENT_TOO_OLD` (client version check, design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D8 and D9) ──
//
// The server refuses a request or a socket whose `CLIENT_API_LEVEL` is below
// its minimum. The error link and the socket's `closed` event in `client.ts`
// call `reportClientTooOld()`. Then:
//
// 1. `useClientTooOld()` turns `true`, and `__root.tsx` shows
//    `ClientTooOldScreen` instead of the app.
// 2. The FIRST refusal of this level in this tab reloads the page by itself
//    (`reloadToNewVersion`), after it writes the level to `sessionStorage`.
// 3. If the page that loads has the SAME level (the new web is not deployed
//    yet, or the reload served the old one), the next refusal does NOT reload
//    again: the screen waits for the person to press Reload. No loop.
//
// `sessionStorage` belongs to one tab and survives its reload. The value is
// the level, so a NEWER bundle that is refused later (a later minimum) reloads
// once again by itself.

/** The `sessionStorage` key: the level of the page that last reloaded by itself. */
export const CLIENT_TOO_OLD_RELOAD_KEY = 'client-too-old-reload'

/** How long `reloadToNewVersion` waits for a new service worker. */
const SW_WAIT_MS = 10_000

let tooOld = false
const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot() {
  return tooOld
}

/** `true` once the server has refused this page as too old. */
export function useClientTooOld(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
}

function readMarker(): string | null {
  try {
    return sessionStorage.getItem(CLIENT_TOO_OLD_RELOAD_KEY)
  } catch {
    return null
  }
}

function writeMarker(): boolean {
  try {
    sessionStorage.setItem(CLIENT_TOO_OLD_RELOAD_KEY, String(CLIENT_API_LEVEL))
    return true
  } catch {
    // Storage blocked: we could not remember the reload, so a second one
    // could follow. Do not reload by itself; the button still works.
    return false
  }
}

/**
 * Called for every `CLIENT_TOO_OLD` refusal. Only the first call of a page
 * does anything. It reloads by itself only when this tab has not already
 * reloaded for this level.
 */
export function reportClientTooOld(): void {
  if (tooOld) return
  tooOld = true
  for (const listener of listeners) listener()
  if (readMarker() === String(CLIENT_API_LEVEL)) return
  if (!writeMarker()) return
  void reloadToNewVersion()
}

/** What `reloadToNewVersion` uses. A test passes its own. */
export interface ReloadDeps {
  serviceWorker?: Pick<ServiceWorkerContainer, 'getRegistration'> | undefined
  reload: () => void
  waitMs?: number
}

function defaultDeps(): ReloadDeps {
  return {
    serviceWorker:
      typeof navigator !== 'undefined' && 'serviceWorker' in navigator
        ? navigator.serviceWorker
        : undefined,
    reload: () => window.location.reload(),
  }
}

/**
 * Wait until `worker` is active, telling it to take over once it has
 * installed. Ends after `waitMs` in any case.
 *
 * `{ type: 'SKIP_WAITING' }` is the message the Workbox `generateSW` worker
 * listens for (`registerType: 'prompt'` builds it without `skipWaiting`).
 */
function activate(worker: ServiceWorker, waitMs: number): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer)
      worker.removeEventListener('statechange', onChange)
      resolve()
    }
    const onChange = () => {
      if (worker.state === 'installed')
        worker.postMessage({ type: 'SKIP_WAITING' })
      if (worker.state === 'activated' || worker.state === 'redundant') done()
    }
    const timer = setTimeout(done, waitMs)
    worker.addEventListener('statechange', onChange)
    onChange()
  })
}

/**
 * Load the newest web, then reload the page.
 *
 * A plain `location.reload()` is not enough in the installed app: the active
 * service worker answers the reload with the OLD precached page. So it first
 * asks the registration for an update, lets a new worker take over, and only
 * then reloads. With no service worker (dev, or a browser without one) it
 * only reloads.
 *
 * Not `updateSW(true)` from `registerSW`: in `prompt` mode it only messages a
 * worker that is ALREADY waiting, and does nothing when the new worker has
 * not been found yet.
 */
export async function reloadToNewVersion(
  deps: ReloadDeps = defaultDeps(),
): Promise<void> {
  const waitMs = deps.waitMs ?? SW_WAIT_MS
  try {
    const registration = await deps.serviceWorker?.getRegistration()
    if (registration) {
      try {
        await registration.update()
      } catch {
        // Offline or the server failed: reload anyway, the page may be newer.
      }
      const next = registration.waiting ?? registration.installing
      if (next) await activate(next, waitMs)
    }
  } catch (err) {
    console.error('Could not check for a new version', err)
  }
  deps.reload()
}

/**
 * Tests only: forget this page's state, as a new page load would. It does not
 * call the listeners: a test resets before it renders, and a call here while
 * a hook is still mounted would update React outside `act`.
 */
export function resetClientTooOldForTests(): void {
  tooOld = false
}
