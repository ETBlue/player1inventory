import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { TemplateVendorsBrowser } from '.'

// TemplateVendorRow has no hooks — no provider needed.
const meta: Meta<typeof TemplateVendorsBrowser> = {
  title: 'Components/Onboarding/TemplateVendorsBrowser',
  component: TemplateVendorsBrowser,
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    onSelectionChange: () => {},
    onBack: () => {},
  },
}

export default meta
type Story = StoryObj<typeof TemplateVendorsBrowser>

export const AllVendors: Story = {
  args: {
    selectedKeys: new Set(),
  },
}

export const WithSelections: Story = {
  args: {
    selectedKeys: new Set(['costco', 'family-mart', '7-eleven', 'watsons']),
  },
}

// The picks change on a click, as on the real page (the other stories keep
// fixed picks)
export const Interactive: Story = {
  args: { selectedKeys: new Set() },
  render: function Render(args) {
    const [keys, setKeys] = useState<Set<string>>(new Set())
    return (
      <TemplateVendorsBrowser
        {...args}
        selectedKeys={keys}
        onSelectionChange={setKeys}
      />
    )
  },
}
