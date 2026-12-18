import { Link } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { HouseholdSwitcher } from '@/components/household/HouseholdSwitcher'
import { BuiltInChangedCount } from '@/components/reference/BuiltInChangedCount'
import { HouseholdLabel } from '@/components/settings/HouseholdLabel'
import { LinkSuggestionsCount } from '@/components/settings/LinkSuggestionsCount'
import { MissingNamesCount } from '@/components/settings/MissingNamesCount'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { usePermissions } from '@/hooks/usePermissions'
import { visibleHouseholdSettingsPages } from '@/lib/householdSettingsPages'

// The household links come from ONE list, `HOUSEHOLD_SETTINGS_PAGES`
// (`lib/householdSettingsPages.ts`, since 2026-12-10), shared with the mobile
// /settings accordion and the title switcher of these pages, so the three
// cannot drift apart. Members is second and cloud only: local mode has no
// members (design, *Local mode*). Activity is last, cloud only, for
// `canReadActivity`. Item 9, **Switch to…** (H7 task L.4), is not a link:
// `HouseholdSwitcher` renders it in its own block pinned to the bottom of the
// panel, below this list, in cloud for every role, and nothing in local mode.
//
// `exact` decides when an item is marked active. General is active only on
// `/settings/household` itself; a section is active on its list path (detail
// pages are full-screen and have no sidebar).

/**
 * The household view of the desktop sidebar. `Sidebar` renders it, inside its
 * own `<nav>`, on `/settings/household` and the household list pages.
 *
 * Back follows the one Back rule (`useAppNavigation`, `lib/backTarget.ts`):
 * the page the user came from (also a lower one, when it opened this page),
 * else the first higher page in the history, else `/`. An item page is higher
 * than settings, so Back can return to it. The fallback is `/`, not
 * `/settings`: on desktop that page redirects to General, so Back from
 * General would go nowhere.
 */
export function HouseholdSidebar() {
  const { t } = useTranslation()
  const { mode } = useDataMode()
  const { canReadActivity } = usePermissions()
  const links = visibleHouseholdSettingsPages({ mode, canReadActivity })

  // The same Back, with the same fallback, as the mobile /settings page.
  const { goBack } = useAppNavigation('/')

  return (
    <>
      {/* One row: the Back icon, then the heading. Back shows only its icon;
          `aria-label` keeps its name "Back" for screen readers and tests. The
          heading is the household's name in cloud mode, "My data" in local
          mode. A long name wraps inside its own column (`min-w-0 flex-1`), so
          it never widens the 224px sidebar and never pushes the icon away. */}
      <div className="flex items-center gap-1 px-2 pt-2 pb-3">
        <Button
          variant="neutral-ghost"
          size="icon"
          className="shrink-0"
          aria-label={t('navigation.back')}
          onClick={goBack}
        >
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <h2 className="min-w-0 flex-1 py-1 break-words">
          <HouseholdLabel />
        </h2>
      </div>
      <div className="flex flex-col gap-1 px-2">
        {links.map(
          ({
            to,
            labelKey,
            icon: Icon,
            exact,
            countsMissingNames,
            countsBuiltInChanged,
            countsLinkSuggestions,
          }) => (
            <Link
              key={to}
              to={to}
              // TanStack sets aria-current="page" and applies activeProps from
              // the same match, so the styling and the a11y state cannot differ.
              activeOptions={{ exact, includeSearch: false }}
              className="flex items-center gap-3 px-3 py-2 rounded-md text-sm"
              activeProps={{
                className: 'text-foreground-emphasized bg-background-elevated',
              }}
              inactiveProps={{
                className:
                  'text-foreground-muted hover:bg-background-elevated hover:text-foreground',
              }}
            >
              <Icon className="h-5 w-5 shrink-0" />
              <span className="flex-1">{t(labelKey)}</span>
              {countsMissingNames && <MissingNamesCount />}
              {countsBuiltInChanged && (
                <BuiltInChangedCount kind={countsBuiltInChanged} />
              )}
              {countsLinkSuggestions && <LinkSuggestionsCount />}
            </Link>
          ),
        )}
      </div>
      {/* Item 9, pinned to the bottom of the panel (`mt-auto`), below the
          links, like the 🏠 and 👤 block of the main sidebar. The `<nav>` is
          a flex column at least as tall as the screen, so with few links
          this block sits at the bottom of the screen; with many links the
          whole panel scrolls and this block comes after them. Renders
          nothing in local mode. */}
      <div className="mt-auto px-2 pt-4 pb-2">
        <HouseholdSwitcher />
      </div>
    </>
  )
}
