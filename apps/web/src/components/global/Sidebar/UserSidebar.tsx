import { ArrowLeft } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { AccountLabel, AccountPanel } from '@/components/settings/AccountPanel'
import { PreferencesPanel } from '@/components/settings/PreferencesPanel'
import { Button } from '@/components/ui/button'

/** Which user view is open: 👤 Account or ⚙ Preferences. */
export type UserView = 'account' | 'preferences'

/**
 * A user view of the desktop sidebar. `Sidebar` renders it, inside its own
 * `<nav>`, after the 👤 Account or ⚙ Preferences button is pressed. It has no
 * route: which view is open is `useState` in `Sidebar`, so a reload closes
 * it, and opening it does not change the URL.
 *
 * Top to bottom: one row with the Back icon and the heading (the same label
 * as the button that opened it), then the panel the mobile `/settings`
 * accordion also shows.
 */
export function UserSidebar({
  view,
  onBack,
}: {
  view: UserView
  onBack: () => void
}) {
  const { t } = useTranslation()
  const backRef = useRef<HTMLButtonElement>(null)

  // The button the user pressed is gone once this view replaces the main
  // one, so move focus to Back. Otherwise keyboard focus falls to <body>.
  useEffect(() => {
    backRef.current?.focus()
  }, [])

  return (
    <>
      {/* One row: the Back icon, then the heading, the same as the household
          view. Back shows only its icon; `aria-label` keeps its name "Back".
          A long name wraps inside its own column. */}
      <div className="flex items-center gap-1 px-2 pt-2 pb-3">
        <Button
          ref={backRef}
          variant="neutral-ghost"
          size="icon"
          className="shrink-0"
          aria-label={t('navigation.back')}
          onClick={onBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-0 flex-1 py-1 break-words">
          {view === 'account' ? <AccountLabel /> : t('settings.user.title')}
        </h2>
      </div>
      <div className="pb-2">
        {view === 'account' ? (
          <AccountPanel compact />
        ) : (
          <PreferencesPanel compact />
        )}
      </div>
    </>
  )
}
