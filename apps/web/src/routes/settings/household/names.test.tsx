// The "Missing names" page (catalog templates design 8; plan PR T3, task
// T3.2). Local mode, real route tree, real Dexie, the real template.
//
// The household has:
// - Milk with only an EN name (the template gives 牛奶),
// - 咖哩飯, a recipe with only a TW name (recipes have no template rows),
// - Costco, a vendor saved with one name (the template gives 好市多),
// - Eggs with both names (never listed),
// - Juice with both names and the EN package unit "bottle" (the unit table
//   gives 瓶).
// Every write is read back from Dexie.
import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { rejectNameProposalsLocal } from '@/db/nameProposalRejections'
import { createItem, createRecipe, createVendor } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'
import { mockScreen } from '@/test/viewport'

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

let ids: { milk: string; curry: string; costco: string; juice: string }

beforeEach(async () => {
  localStorage.setItem('e2e-skip-onboarding', 'true')
  await Promise.all([
    db.items.clear(),
    db.itemStocks.clear(),
    db.tags.clear(),
    db.tagTypes.clear(),
    db.vendors.clear(),
    db.recipes.clear(),
    db.shelves.clear(),
    db.nameProposalRejections.clear(),
  ])
  sessionStorage.clear()
  const milk = await createItem({ names: { en: 'Milk' }, tagIds: [] })
  await createItem({ names: { en: 'Eggs', tw: '雞蛋' }, tagIds: [] })
  const juice = await createItem({
    names: { en: 'Juice', tw: '果汁' },
    tagIds: [],
    packageUnitNames: { en: 'bottle' },
  })
  const curry = await createRecipe({ names: { tw: '咖哩飯' } })
  const costco = await createVendor('Costco')
  ids = { milk: milk.id, curry: curry.id, costco: costco.id, juice: juice.id }
})

afterEach(() => {
  resetRole()
})

function renderPage(): () => void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/names'],
    }),
    context: { queryClient },
  })
  const { unmount } = render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return unmount
}

async function findField(name: string) {
  return screen.findByLabelText(name, { selector: 'input' }, APP_LOAD_WAIT)
}

describe('the Missing names page', APP_TEST_TIMEOUT, () => {
  it('user sees missing names in both directions, with template proposals', async () => {
    renderPage()

    // Then Milk misses TW (proposal 牛奶), 咖哩飯 misses EN (no proposal),
    // Costco misses TW (proposal 好市多), and the unit bottle gets 瓶
    expect(await findField('TW name of Milk')).toHaveValue('牛奶')
    expect(await findField('EN name of 咖哩飯')).toHaveValue('')
    expect(await findField('TW name of Costco')).toHaveValue('好市多')
    expect(
      await findField('TW name of bottle, the package unit of Juice'),
    ).toHaveValue('瓶')
    // And Eggs (both names) is not listed
    expect(screen.queryByLabelText(/Eggs/, { selector: 'input' })).toBeNull()
    // And each kind has its own heading
    expect(
      screen.getByRole('heading', { level: 2, name: 'Items (1)' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Recipes (1)' }),
    ).toBeInTheDocument()
  })

  it('user can approve a proposal, and only the empty language is written', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    // When the user approves the TW name of Milk
    await user.click(
      screen.getByRole('button', { name: 'Approve the TW name of Milk' }),
    )

    // Then Milk holds both names, and the EN name is unchanged
    await waitFor(async () => {
      expect((await db.items.get(ids.milk))?.names).toEqual({
        en: 'Milk',
        tw: '牛奶',
      })
    })
    // And the line goes away
    await waitFor(() =>
      expect(
        screen.queryByLabelText('TW name of Milk', { selector: 'input' }),
      ).toBeNull(),
    )
    expect(screen.getByText('Saved 1 name.')).toBeInTheDocument()
  })

  it('user can type a name where there is no proposal', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await findField('EN name of 咖哩飯')

    await user.type(field, 'Curry rice')
    await user.click(
      screen.getByRole('button', { name: 'Approve the EN name of 咖哩飯' }),
    )

    await waitFor(async () => {
      expect((await db.recipes.get(ids.curry))?.names).toEqual({
        en: 'Curry rice',
        tw: '咖哩飯',
      })
    })
  })

  it('user can approve a unit name, and the item names do not change', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of bottle, the package unit of Juice')

    await user.click(
      screen.getByRole('button', {
        name: 'Approve the TW name of bottle, the package unit of Juice',
      }),
    )

    await waitFor(async () => {
      const juice = await db.items.get(ids.juice)
      expect(juice?.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
      expect(juice?.names).toEqual({ en: 'Juice', tw: '果汁' })
    })
  })

  it('user can reject a proposal: it is hidden and nothing is written', async () => {
    const user = userEvent.setup()
    renderPage()
    const field = await findField('TW name of Costco')

    await user.click(
      screen.getByRole('button', {
        name: 'Reject the proposal for the TW name of Costco',
      }),
    )

    expect(field).toHaveValue('')
    expect(
      screen.getByRole('button', { name: 'Approve the TW name of Costco' }),
    ).toBeDisabled()
    expect((await db.vendors.get(ids.costco))?.names).toEqual({ en: 'Costco' })
  })

  it('user can reject a template proposal, and it stays rejected when the page opens again', async () => {
    // Given Costco with the template proposal 好市多
    const user = userEvent.setup()
    const unmount = renderPage()
    await findField('TW name of Costco')
    expect(screen.getByText('好市多')).toBeInTheDocument()

    // When the user rejects it
    await user.click(
      screen.getByRole('button', {
        name: 'Reject the proposal for the TW name of Costco',
      }),
    )

    // Then the rejection is stored (Dexie v27, plan PR M2b)
    await waitFor(async () =>
      expect(
        (await db.nameProposalRejections.toArray()).map((r) => [
          r.kind,
          r.targetId,
          r.field,
          r.lang,
          r.text,
        ]),
      ).toEqual([['vendor', ids.costco, 'names', 'tw', '好市多']]),
    )

    // And when the page opens again, the proposal is still gone
    unmount()
    renderPage()
    const field = await findField('TW name of Costco')
    // (the Milk proposal shows, so the page has loaded its proposals)
    expect(await screen.findByText('牛奶')).toBeInTheDocument()
    expect(field).toHaveValue('')
    expect(screen.queryByText('好市多')).toBeNull()
  })

  // 罐 is the TW name of two units since 2026-12-31 (owner request): can
  // and jar. The page shows both, the field starts empty, and the person
  // picks one.
  it('user sees both "can" and "jar" for the TW unit 罐, picks "jar", and only EN is written', async () => {
    // Given an item with the TW package unit 罐
    const jam = await createItem({
      names: { en: 'Jam', tw: '果醬' },
      tagIds: [],
      packageUnitNames: { tw: '罐' },
    })
    const user = userEvent.setup()
    renderPage()
    const field = await findField('EN name of 罐, the package unit of Jam')

    // Then the field is empty, and each proposal has its own Use button
    expect(field).toHaveValue('')
    const approve = screen.getByRole('button', {
      name: 'Approve the EN name of 罐, the package unit of Jam',
    })
    expect(approve).toBeDisabled()
    expect(
      screen.getByRole('button', {
        name: 'Use “can” for the EN name of 罐, the package unit of Jam',
      }),
    ).toBeInTheDocument()

    // When the user picks "jar" and approves
    await user.click(
      screen.getByRole('button', {
        name: 'Use “jar” for the EN name of 罐, the package unit of Jam',
      }),
    )
    expect(field).toHaveValue('jar')
    await user.click(approve)

    // Then the unit is the jar row's names, and the item names stay
    await waitFor(async () => {
      const row = await db.items.get(jam.id)
      expect(row?.packageUnitNames).toEqual({ en: 'jar', tw: '罐' })
      expect(row?.names).toEqual({ en: 'Jam', tw: '果醬' })
    })
  })

  it('user can reject both proposals of the TW unit 罐, and both are stored', async () => {
    // Given an item with the TW package unit 罐
    const jam = await createItem({
      names: { en: 'Jam', tw: '果醬' },
      tagIds: [],
      packageUnitNames: { tw: '罐' },
    })
    const user = userEvent.setup()
    renderPage()
    await findField('EN name of 罐, the package unit of Jam')

    // When the user rejects the proposals of the line
    await user.click(
      screen.getByRole('button', {
        name: 'Reject the proposal for the EN name of 罐, the package unit of Jam',
      }),
    )

    // Then a rejection of "can" and one of "jar" are stored
    await waitFor(async () =>
      expect(
        (await db.nameProposalRejections.toArray())
          .map((r) => [r.targetId, r.field, r.lang, r.text])
          .sort(),
      ).toEqual([
        [jam.id, 'packageUnitNames', 'en', 'can'],
        [jam.id, 'packageUnitNames', 'en', 'jar'],
      ]),
    )
  })

  it('user can restore a rejected template proposal from the Rejected list', async () => {
    // Given the Costco proposal was rejected before
    await rejectNameProposalsLocal([
      {
        kind: 'vendor',
        targetId: ids.costco,
        field: 'names',
        lang: 'tw',
        text: '好市多',
      },
    ])
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Costco')

    // When the user opens Rejected
    await user.click(screen.getByRole('button', { name: 'Rejected' }))

    // Then the template proposal is listed with its source
    expect(await screen.findByText('好市多')).toBeInTheDocument()
    expect(screen.getByText(/From the template/)).toBeInTheDocument()
    // And an AI suggestion's "Delete forever" is not offered for it
    expect(screen.queryByRole('button', { name: /Delete forever/ })).toBeNull()

    // When the user restores it
    await user.click(
      screen.getByRole('button', {
        name: 'Restore the template proposal for the TW name of Costco',
      }),
    )

    // Then the row is deleted, and Waiting proposes it again
    expect(
      await screen.findByText('The template proposal is back in Waiting.'),
    ).toBeInTheDocument()
    expect(await db.nameProposalRejections.count()).toBe(0)
    await user.click(screen.getByRole('button', { name: 'Waiting' }))
    await waitFor(() =>
      expect(
        screen.getByLabelText('TW name of Costco', { selector: 'input' }),
      ).toHaveValue('好市多'),
    )
  })

  it('user can reject all shown proposals, and each one is stored', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    await user.click(screen.getByRole('button', { name: 'Reject all shown' }))

    // One row per line: the unit row is kind item, field packageUnitNames
    await waitFor(async () =>
      expect(
        (await db.nameProposalRejections.toArray())
          .map((r) => `${r.kind}:${r.field}:${r.lang}:${r.text}`)
          .sort(),
      ).toEqual(
        [
          'item:names:tw:牛奶',
          'item:packageUnitNames:tw:瓶',
          'vendor:names:tw:好市多',
        ].sort(),
      ),
    )
  })

  it('user can filter by language', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    await user.click(screen.getByRole('button', { name: 'Missing EN' }))

    // Then only the row with a TW name only is left
    expect(
      screen.getByLabelText('EN name of 咖哩飯', { selector: 'input' }),
    ).toBeVisible()
    expect(
      screen.queryByLabelText('TW name of Milk', { selector: 'input' }),
    ).toBeNull()
    expect(screen.getByRole('button', { name: 'Missing EN' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  })

  it('user can filter by kind', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    await user.click(screen.getByRole('button', { name: 'Vendors' }))

    expect(
      screen.getByLabelText('TW name of Costco', { selector: 'input' }),
    ).toBeVisible()
    expect(
      screen.queryByLabelText('TW name of Milk', { selector: 'input' }),
    ).toBeNull()
  })

  it('user can approve all shown: every line with a text is saved, the empty one stays', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    await user.click(screen.getByRole('button', { name: 'Approve all shown' }))

    await waitFor(async () => {
      expect((await db.items.get(ids.milk))?.names?.tw).toBe('牛奶')
      expect((await db.vendors.get(ids.costco))?.names?.tw).toBe('好市多')
      expect((await db.items.get(ids.juice))?.packageUnitNames?.tw).toBe('瓶')
    })
    expect(await screen.findByText('Saved 3 names.')).toBeInTheDocument()
    // The recipe had no text, so it is still listed and unchanged
    expect(await findField('EN name of 咖哩飯')).toHaveValue('')
    expect((await db.recipes.get(ids.curry))?.names).toEqual({ tw: '咖哩飯' })
  })

  it('user can reject all shown proposals', async () => {
    const user = userEvent.setup()
    renderPage()
    await findField('TW name of Milk')

    await user.click(screen.getByRole('button', { name: 'Reject all shown' }))

    expect(
      screen.getByLabelText('TW name of Milk', { selector: 'input' }),
    ).toHaveValue('')
    expect(
      screen.getByLabelText('TW name of Costco', { selector: 'input' }),
    ).toHaveValue('')
    expect(
      screen.getByRole('button', { name: 'Approve all shown' }),
    ).toBeDisabled()
  })

  it('user sees "No missing names" when every name has both languages', async () => {
    await db.items.clear()
    await db.recipes.clear()
    await db.vendors.clear()
    renderPage()
    expect(
      await screen.findByText('No missing names', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
  })

  it('user on desktop sees the count after the Missing names link in the sidebar', async () => {
    mockScreen({ desktop: true })
    renderPage()
    const nav = await screen.findByRole(
      'navigation',
      { name: 'Sidebar navigation' },
      APP_LOAD_WAIT,
    )
    // Milk, 咖哩飯, Costco and the unit bottle: 4 missing names
    expect(
      await within(nav).findByRole('link', { name: 'Missing names 4' }),
    ).toHaveAttribute('href', '/settings/household/names')
  })
})

describe('the Missing names page by household role', APP_TEST_TIMEOUT, () => {
  it('household member sees the names read only, with the proposals', async () => {
    asHouseholdMember()
    renderPage()

    expect(
      await screen.findByText(
        'Only a household owner or manager can add or change these.',
        {},
        APP_LOAD_WAIT,
      ),
    ).toBeInTheDocument()
    // The list has loaded: the proposal shows, as text
    expect(
      await screen.findByText('牛奶', {}, APP_LOAD_WAIT),
    ).toBeInTheDocument()
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.queryByRole('button', { name: /^Approve/ })).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Reject all shown' }),
    ).toBeNull()
  })

  it('household manager can approve (the control for the member test)', async () => {
    asHouseholdManager()
    renderPage()
    expect(await findField('TW name of Milk')).toBeInTheDocument()
    expect(
      screen.queryByText(
        'Only a household owner or manager can add or change these.',
      ),
    ).toBeNull()
  })
})

// The page's form lock (form lock plan, task 5): from the press of Approve
// until the write settles, every field of the list is read only (it keeps
// the focus) and every button of the list is off. The filters stay free.
describe('the Missing names page while a write runs', APP_TEST_TIMEOUT, () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('user sees every field read only while an approve waits', async () => {
    const user = userEvent.setup()
    // Given a vendor write that does not end yet
    const update = vi
      .spyOn(db.vendors, 'update')
      .mockImplementationOnce(
        () =>
          new Promise<number>(() => {}) as ReturnType<typeof db.vendors.update>,
      )
    renderPage()
    const costco = await findField('TW name of Costco')
    const milk = await findField('TW name of Milk')

    // When the user approves the TW name of Costco
    await user.click(
      screen.getByRole('button', { name: 'Approve the TW name of Costco' }),
    )

    // Then the fields are read only, the list buttons are off, and the
    // filters still work
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1))
    expect(costco).toHaveAttribute('readonly')
    expect(milk).toHaveAttribute('readonly')
    // (read only, not disabled: a disabled field drops the focus)
    expect(costco).toBeEnabled()
    expect(
      screen.getByRole('button', { name: 'Approve the TW name of Milk' }),
    ).toBeDisabled()
    expect(
      screen.getByRole('button', { name: 'Approve all shown' }),
    ).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Rejected' })).toBeEnabled()
    // And typing does nothing
    await user.type(milk, 'X')
    expect(milk).toHaveValue('牛奶')
  })

  it('user whose approve is refused can edit the name and approve again', async () => {
    const user = userEvent.setup()
    // Given a vendor write that will be refused
    let refuse: (err: unknown) => void = () => {}
    vi.spyOn(db.vendors, 'update').mockImplementationOnce(
      () =>
        new Promise<number>((_resolve, reject) => {
          refuse = reject
        }) as ReturnType<typeof db.vendors.update>,
    )
    renderPage()
    const costco = await findField('TW name of Costco')
    await user.click(
      screen.getByRole('button', { name: 'Approve the TW name of Costco' }),
    )
    await waitFor(() => expect(costco).toHaveAttribute('readonly'))

    // When the write is refused
    await act(async () => {
      refuse(new Error('refused'))
    })

    // Then the field is editable again, and a second approve saves
    await waitFor(() => expect(costco).not.toHaveAttribute('readonly'))
    await user.clear(costco)
    await user.type(costco, '好市多量販')
    await user.click(
      screen.getByRole('button', { name: 'Approve the TW name of Costco' }),
    )
    await waitFor(async () =>
      expect((await db.vendors.get(ids.costco))?.names?.tw).toBe('好市多量販'),
    )
  })
})
