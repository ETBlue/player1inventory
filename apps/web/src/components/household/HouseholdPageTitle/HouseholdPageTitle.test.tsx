import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HouseholdRole } from '@/generated/graphql'
import { type Permissions, permissionsFor } from '@/hooks/usePermissions'
import type { HouseholdSettingsPath } from '@/lib/householdSettingsPages'
import { WithRouterContext } from '@/test/routerContext'
import { mockScreen } from '@/test/viewport'
import { HouseholdPageTitle } from '.'

// Which pages the title list shows, by mode and household role. The rules are
// the household sidebar's (`visibleHouseholdSettingsPages`); this checks the
// title reads them with the person's real permissions.

const perms = vi.hoisted(() => ({ current: undefined as unknown }))
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/hooks/usePermissions')>()
  return { ...actual, usePermissions: () => perms.current as Permissions }
})

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
  localStorage.removeItem('data-mode')
})

function renderTitle(
  current: HouseholdSettingsPath,
  mode: 'local' | 'cloud',
  role?: HouseholdRole,
) {
  localStorage.setItem('data-mode', mode)
  perms.current = permissionsFor({ mode, householdRole: role })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <WithRouterContext initialPath={current}>
        <h1>
          <HouseholdPageTitle current={current} />
        </h1>
      </WithRouterContext>
    </QueryClientProvider>,
  )
  return screen.getByRole('heading', { level: 1 })
}

const optionNames = () =>
  screen
    .getAllByRole('option')
    .map((o) => o.textContent?.replace('(current)', '').trim())

describe('HouseholdPageTitle', () => {
  it('user who is a household member in cloud sees Members and Activity in the title list', async () => {
    const user = userEvent.setup()
    // Given a household member on a phone (setup.ts: never desktop)
    const heading = renderTitle('/settings/household/tags', 'cloud', 'member')

    // When they open the title
    await user.click(within(heading).getByRole('button', { name: 'Tags' }))

    // Then all eight pages show, in sidebar order, Tags marked
    expect(optionNames()).toEqual([
      'General',
      'Members',
      'Locations',
      'Shelves',
      'Vendors',
      'Recipes',
      'Tags',
      'Nutrients',
      'Effects',
      'Missing names',
      'Suggested links',
      'Activity',
    ])
    expect(screen.getByRole('option', { name: /Tags/ })).toHaveTextContent(
      '(current)',
    )
    expect(
      screen.getByRole('option', { name: /Vendors/ }),
    ).not.toHaveTextContent('(current)')
  })

  it('user whose household role is still loading sees no Activity, and the Activity title is plain text', () => {
    // Given the role is not known yet (no household role)
    const heading = renderTitle('/settings/household/activity', 'cloud')

    // Then the title is the page name, with no switcher
    expect(heading).toHaveTextContent('Activity')
    expect(within(heading).queryByRole('button')).toBeNull()
  })

  it('user on a desktop screen sees a plain title: the sidebar has the links and Back', () => {
    mockScreen({ desktop: true })
    const heading = renderTitle('/settings/household/tags', 'local')
    expect(heading).toHaveTextContent('Tags')
    expect(within(heading).queryByRole('button')).toBeNull()
  })
})
