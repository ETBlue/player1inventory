// The Links field on the vendor Info tab (catalog templates plan task L2.4).
// Local mode: the cloud write is the same `useUpdateVendor`
// (`hooks/useVendors.test.ts`, `linksVar`).
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createVendor } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'

describe('Vendor Info tab - links', { timeout: 15_000 }, () => {
  let queryClient: QueryClient

  beforeEach(async () => {
    await db.vendors.clear()
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })
    sessionStorage.clear()
  })

  function renderInfoTab(vendorId: string) {
    const router = createRouter({
      routeTree,
      history: createMemoryHistory({
        initialEntries: [`/settings/household/vendors/${vendorId}`],
      }),
    })
    render(
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
    )
  }

  it('user can save one link of each kind', async () => {
    const user = userEvent.setup()
    // Given a vendor with no link
    const vendor = await createVendor('Costco')
    renderInfoTab(vendor.id)
    await screen.findByRole('group', { name: 'Links' })

    // When the user adds three links, one per kind
    const kinds = [
      ['Website', 'https://www.costco.com.tw/'],
      ['Online shop', 'https://www.costco.com.tw/shop'],
      ['Store list', 'https://www.costco.com.tw/stores'],
    ] as const
    for (const [i, [kind, url]] of kinds.entries()) {
      await user.click(screen.getByRole('button', { name: 'Add link' }))
      await user.click(
        screen.getByRole('combobox', { name: `Title of link ${i + 1}` }),
      )
      await user.click(await screen.findByRole('option', { name: kind }))
      await user.type(
        screen.getByRole('textbox', { name: `URL of link ${i + 1}` }),
        url,
      )
    }
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then all three are stored, in order, with their kinds
    await waitFor(async () => {
      expect((await db.vendors.get(vendor.id))?.links).toEqual([
        { url: 'https://www.costco.com.tw/', kind: 'website' },
        { url: 'https://www.costco.com.tw/shop', kind: 'online-shop' },
        { url: 'https://www.costco.com.tw/stores', kind: 'store-list' },
      ])
    })
  })
})
