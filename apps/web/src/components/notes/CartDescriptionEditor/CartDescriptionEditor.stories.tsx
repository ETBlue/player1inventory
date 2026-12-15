import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { CartDescriptionEditor } from '.'

// The editor of one cart's description and links (cart description design
// 6.3). Demo data only.

const meta = {
  title: 'Components/Notes/CartDescriptionEditor',
  component: CartDescriptionEditor,
  parameters: { layout: 'padded' },
  args: {
    vendor: 'Costco',
    location: 'My Home',
    onSave: fn(async () => true),
    onClose: fn(),
  },
} satisfies Meta<typeof CartDescriptionEditor>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const WithTextAndMapLink: Story = {
  args: {
    initialDescription: 'The Neihu branch. Park on level 2.',
    initialLinks: [
      {
        url: 'https://maps.example.com/neihu-branch',
        kind: 'website',
        title: 'Map',
      },
    ],
  },
}

/** Over 1000 characters: the error shows and Save is off. */
export const TooLong: Story = {
  args: { initialDescription: 'Park on level 2. '.repeat(62) },
}

/** A title and no address: a line under the links says so and Save is off. */
export const LinkWithNoAddress: Story = {
  args: { initialLinks: [{ url: '', kind: 'website', title: 'Map' }] },
}

/** Not an https:// address: the error shows and Save is off. */
export const BrokenLink: Story = {
  args: { initialLinks: [{ url: 'maps.example.com', kind: 'website' }] },
}
