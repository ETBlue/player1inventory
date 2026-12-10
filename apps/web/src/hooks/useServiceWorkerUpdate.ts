import { registerSW } from 'virtual:pwa-register'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

/** How often an open page asks the server for a new service worker. */
export const UPDATE_CHECK_INTERVAL_MS = 60 * 60 * 1000

/**
 * The shortest gap between two checks when the page comes back. Switching
 * between apps many times a minute then sends one request, not many.
 */
export const VISIBLE_CHECK_MIN_GAP_MS = 60 * 1000

/**
 * Registers the service worker and asks the user to reload when a new
 * version is ready.
 *
 * It looks for a new version (`registration.update()`) every hour, and when
 * the page becomes visible again (client version check, design
 * docs/global/pwa/2026-12-10-client-version-check-design.md, D10). The
 * browser on its own checks only on a navigation, and an installed app that
 * stays open for days may never navigate. It does not check while offline or
 * while a new worker is still installing.
 *
 * **The app never reloads on its own**, so a user who is typing is never
 * interrupted. The app has no app-wide signal for unsaved edits (design D10),
 * so there is no "safe moment" to reload. Only the toast's Reload button
 * reloads. (A page the server refuses as too old is different: see
 * `apollo/clientTooOld.ts`.)
 */
export function useServiceWorkerUpdate(): void {
  const { t } = useTranslation()

  useEffect(() => {
    let stopChecks: (() => void) | undefined
    let unmounted = false

    const updateSW = registerSW({
      onNeedRefresh() {
        toast(t('pwa.updateAvailable'), {
          duration: Number.POSITIVE_INFINITY,
          action: {
            label: t('pwa.reload'),
            onClick: () => {
              void updateSW(true)
            },
          },
        })
      },
      onRegisteredSW(_swUrl, registration) {
        if (!registration || unmounted) return
        stopChecks = startUpdateChecks(registration)
      },
    })

    return () => {
      unmounted = true
      stopChecks?.()
    }
  }, [t])
}

/**
 * Calls `registration.update()` every hour and when the page becomes
 * visible. Returns a function that stops both.
 */
export function startUpdateChecks(registration: {
  readonly installing: ServiceWorker | null
  update: () => Promise<unknown>
}): () => void {
  let lastCheck = Date.now()

  function check() {
    if (registration.installing) return
    if (!navigator.onLine) return
    lastCheck = Date.now()
    registration.update().catch(() => {
      // A failed check (a flaky network, a server error) is harmless: the
      // next one tries again.
    })
  }

  const timer = setInterval(check, UPDATE_CHECK_INTERVAL_MS)

  function onVisibilityChange() {
    if (document.visibilityState !== 'visible') return
    if (Date.now() - lastCheck < VISIBLE_CHECK_MIN_GAP_MS) return
    check()
  }
  document.addEventListener('visibilitychange', onVisibilityChange)

  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibilityChange)
  }
}
