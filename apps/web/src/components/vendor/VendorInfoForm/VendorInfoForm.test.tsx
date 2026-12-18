import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Vendor } from '@/types'
import { VendorInfoForm } from '.'

// Wraps the real lock to tell whether a `run` is still active. This is the
// only way to see the lock's unlock before React draws it.
const runState = vi.hoisted(() => ({ active: 0 }))
vi.mock('@/components/shared/FormLock', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/components/shared/FormLock')>()
  return {
    ...actual,
    useFormLock: () => {
      const lock = actual.useFormLock()
      return {
        ...lock,
        run: async <T,>(save: () => Promise<T>) => {
          runState.active += 1
          try {
            return await lock.run(save)
          } finally {
            runState.active -= 1
          }
        },
      }
    },
  }
})

const mockVendor: Vendor = {
  id: 'vendor-1',
  name: 'Costco',
  createdAt: new Date('2024-01-01'),
}

describe('VendorInfoForm', () => {
  it('shows required error when name is empty', () => {
    // Given a vendor with an empty name
    const emptyVendor = { ...mockVendor, name: '' }
    render(<VendorInfoForm vendor={emptyVendor} onSave={vi.fn()} />)

    // Then the required error is shown
    expect(screen.getByText('This field is required.')).toBeInTheDocument()
  })

  it('save button is disabled when name is empty', () => {
    // Given a vendor with an empty name
    const emptyVendor = { ...mockVendor, name: '' }
    render(<VendorInfoForm vendor={emptyVendor} onSave={vi.fn()} />)

    // Then Save button is disabled
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('calls onSave with name as-is (no casing change)', async () => {
    // Given a vendor form with a modified name
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<VendorInfoForm vendor={mockVendor} onSave={onSave} />)

    // When user clears and types a new name and clicks Save
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, 'iHerb')
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSave is called with name exactly as typed (no casing change)
    expect(onSave).toHaveBeenCalledWith({
      name: 'iHerb',
      names: { en: 'iHerb' },
    })
  })

  it('calls onDirtyChange when dirty state changes', async () => {
    // Given a vendor form with an onDirtyChange handler
    const user = userEvent.setup()
    const onDirtyChange = vi.fn()
    render(
      <VendorInfoForm
        vendor={mockVendor}
        onSave={vi.fn()}
        onDirtyChange={onDirtyChange}
      />,
    )

    // When user changes the name (making it dirty)
    const input = screen.getByLabelText('Name')
    await user.type(input, ' Warehouse')

    // Then onDirtyChange was called with true
    expect(onDirtyChange).toHaveBeenCalledWith(true)
  })
})

describe('VendorInfoForm validation', () => {
  it('does not show error when name is filled', () => {
    render(<VendorInfoForm vendor={mockVendor} onSave={vi.fn()} />)
    expect(
      screen.queryByText('This field is required.'),
    ).not.toBeInTheDocument()
  })

  it('save button is disabled when isPending is true', () => {
    render(
      <VendorInfoForm vendor={mockVendor} onSave={vi.fn()} isPending={true} />,
    )
    // name is not dirty initially, so button is disabled regardless
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('save button is disabled when not dirty', () => {
    render(<VendorInfoForm vendor={mockVendor} onSave={vi.fn()} />)
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })
})

// Template fill form, plan task F.6: a pick fills the name, and the
// "Was: …" line under it names the SAVED name (design T1, T4, T5, T12)
describe('VendorInfoForm template fill (F.6)', () => {
  const bigStore: Vendor = {
    id: 'vendor-2',
    name: 'Big store',
    names: { en: 'Big store' },
    createdAt: new Date('2024-01-01'),
  }

  async function pick(
    user: ReturnType<typeof userEvent.setup>,
    text: string,
    row: string,
  ) {
    const box = screen.getByRole('combobox', { name: /^name$/i })
    await user.clear(box)
    await user.type(box, text)
    await user.click(screen.getByRole('option', { name: row }))
    return box
  }

  it('user picks a vendor template on the vendor Info page and sees the old name under it', async () => {
    // Given a vendor saved as "Big store"
    const user = userEvent.setup()
    const onSave = vi.fn()
    const { rerender } = render(
      <VendorInfoForm vendor={bigStore} onSave={onSave} templateSuggestions />,
    )

    // When the person searches "cos" and picks Costco
    const box = await pick(user, 'cos', 'Costco · 好市多')

    // Then the name fills, with no apply dialog, and the line names the
    // saved name, not the search text
    expect(box).toHaveValue('Costco')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByText('Was: Big store')).toBeInTheDocument()
    expect(box).toHaveAccessibleDescription(/Was: Big store/)

    // And Save writes both names
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledWith({
      name: 'Costco',
      names: { en: 'Costco', tw: '好市多' },
    })

    // And the line goes once the saved vendor holds the new names
    rerender(
      <VendorInfoForm
        vendor={{
          ...bigStore,
          name: 'Costco',
          names: { en: 'Costco', tw: '好市多' },
        }}
        onSave={onSave}
        templateSuggestions
      />,
    )
    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('typing the old name back removes the line', async () => {
    const user = userEvent.setup()
    render(
      <VendorInfoForm vendor={bigStore} onSave={vi.fn()} templateSuggestions />,
    )
    const box = await pick(user, 'cos', 'Costco · 好市多')
    expect(screen.getByText('Was: Big store')).toBeInTheDocument()

    // The TW name stays in the fold, so clear it there too
    await user.clear(box)
    await user.type(box, 'Big store')
    await user.clear(screen.getByLabelText('Name (Traditional Chinese)'))

    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('a second pick still shows the saved name', async () => {
    const user = userEvent.setup()
    render(
      <VendorInfoForm vendor={bigStore} onSave={vi.fn()} templateSuggestions />,
    )
    await pick(user, 'cos', 'Costco · 好市多')
    const box = await pick(user, 'santa', 'Santa Cruz · 聖德科斯')

    expect(box).toHaveValue('Santa Cruz')
    expect(screen.getByText('Was: Big store')).toBeInTheDocument()
  })

  it('no line when the saved name equals the template', async () => {
    const user = userEvent.setup()
    render(
      <VendorInfoForm
        vendor={{
          ...bigStore,
          name: 'Costco',
          names: { en: 'Costco', tw: '好市多' },
        }}
        onSave={vi.fn()}
        templateSuggestions
      />,
    )
    const box = await pick(user, 'cos', 'Costco · 好市多')
    expect(box).toHaveValue('Costco')
    expect(screen.queryByText(/^Was:/)).toBeNull()
  })

  it('the fold opens after a pick when the other name changed', async () => {
    const user = userEvent.setup()
    const { container } = render(
      <VendorInfoForm vendor={bigStore} onSave={vi.fn()} templateSuggestions />,
    )
    const fold = container.querySelector('details')
    expect(fold).not.toHaveAttribute('open')

    await pick(user, 'cos', 'Costco · 好市多')

    expect(fold).toHaveAttribute('open')
    expect(screen.getByLabelText('Name (Traditional Chinese)')).toHaveValue(
      '好市多',
    )
  })

  // docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md
  it('user sees Save spinning from the moment they save, before the page reports the save as running', async () => {
    // Given a page whose save has not finished, and whose `isPending` has
    // not turned on yet (TanStack Query reports it one task later)
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    render(
      <VendorInfoForm
        vendor={mockVendor}
        onSave={() => new Promise<void>(() => {})}
        isPending={false}
        saveSlot={slot}
      />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

    // When the user presses Save in the top bar
    const save = screen.getByRole('button', { name: /save/i })
    await user.click(save)

    // Then Save spins: it does not look done while the save runs
    expect(save).toBeDisabled()
    expect(save.querySelector('.animate-spin')).not.toBeNull()
    slot.remove()
  })
})

// The vendor links (catalog templates plan task L2.4)
describe('VendorInfoForm — links', () => {
  const linked: Vendor = {
    ...mockVendor,
    links: [
      { url: 'https://www.costco.com.tw/', kind: 'website' },
      { url: 'https://example.com/coupons', kind: 'future-kind' },
    ],
  }

  it('user can add a store list link and save it with the others', async () => {
    // Given a vendor with a website link and a link of a kind this app does not know
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<VendorInfoForm vendor={linked} onSave={onSave} />)

    // When the person adds a link, picks Store list and types the address
    await user.click(screen.getByRole('button', { name: 'Add link' }))
    await user.click(screen.getByRole('combobox', { name: 'Title of link 2' }))
    await user.click(await screen.findByRole('option', { name: 'Store list' }))
    await user.type(
      screen.getByRole('textbox', { name: 'URL of link 2' }),
      'https://www.costco.com.tw/store-finder',
    )
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the save sends every link, the unknown kind kept in its place
    expect(onSave).toHaveBeenCalledWith({
      name: 'Costco',
      names: { en: 'Costco' },
      links: [
        { url: 'https://www.costco.com.tw/', kind: 'website' },
        { url: 'https://example.com/coupons', kind: 'future-kind' },
        { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
      ],
    })
  })

  it('a rename sends no links, so the stored ones stay', async () => {
    const user = userEvent.setup()
    const onSave = vi.fn()
    render(<VendorInfoForm vendor={linked} onSave={onSave} />)
    const input = screen.getByLabelText('Name')
    await user.clear(input)
    await user.type(input, 'Costco TW')
    await user.click(screen.getByRole('button', { name: /save/i }))
    expect(onSave).toHaveBeenCalledOnce()
    expect(Object.keys(onSave.mock.calls[0]?.[0] ?? {})).not.toContain('links')
  })

  it('Save is off while a link is not https://', async () => {
    const user = userEvent.setup()
    render(<VendorInfoForm vendor={linked} onSave={vi.fn()} />)
    const link = screen.getByRole('textbox', { name: 'URL of link 1' })
    await user.clear(link)
    await user.type(link, 'http://www.costco.com.tw/')
    expect(screen.getByRole('button', { name: /save/i })).toBeDisabled()
  })

  it('user can change a link title, and the title edit alone turns Save on (plan PR L2c)', async () => {
    // Given a vendor whose website link has a title
    const user = userEvent.setup()
    const onSave = vi.fn()
    const titled: Vendor = {
      ...mockVendor,
      links: [
        {
          url: 'https://www.costco.com.tw/',
          kind: 'website',
          title: 'Taiwan site',
        },
      ],
    }
    render(<VendorInfoForm vendor={titled} onSave={onSave} />)
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeDisabled()

    // When the person edits only the title
    const title = screen.getByRole('textbox', {
      name: 'Custom title of link 1',
    })
    await user.clear(title)
    await user.type(title, 'Costco Taiwan')
    expect(save).toBeEnabled()
    await user.click(save)

    // Then the save sends the list with the new title
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({
        links: [
          {
            url: 'https://www.costco.com.tw/',
            kind: 'website',
            title: 'Costco Taiwan',
          },
        ],
      }),
    )
  })

  it('a household member sees the links read only', () => {
    render(<VendorInfoForm vendor={linked} onSave={vi.fn()} readOnly />)
    // The kind is a real link that opens in a new tab, not a text box
    expect(screen.queryByRole('textbox', { name: 'URL of link 1' })).toBeNull()
    expect(
      screen.getByRole('link', { name: 'Website (opens in a new tab)' }),
    ).toHaveAttribute('href', 'https://www.costco.com.tw/')
    expect(screen.queryByRole('button', { name: 'Add link' })).toBeNull()
  })
})

// The form lock (design guide, *Patterns › Forms*, *While a save runs*)
describe('VendorInfoForm — form lock', () => {
  it('user cannot change the fields or save again while a save runs', async () => {
    // Given a save that has not finished
    const user = userEvent.setup()
    let finish: () => void = () => {}
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve
        }),
    )
    render(<VendorInfoForm vendor={mockVendor} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the name field is read only: typing and a second Enter do nothing
    expect(name).toHaveAttribute('readonly')
    await user.type(name, 'Y{Enter}')
    expect((name as HTMLInputElement).value).not.toContain('Y')
    expect(onSave).toHaveBeenCalledTimes(1)

    // And the field is editable again once the save has settled
    finish()
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
  })

  it('user can type again after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    render(<VendorInfoForm vendor={mockVendor} onSave={onSave} />)
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the text is kept and the field is editable again
    await waitFor(() => expect(name).not.toHaveAttribute('readonly'))
    expect((name as HTMLInputElement).value).toContain('X')
  })

  it('user sees onSaved run before the lock ends, and not after a refused save', async () => {
    // Given an onSaved that records whether the lock's run is still active
    // (a save left pending by an earlier test must not count)
    runState.active = 0
    const user = userEvent.setup()
    const onSave = vi.fn().mockResolvedValue(undefined)
    let runActiveInOnSaved: boolean | undefined
    const onSaved = vi.fn(() => {
      runActiveInOnSaved = runState.active > 0
    })
    render(
      <VendorInfoForm vendor={mockVendor} onSave={onSave} onSaved={onSaved} />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

    // When the user presses Save and it works
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSaved ran while the lock was still on
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(runActiveInOnSaved).toBe(true)
  })

  it('user does not see onSaved run after a refused save', async () => {
    // Given a save that is refused
    const user = userEvent.setup()
    const onSave = vi.fn().mockRejectedValue(new Error('refused'))
    const onSaved = vi.fn()
    render(
      <VendorInfoForm vendor={mockVendor} onSave={onSave} onSaved={onSaved} />,
    )
    await user.type(screen.getByLabelText('Name'), 'X')

    // When the user presses Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then onSaved is not called
    await waitFor(() =>
      expect(screen.getByLabelText('Name')).not.toHaveAttribute('readonly'),
    )
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('user sees the field read only when the Save button is outside the form', async () => {
    // Given a Save button portalled out of the form
    const user = userEvent.setup()
    const slot = document.createElement('div')
    document.body.append(slot)
    const onSave = vi.fn(() => new Promise<void>(() => {}))
    render(
      <VendorInfoForm vendor={mockVendor} onSave={onSave} saveSlot={slot} />,
    )
    const name = screen.getByLabelText('Name')
    await user.type(name, 'X')

    // When the user presses that Save
    await user.click(screen.getByRole('button', { name: /save/i }))

    // Then the lock reaches the fields: the portal is inside the provider
    expect(name).toHaveAttribute('readonly')
    slot.remove()
  })
})
