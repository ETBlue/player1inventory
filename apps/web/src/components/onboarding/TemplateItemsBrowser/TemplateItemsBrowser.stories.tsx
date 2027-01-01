import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { TemplateItemsBrowser } from '.'

// TemplateItemRow uses TagBadge which calls useItemCountByTag — needs QueryClient.
// Router context is no longer needed (TemplateItemRow has no <Link>).
const withQueryClient: Decorator = (Story) => (
  <QueryClientProvider
    client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
  >
    <Story />
  </QueryClientProvider>
)

const meta: Meta<typeof TemplateItemsBrowser> = {
  title: 'Components/Onboarding/TemplateItemsBrowser',
  component: TemplateItemsBrowser,
  decorators: [withQueryClient],
  parameters: {
    layout: 'fullscreen',
  },
  args: {
    onSelectionChange: () => {},
    onBack: () => {},
  },
}

export default meta
type Story = StoryObj<typeof TemplateItemsBrowser>

export const AllItems: Story = {
  args: {
    selectedKeys: new Set(),
  },
}

export const WithSelections: Story = {
  args: {
    selectedKeys: new Set(['rice', 'eggs', 'milk', 'toothpaste', 'dish-soap']),
  },
}

/** An emergency pack's rows only: the household's own flashlight can be picked */
export const PackRows: Story = {
  args: {
    selectedKeys: new Set(['drinking-water-small', 'flashlight']),
    onlyKeys: new Set(['drinking-water-small', 'flashlight', 'whistle']),
    householdKeys: new Set(['flashlight']),
  },
}

// The picks change on a click, as on the real page (the other stories keep
// fixed picks)
export const Interactive: Story = {
  args: { selectedKeys: new Set() },
  render: function Render(args) {
    const [keys, setKeys] = useState<Set<string>>(new Set())
    return (
      <TemplateItemsBrowser
        {...args}
        selectedKeys={keys}
        onSelectionChange={setKeys}
      />
    )
  },
}
