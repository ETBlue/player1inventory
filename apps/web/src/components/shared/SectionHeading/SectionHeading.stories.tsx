import type { Meta, StoryObj } from '@storybook/react'
import { SectionHeading } from '.'

const meta = {
  title: 'Components/Shared/SectionHeading',
  component: SectionHeading,
  parameters: {
    layout: 'padded',
  },
} satisfies Meta<typeof SectionHeading>

export default meta
type Story = StoryObj<typeof meta>

// An `h3` inside a dialog: the bulk edit dialog's "Stock Settings".
export const Default: Story = {
  args: {
    children: 'Stock Settings',
    className: 'pt-2',
  },
}

// An `h2` on a page whose title is the `h1`: the item Info tab.
export const AsH2: Story = {
  args: {
    as: 'h2',
    children: 'Advanced Stock Settings',
    className: 'pt-2',
  },
}

// A heading with an extra mark after the name: a tag type a template will
// create (`TagTypeSection` in the Add Item dialog). The tag type name is in a
// `capitalize` span: the heading itself keeps text as written.
export const WithNewMark: Story = {
  args: {
    className: 'my-2',
    children: (
      <>
        <span className="capitalize">category</span>
        <span className="ml-1 text-foreground-muted">(new)</span>
      </>
    ),
  },
}
