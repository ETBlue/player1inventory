import type { Meta, StoryObj } from '@storybook/react'
import { WithRouterContext } from '@/test/routerContext'
import { VendorLinkSuggestionsNote } from './VendorLinkSuggestionsNote'

// The line on a vendor's Info tab (vendor links plan PR V2b).
const meta = {
  title: 'Components/Names & Suggestions/VendorLinkSuggestionsNote',
  component: VendorLinkSuggestionsNote,
  decorators: [
    (Story) => (
      <WithRouterContext>
        <div className="max-w-md p-4">
          <Story />
        </div>
      </WithRouterContext>
    ),
  ],
  args: { vendorId: 'v-story', count: 2 },
} satisfies Meta<typeof VendorLinkSuggestionsNote>

export default meta
type Story = StoryObj<typeof meta>

export const TwoWaiting: Story = {}

export const OneWaiting: Story = { args: { count: 1 } }

/** Nothing waits: the line is not shown. */
export const NoneWaiting: Story = { args: { count: 0 } }
