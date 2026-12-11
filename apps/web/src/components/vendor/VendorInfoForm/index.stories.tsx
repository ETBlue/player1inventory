import type { Meta, StoryObj } from '@storybook/react'
import { type ReactNode, useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { Toolbar } from '@/components/shared/Toolbar'
import type { Vendor } from '@/types'
import { VendorInfoForm } from '.'

// Types the search text, then picks the template row
async function pickTemplate(text: string, row: string) {
  const user = userEvent.setup()
  const box = await screen.findByRole('combobox', { name: /^name$/i })
  await user.clear(box)
  await user.type(box, text)
  await user.click(await screen.findByRole('option', { name: row }))
}

const meta: Meta<typeof VendorInfoForm> = {
  title: 'Components/Vendor/VendorInfoForm',
  component: VendorInfoForm,
}
// A stand-in for the detail page's top bar (`routes/settings/household/
// vendors/$id.tsx`): a title and the slot the form portals its Save into.
function WithTopBar({
  title,
  children,
}: {
  title: string
  children: (slot: HTMLElement | null) => ReactNode
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <div>
      <Toolbar>
        <h1 className="min-w-0 flex-1 truncate">{title}</h1>
        <div ref={setSlot} className="contents" />
      </Toolbar>
      <div className="p-4">{children(slot)}</div>
    </div>
  )
}

export default meta
type Story = StoryObj<typeof VendorInfoForm>

const defaultVendor: Vendor = {
  id: 'vendor-1',
  name: 'Costco',
  // Demo text (notes plan PR 6)
  description: 'Bulk buys only. Bring the member card.',
  createdAt: new Date('2024-01-01'),
}

const emptyVendor: Vendor = {
  id: 'vendor-2',
  name: '',
  createdAt: new Date('2024-01-01'),
}

export const Default: Story = {
  args: {
    vendor: defaultVendor,
    onSave: (data) => console.log('save', data),
  },
}

// A vendor with one link of each kind, and one of a kind a newer app added
// (catalog templates plan PR L2): it is listed under "Other links"
export const WithLinks: Story = {
  args: {
    vendor: {
      ...defaultVendor,
      links: [
        { url: 'https://www.costco.com.tw/', kind: 'website' },
        { url: 'https://www.costco.com.tw/c/hot-buys', kind: 'online-shop' },
        { url: 'https://www.costco.com.tw/store-finder', kind: 'store-list' },
        { url: 'https://example.com/costco-coupons', kind: 'coupon-page' },
      ],
    },
    onSave: (data) => console.log('save', data),
  },
}

export const WithValidationError: Story = {
  args: {
    vendor: emptyVendor,
    onSave: (data) => console.log('save', data),
  },
}

export const Dirty: Story = {
  render: () => {
    // Pre-render with a vendor whose stored name differs from what's shown
    // by using a vendor with name 'Costco' and simulating user has typed something new
    // We can only show the initial state; dirtiness comes from user interaction
    return (
      <VendorInfoForm
        vendor={{ ...defaultVendor, name: 'Costco' }}
        onSave={(data) => console.log('save', data)}
        onDirtyChange={(dirty) => console.log('dirty', dirty)}
      />
    )
  },
}

export const Saving: Story = {
  args: {
    vendor: defaultVendor,
    onSave: (data) => console.log('save', data),
    isPending: true,
  },
}

// A household member (households H5 task F.5): the name is readOnly, any
// select is disabled, and there is no Save button.
export const ReadOnly: Story = {
  args: {
    vendor: { ...defaultVendor, name: 'iHerb' },
    onSave: (data) => console.log('save', data),
    readOnly: true,
  },
}

// Template fill form, task F.6: after a pick the name holds the template,
// the fold is open, and "Was: Big store" names the saved name
export const AfterTemplatePick: Story = {
  args: {
    vendor: { ...defaultVendor, name: 'Big store', names: { en: 'Big store' } },
    onSave: (data) => console.log('save', data),
    templateSuggestions: true,
  },
  play: async () => {
    await pickTemplate('cos', 'Costco · 好市多')
  },
}

/**
 * On the detail page (issue #540): Save is in the top bar, an icon with the
 * name "Save" on a phone, and the form has no Save of its own. Change the
 * name to turn it on.
 */
export const InTopBar: Story = {
  args: { vendor: defaultVendor, onSave: () => {} },
  render: (args) => (
    <WithTopBar title="Costco">
      {(slot) => <VendorInfoForm {...args} saveSlot={slot} />}
    </WithTopBar>
  ),
}
