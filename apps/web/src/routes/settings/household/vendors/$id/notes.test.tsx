import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db, ensureDefaultLocationRow } from '@/db'
import { createVendor, setLocationNote } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

// The vendor Notes tab (notes descriptions plan PR A, task A.2): the third
// tab of the vendor page, the vendor's note at every location.

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

const tabRow = () =>
  screen.findByRole(
    'navigation',
    { name: /Vendor sections|供應商分頁/ },
    APP_LOAD_WAIT,
  )

describe('vendor Notes tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.vendors.clear(),
      db.locations.clear(),
      db.locationNotes.clear(),
    ])
    await ensureDefaultLocationRow()
    sessionStorage.clear()
    localStorage.clear()
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it.each([
    '',
    '/items',
    '/notes',
  ])('user sees the Notes tab link on the vendor page tab "%s"', async (tab) => {
    const vendor = await createVendor('Costco')
    renderAt(`/settings/household/vendors/${vendor.id}${tab}`)

    const row = await tabRow()
    expect(
      within(row)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Info', 'Items', 'Notes'])
    expect(within(row).getByRole('link', { name: 'Notes' })).toHaveAttribute(
      'href',
      `/settings/household/vendors/${vendor.id}/notes`,
    )
  })

  it("user sees the vendor's note under a heading with the vendor's name", async () => {
    // Given a note for this vendor and one for another vendor
    const vendor = await createVendor('iHerb')
    const other = await createVendor('Costco')
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: vendor.id },
      'Order the big bottle.',
      null,
    )
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: other.id },
      'Costco text',
      null,
    )

    // When the Notes tab opens
    renderAt(`/settings/household/vendors/${vendor.id}/notes`)

    // Then this vendor's note shows, with the vendor name as stored
    const card = await screen.findByRole(
      'article',
      { name: /Note for iHerb at/ },
      APP_LOAD_WAIT,
    )
    expect(within(card).getByText('Order the big bottle.')).toBeInTheDocument()
    expect(screen.queryByText('Costco text')).toBeNull()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Notes for iHerb' }),
    ).toBeInTheDocument()
  })

  it('user sees the Notes tab and the vendor name in TW', async () => {
    // Given the app in TW, and a vendor with a TW name
    await i18n.changeLanguage('tw')
    const vendor = await createVendor({ en: 'Costco', tw: '好市多' })
    await setLocationNote(
      DEFAULT_LOCATION_ID,
      { kind: 'vendor', id: vendor.id },
      '帶大袋子',
      null,
    )

    renderAt(`/settings/household/vendors/${vendor.id}/notes`)

    // Then the tab and the heading use the TW texts and the TW name
    const row = await tabRow()
    expect(within(row).getByRole('link', { name: '便條' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(
      await screen.findByRole('heading', { level: 2, name: '好市多的便條' }),
    ).toBeInTheDocument()
    expect(await screen.findByText('帶大袋子')).toBeInTheDocument()
  })
})
