import type { Meta, StoryObj } from '@storybook/react'
import { NoteHeading } from '.'

const meta = {
  title: 'Components/Notes/NoteHeading',
  component: NoteHeading,
  parameters: { layout: 'padded' },
  // A location name keeps its own casing (no capitalize)
  args: { location: 'my Garage' },
} satisfies Meta<typeof NoteHeading>

export default meta
type Story = StoryObj<typeof meta>

export const Location: Story = { args: { target: { kind: 'location' } } }

// A vendor name keeps its own casing
export const Vendor: Story = {
  args: { target: { kind: 'vendor', id: 'v1' }, name: 'iHerb' },
}

// A recipe name is capitalized, like everywhere else
export const Recipe: Story = {
  args: { target: { kind: 'recipe', id: 'r1' }, name: 'curry' },
}

// The "none" group of each kind (design L3)
export const NoVendor: Story = {
  args: { target: { kind: 'vendor', id: null } },
}

export const Unsorted: Story = {
  args: { target: { kind: 'shelf', id: null } },
}

export const NotInRecipe: Story = {
  args: { target: { kind: 'recipe', id: null } },
}

// While the active location is not known yet, the location is left out
export const LocationNotKnownYet: Story = {
  args: { target: { kind: 'vendor', id: 'v1' }, name: 'Costco' },
  render: ({ target, name }) => (
    <NoteHeading target={target} {...(name ? { name } : {})} />
  ),
}
