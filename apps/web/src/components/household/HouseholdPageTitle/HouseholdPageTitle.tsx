import { useNavigate } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { useDataMode } from '@/hooks/useDataMode'
import { useIsDesktop } from '@/hooks/useIsDesktop'
import { usePermissions } from '@/hooks/usePermissions'
import {
  HOUSEHOLD_SETTINGS_PAGES,
  type HouseholdSettingsPath,
  visibleHouseholdSettingsPages,
} from '@/lib/householdSettingsPages'

/**
 * The title of a household settings page (General, Members, Locations,
 * Shelves, Vendors, Recipes, Tags, Activity). Render it INSIDE the page `<h1>`.
 *
 * On a phone these pages have a Back button in the top bar, so the title is a
 * switcher to the other pages of the same sidebar group (owner request
 * 2026-12-10; design guide *Patterns › Entity Switcher*). The list is
 * `visibleHouseholdSettingsPages`, the same list and the same rules as the
 * household sidebar and the mobile `/settings` accordion: local mode has no
 * Members and no Activity, and Activity needs `canReadActivity`. A pick
 * replaces the history entry, so Back still goes where it went before.
 *
 * On desktop the top bar has no Back (the household sidebar has it, with the
 * same links), so the title is plain text. While the current page is not in
 * the list (Activity while the role loads), the title is plain text too.
 */
export function HouseholdPageTitle({
  current,
}: {
  current: HouseholdSettingsPath
}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const isDesktop = useIsDesktop()
  const { mode } = useDataMode()
  const { canReadActivity } = usePermissions()
  const pages = visibleHouseholdSettingsPages({ mode, canReadActivity })

  const currentPage = HOUSEHOLD_SETTINGS_PAGES.find((p) => p.to === current)
  const label = currentPage ? t(currentPage.labelKey) : ''
  if (isDesktop || !pages.some((page) => page.to === current)) return label

  return (
    <EntitySwitcher
      kind="settingsPage"
      currentId={current}
      currentLabel={label}
      groups={[
        {
          id: 'household',
          entries: pages.map((page) => ({
            id: page.to,
            label: t(page.labelKey),
          })),
        },
      ]}
      onSelect={(to) => navigate({ to, replace: true })}
      // The page names are short. These h1s do not take the free space of
      // the top bar, and with the switcher's `max-w-full` a phone showed
      // "T…" for "Tags" (measured in Chromium at 390 px). So no width limit
      className="max-w-none"
    />
  )
}
