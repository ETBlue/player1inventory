import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { DescriptionField } from '.'

// A wrapper that keeps the value, so the field can be typed in. It mounts
// the real component.
function Controlled({
  initial,
  readOnly,
}: {
  initial: string
  readOnly?: boolean
}) {
  const [value, setValue] = useState(initial)
  return (
    <div className="max-w-md">
      <DescriptionField
        id="description"
        value={value}
        onChange={setValue}
        readOnly={readOnly}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Shared/DescriptionField',
  component: Controlled,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof Controlled>

export default meta
type Story = StoryObj<typeof meta>

// No description yet: the placeholder and "0 / 1000".
export const Empty: Story = { args: { initial: '' } }

// A vendor description of two lines.
export const WithText: Story = {
  args: {
    initial:
      'Open 8:00 to 22:00. Bring the member card.\nParking is behind the shop.',
  },
}

// Near the limit: the counter is a live region from 900.
export const NearTheLimit: Story = { args: { initial: 'a'.repeat(950) } }

// Over 1000: the error, and the page turns Save off.
export const TooLong: Story = { args: { initial: 'a'.repeat(1005) } }

// A household member: the text shows, with the line that says who can
// change it.
export const ReadOnly: Story = {
  args: {
    initial: 'Open 8:00 to 22:00. Bring the member card.',
    readOnly: true,
  },
}
