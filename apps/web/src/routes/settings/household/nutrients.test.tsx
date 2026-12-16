import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createRecipe } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { defined } from '@/test/narrow'

// Settings › Nutrients and Settings › Effects, local mode (catalog
// templates design 10.2.3, 10.2.4, 10.9; plan PR N3, task N3.1)

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
  return router
}

async function seedOldCalciumVersion() {
  await db.referenceOverrides.add({
    id: 'o1',
    kind: 'nutrient',
    key: 'calcium',
    data: { names: { en: 'Calcium (ours)', tw: '鈣' } },
    hidden: false,
    // Older than the built-in rev: "The built-in value changed"
    baseRev: 0,
    updatedAt: new Date(),
  })
}

describe('Settings › Nutrients', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    sessionStorage.clear()
    // Any catalog row, so the app does not open onboarding
    await createRecipe({ name: 'Pasta' })
  })

  it('user sees the built-in nutrients as a tree, each marked "Built in"', async () => {
    // Given no household versions
    renderAt('/settings/household/nutrients')

    // Then the list shows calcium with its mark and its effect count
    const list = await screen.findByRole('list', { name: 'Nutrients' })
    const calcium = within(list).getByRole('link', { name: /^calcium/i })
    expect(within(calcium).getByText('Built in')).toBeInTheDocument()
    expect(within(calcium).getByText(/effect/)).toBeInTheDocument()
    // A child sits deeper than its parent
    const minerals = within(list).getByRole('link', { name: /^minerals/i })
    expect(calcium.style.paddingLeft).not.toBe(minerals.style.paddingLeft)
  })

  it('user can search nutrients in either language', async () => {
    // Given the nutrients list
    renderAt('/settings/household/nutrients')
    const list = await screen.findByRole('list', { name: 'Nutrients' })
    expect(
      within(list).getByRole('link', { name: /^iron/i }),
    ).toBeInTheDocument()

    // When the user searches the TW name of calcium
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search nutrients' }),
      '鈣',
    )

    // Then only calcium stays
    await waitFor(() =>
      expect(within(list).queryByRole('link', { name: /^iron/i })).toBeNull(),
    )
    expect(
      within(list).getByRole('link', { name: /^calcium/i }),
    ).toBeInTheDocument()
  })

  it('user can make a household version of a built-in nutrient and restore the built-in value', async () => {
    // Given the calcium page, built in
    renderAt('/settings/household/nutrients/b:calcium')
    const user = userEvent.setup()
    const make = await screen.findByRole('button', {
      name: 'Make a household version',
    })
    expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveAttribute(
      'readonly',
    )

    // When the user makes a version with another name and saves
    await user.click(make)
    const name = screen.getByRole('textbox', { name: /^name$/i })
    await user.clear(name)
    await user.type(name, 'Calcium (ours)')
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    // Then one household version is stored, and the page compares both values
    await waitFor(async () =>
      expect(await db.referenceOverrides.count()).toBe(1),
    )
    expect(
      await screen.findByRole('region', { name: 'Your household version' }),
    ).toBeInTheDocument()
    expect(screen.getAllByText('Household version').length).toBeGreaterThan(0)

    // When the user restores the built-in value and confirms
    await user.click(
      screen.getByRole('button', { name: 'Restore the built-in value' }),
    )
    const dialog = await screen.findByRole('alertdialog')
    // The confirm shows both values side by side
    expect(
      within(dialog).getByRole('region', { name: 'Built-in now' }),
    ).toBeInTheDocument()
    await user.click(
      within(dialog).getByRole('button', {
        name: 'Restore the built-in value',
      }),
    )

    // Then the version is gone, and the page is built in again
    await waitFor(async () =>
      expect(await db.referenceOverrides.count()).toBe(0),
    )
    expect(
      await screen.findByRole('button', { name: 'Make a household version' }),
    ).toBeInTheDocument()
  })

  it('user sees the sources of a built-in nutrient folded, after a line under the links', async () => {
    // Given the calcium page, built in
    renderAt('/settings/household/nutrients/b:calcium')
    const user = userEvent.setup()
    const links = await screen.findByRole('region', { name: 'Links' })

    // Then the links are folded: "3 sources", and no link is shown
    const toggle = within(links).getByRole('button', { name: '3 sources' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(within(links).queryByRole('link')).toBeNull()
    // And a full-width line comes before the limits
    const line = defined(
      document.querySelector<HTMLElement>('[data-notes-separator]') ??
        undefined,
      'the line',
    )
    const facts = defined(
      document.querySelector<HTMLElement>('[data-nutrient-facts]') ?? undefined,
      'the limits',
    )
    expect(
      line.compareDocumentPosition(links) & Node.DOCUMENT_POSITION_PRECEDING,
    ).toBeTruthy()
    expect(
      line.compareDocumentPosition(facts) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
    // And each limit's source is folded too
    expect(
      within(facts).getAllByRole('button', { name: '1 source' }),
    ).toHaveLength(2)

    // When the user opens the links
    await user.click(toggle)

    // Then each says what it is about, and no address shows as text
    expect(
      within(links).getByRole('link', {
        name: 'Composition data (US) (opens in a new tab)',
      }),
    ).toHaveAttribute('href', 'https://fdc.nal.usda.gov/')
    expect(within(links).queryByText(/https:\/\//)).toBeNull()
  })

  it('user sees "The built-in value changed" and can keep the household version', async () => {
    // Given a household version made before the built-in value changed
    await seedOldCalciumVersion()
    renderAt('/settings/household/nutrients/b:calcium')
    const user = userEvent.setup()

    // Then the page says so and names the differing field
    expect(
      await screen.findByText(/Fields that differ now: Names/),
    ).toBeInTheDocument()

    // When the user keeps the household version
    await user.click(
      screen.getByRole('button', { name: 'Keep the household version' }),
    )

    // Then the version stays, marked against the current built-in rev
    await waitFor(async () =>
      expect((await db.referenceOverrides.get('o1'))?.baseRev).toBeGreaterThan(
        0,
      ),
    )
    await waitFor(() =>
      expect(
        screen.queryByText('The built-in value changed'),
      ).not.toBeInTheDocument(),
    )
  })

  it('user can rename a household version and keep its own description', async () => {
    // Given a household version of calcium with its own description
    await db.referenceOverrides.add({
      id: 'o2',
      kind: 'nutrient',
      key: 'calcium',
      data: { description: 'Our dietitian advice' },
      hidden: false,
      baseRev: 99,
      updatedAt: new Date(),
    })
    renderAt('/settings/household/nutrients/b:calcium')
    const user = userEvent.setup()

    // When the user changes only the name and saves
    const name = await screen.findByRole('textbox', { name: /^name$/i })
    await user.clear(name)
    await user.type(name, 'Calcium (ours)')
    await user.click(screen.getByRole('button', { name: /^save$/i }))

    // Then the stored version has the new name AND keeps its description
    await waitFor(async () =>
      expect(
        (await db.referenceOverrides.get({ kind: 'nutrient', key: 'calcium' }))
          ?.data,
      ).toEqual({
        names: { en: 'Calcium (ours)', tw: '鈣' },
        description: 'Our dietitian advice',
      }),
    )
  })

  it('user sees the count of changed built-in values next to Nutrients', async () => {
    // Given one household version whose built-in value changed
    await seedOldCalciumVersion()
    renderAt('/settings')

    // Then the Nutrients card shows 1
    const link = await screen.findByRole('link', { name: /^nutrients/i })
    await waitFor(() =>
      expect(
        link.querySelector('[data-built-in-changed-count]')?.textContent,
      ).toBe('1'),
    )
  })

  it('user can create an own nutrient', async () => {
    // Given the nutrients list
    renderAt('/settings/household/nutrients')
    const user = userEvent.setup()

    // When the user creates "Low FODMAP"
    await user.click(
      await screen.findByRole('button', { name: 'New Nutrient' }),
    )
    await user.type(
      within(await screen.findByRole('dialog')).getByRole('textbox'),
      'Low FODMAP',
    )
    await user.click(screen.getByRole('button', { name: 'Add' }))

    // Then it is stored and its page opens, marked "Own"
    await waitFor(async () => expect(await db.nutrients.count()).toBe(1))
    expect(await screen.findByText('Own')).toBeInTheDocument()
  })
})

describe('Settings › Effects', () => {
  beforeEach(async () => {
    await Promise.all(db.tables.map((table) => table.clear()))
    sessionStorage.clear()
    await createRecipe({ name: 'Pasta' })
  })

  it('user sees the effects with the caution line and the nutrient counts', async () => {
    // Given the effects list
    renderAt('/settings/household/effects')

    // Then each effect shows how many nutrients lower and raise it
    const list = await screen.findByRole('list', { name: 'Effects' })
    const inflammation = within(list).getByRole('link', {
      name: /^inflammatory markers/i,
    })
    expect(within(inflammation).getByText(/lower it/)).toBeInTheDocument()
    expect(screen.getByText(/this is not medical advice/i)).toBeInTheDocument()
  })

  it('user sees the nutrients that lower an effect, with the evidence level', async () => {
    // Given the Nutrients tab of "Inflammatory markers"
    renderAt('/settings/household/effects/b:inflammation/nutrients')

    // Then EPA and DHA is listed under "Nutrients that lower it"
    const lowers = await screen.findByRole('heading', {
      name: 'Nutrients that lower it',
    })
    const section = lowers.parentElement as HTMLElement
    expect(within(section).getByText(/^EPA/)).toBeInTheDocument()
    expect(
      within(section).getAllByText(
        /authorised claim|systematic review|mixed or weak evidence/,
      ).length,
    ).toBeGreaterThan(0)
  })
})
