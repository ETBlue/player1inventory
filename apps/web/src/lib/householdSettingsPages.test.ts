import { describe, expect, it } from 'vitest'
import {
  HOUSEHOLD_SETTINGS_PAGES,
  visibleHouseholdSettingsPages,
} from './householdSettingsPages'

const paths = (pages: { to: string }[]) => pages.map((page) => page.to)

describe('visibleHouseholdSettingsPages', () => {
  it('user in local mode sees no Members and no Activity page', () => {
    // Given local mode (one person, no log)
    // When the pages are listed
    const pages = visibleHouseholdSettingsPages({
      mode: 'local',
      canReadActivity: false,
    })
    // Then the nine local pages show, in sidebar order
    expect(paths(pages)).toEqual([
      '/settings/household',
      '/settings/household/locations',
      '/settings/household/shelves',
      '/settings/household/vendors',
      '/settings/household/recipes',
      '/settings/household/tags',
      '/settings/household/nutrients',
      '/settings/household/effects',
      '/settings/household/names',
    ])
  })

  it('user in local mode sees no Activity page even when allowed to read it', () => {
    // Activity is cloud only: the permission alone does not show it
    const pages = visibleHouseholdSettingsPages({
      mode: 'local',
      canReadActivity: true,
    })
    expect(paths(pages)).not.toContain('/settings/household/activity')
    expect(paths(pages)).not.toContain('/settings/household/members')
  })

  it('user in cloud who can read the activity sees all twelve pages, Members second and Activity last', () => {
    const pages = visibleHouseholdSettingsPages({
      mode: 'cloud',
      canReadActivity: true,
    })
    expect(paths(pages)).toEqual([
      '/settings/household',
      '/settings/household/members',
      '/settings/household/locations',
      '/settings/household/shelves',
      '/settings/household/vendors',
      '/settings/household/recipes',
      '/settings/household/tags',
      '/settings/household/nutrients',
      '/settings/household/effects',
      '/settings/household/names',
      '/settings/household/link-suggestions',
      '/settings/household/activity',
    ])
  })

  it('user in cloud whose role is not known yet sees Members but not Activity', () => {
    // `canReadActivity` is false while the household role loads
    const pages = visibleHouseholdSettingsPages({
      mode: 'cloud',
      canReadActivity: false,
    })
    expect(paths(pages)).toContain('/settings/household/members')
    expect(paths(pages)).not.toContain('/settings/household/activity')
    expect(pages).toHaveLength(HOUSEHOLD_SETTINGS_PAGES.length - 1)
  })
})
