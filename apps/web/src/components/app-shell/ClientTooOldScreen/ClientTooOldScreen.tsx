import { RefreshCw } from 'lucide-react'
import { type ReactNode, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { reloadToNewVersion, useClientTooOld } from '@/apollo/clientTooOld'
import { Button } from '@/components/ui/button'

/**
 * The full-page screen of a too-old web bundle (client version check, design
 * docs/global/pwa/2026-12-10-client-version-check-design.md, D8). The server
 * refused this page with `CLIENT_TOO_OLD`: every request it sends fails, so
 * the page shows only this screen and a Reload button.
 *
 * Reload calls `onReload`, by default `reloadToNewVersion()` (D9): it asks
 * the service worker for the new version, lets it take over, then reloads.
 * The button stays off while that runs, so a second press sends nothing.
 */
export function ClientTooOldScreen({
  onReload = reloadToNewVersion,
}: {
  onReload?: () => Promise<void>
}) {
  const { t } = useTranslation()
  const [reloading, setReloading] = useState(false)
  // The person was on another page a moment ago. Move focus to the heading,
  // so a screen reader reads where they are now.
  const headingRef = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  async function handleReload() {
    if (reloading) return
    setReloading(true)
    try {
      await onReload()
    } finally {
      // A real reload never comes back here. A failed one lets the person
      // press again.
      setReloading(false)
    }
  }

  // `fixed inset-0`, not a viewport height class: the screen replaces the
  // whole page, `Layout` included, so there is no `main` size container to
  // fill, and only `Layout` may use a viewport height (lib/pageHeightRule.test.ts).
  return (
    <main className="fixed inset-0 flex flex-col overflow-y-auto items-center justify-center gap-4 bg-background-base px-4 py-12 text-center text-foreground-default">
      <RefreshCw aria-hidden="true" className="size-8 text-foreground-muted" />
      <h1
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-semibold outline-none"
      >
        {t('clientTooOld.title')}
      </h1>
      <p className="max-w-sm text-foreground-muted">
        {t('clientTooOld.description')}
      </p>
      <Button onClick={handleReload} disabled={reloading}>
        <RefreshCw />
        {reloading ? t('clientTooOld.reloading') : t('clientTooOld.reload')}
      </Button>
    </main>
  )
}

/**
 * Shows `ClientTooOldScreen` INSTEAD of the app once the server has refused
 * this page as too old (`useClientTooOld`, `apollo/clientTooOld.ts`).
 * Mounted once, by `__root.tsx`, around the whole page, in every mode. Local
 * mode sends no GraphQL request, so it never shows there.
 */
export function ClientTooOldGate({ children }: { children: ReactNode }) {
  const tooOld = useClientTooOld()
  if (tooOld) return <ClientTooOldScreen />
  return children
}
