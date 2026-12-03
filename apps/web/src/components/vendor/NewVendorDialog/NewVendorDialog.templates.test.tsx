import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { NewVendorDialog } from './NewVendorDialog'

// Catalog names task P.2, then the template fill form task F.7: the vendor
// template list in the New Vendor dialog. Enter saves the typed name unless
// it picks a highlighted row. A pick fills the name and opens the Other
// languages fold (T12); editing the name after it keeps the other name (T23).
vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => vi.fn() }
})

function renderDialog(onSuccess = vi.fn()) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  render(
    <QueryClientProvider client={queryClient}>
      <NewVendorDialog
        open={true}
        onOpenChange={vi.fn()}
        onSuccess={onSuccess}
        templateSuggestions
      />
    </QueryClientProvider>,
  )
  return onSuccess
}

beforeEach(async () => {
  await db.vendors.clear()
})

describe('NewVendorDialog template list', () => {
  it('Enter with no highlighted row saves the typed name', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    const box = screen.getByRole('combobox', { name: /^name$/i })

    // Given the list shows the Costco template
    await user.type(box, 'costco')
    expect(
      await screen.findByRole('option', { name: 'Costco · 好市多' }),
    ).toBeInTheDocument()

    // When the person presses Enter without moving to a row
    await user.keyboard('{Enter}')

    // Then the typed name is saved, under the app language
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const vendors = await db.vendors.toArray()
    expect(vendors.map((v) => v.names)).toEqual([{ en: 'costco' }])
  })

  it('user picks a vendor template and sees both names, the fold open', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelector('details')).toBeNull()
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, 'costco')

    // When the person picks the row with the keyboard
    await user.keyboard('{ArrowDown}{Enter}')

    // Then the name fills, nothing is created, no apply dialog opens, and
    // the fold is on and open with the TW name
    expect(onSuccess).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: /use template/i })).toBeNull()
    expect(box).toHaveValue('Costco')
    expect(box).toHaveFocus()
    expect(dialog.querySelector('details')).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '好市多',
    )
  })

  it('the add sends both names', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    await user.type(
      screen.getByRole('combobox', { name: /^name$/i }),
      'costco{ArrowDown}{Enter}',
    )
    await user.click(screen.getByRole('button', { name: /new vendor/i }))
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const vendors = await db.vendors.toArray()
    expect(vendors.map((v) => v.names)).toEqual([
      { en: 'Costco', tw: '好市多' },
    ])
  })

  it('editing the name after a pick keeps the other name', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, 'costco{ArrowDown}{Enter}')

    // The person changes the app-language name (T23)
    await user.clear(box)
    await user.type(box, 'Costco Hsinchu')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '好市多',
    )

    await user.click(screen.getByRole('button', { name: /new vendor/i }))
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const vendors = await db.vendors.toArray()
    expect(vendors.map((v) => v.names)).toEqual([
      { en: 'Costco Hsinchu', tw: '好市多' },
    ])
  })
})
