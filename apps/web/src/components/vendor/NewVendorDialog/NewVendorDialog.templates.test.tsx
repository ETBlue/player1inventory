import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { NewVendorDialog } from './NewVendorDialog'

// Catalog names tasks P.2 and P.3: the vendor template list in the New
// Vendor dialog. Enter saves the typed name unless it picks a highlighted
// row; a pick opens the apply dialog.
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

  it('user can apply a template: the vendor gets both names', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, 'costco')

    // When the person picks the row with the keyboard
    await user.keyboard('{ArrowDown}{Enter}')
    expect(onSuccess).not.toHaveBeenCalled()
    const apply = screen.getByRole('dialog', {
      name: 'Use template: Costco · 好市多',
    })
    // EN is already set (case does not count); TW is empty and checked
    expect(
      screen.getByRole('checkbox', { name: 'Name (Traditional Chinese)' }),
    ).toBeChecked()
    await user.click(screen.getByRole('button', { name: 'Apply' }))
    expect(apply).not.toBeInTheDocument()

    // Then the typed EN text stays, and the create sends both names
    expect(box).toHaveValue('costco')
    await user.click(screen.getByRole('button', { name: /new vendor/i }))
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const vendors = await db.vendors.toArray()
    expect(vendors.map((v) => v.names)).toEqual([
      { en: 'costco', tw: '好市多' },
    ])
  })

  it('Cancel in the apply dialog changes nothing', async () => {
    const onSuccess = renderDialog()
    const user = userEvent.setup()
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.type(box, 'costco')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.click(screen.getByRole('button', { name: 'Cancel' }))

    await user.click(screen.getByRole('button', { name: /new vendor/i }))
    await vi.waitFor(() => expect(onSuccess).toHaveBeenCalled())
    const vendors = await db.vendors.toArray()
    expect(vendors.map((v) => v.names)).toEqual([{ en: 'costco' }])
  })
})
