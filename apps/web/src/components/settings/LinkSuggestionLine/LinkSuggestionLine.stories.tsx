import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import type { LinkSuggestionView } from '@/hooks/useLinkSuggestions'
import { LinkSuggestionLine } from './LinkSuggestionLine'

// One suggested store link on the Suggested links page (vendor links plan
// PR V2b). Demo data only.
const shop: LinkSuggestionView = {
  id: 'ls-story-shop',
  vendorId: 'v-story',
  url: 'https://shop.example.com/stores/42?ref=ai',
  kind: 'online-shop',
  title: 'Online shop of the Daan branch',
  by: 'Bea Member',
  createdAt: '2026-12-17T08:00:00.000Z',
  rejectedAt: null,
}

function Harness(props: React.ComponentProps<typeof LinkSuggestionLine>) {
  return (
    <ul className="max-w-md divide-y divide-accessory-default">
      <LinkSuggestionLine {...props} />
    </ul>
  )
}

const meta = {
  title: 'Components/Names & Suggestions/LinkSuggestionLine',
  component: Harness,
  args: {
    suggestion: shop,
    vendorName: 'Fresh Mart',
    state: 'waiting',
    readOnly: false,
    busy: false,
    onAdd: fn(),
    onReject: fn(),
    onRestore: fn(),
    onDelete: fn(async () => {}),
  },
} satisfies Meta<typeof Harness>

export default meta
type Story = StoryObj<typeof meta>

/** Waiting: the AI title, the kind, the host in bold, the full address. */
export const Waiting: Story = {}

/** An international domain shows its host in the `xn--` form. */
export const InternationalHost: Story = {
  args: {
    suggestion: {
      ...shop,
      id: 'ls-story-idn',
      url: 'https://bücher.example/map',
      kind: 'map',
      title: null,
      by: null,
    },
  },
}

/** Rejected: Restore and Delete forever, with the date. */
export const Rejected: Story = {
  args: {
    state: 'rejected',
    suggestion: { ...shop, rejectedAt: '2026-12-18T09:00:00.000Z' },
  },
}

/** A household member sees the row with no buttons. */
export const MemberReadOnly: Story = { args: { readOnly: true } }
