import type { Meta, StoryObj } from '@storybook/react'
import { SubrowLine } from '.'

const meta = {
  title: 'Components/Shared/SubrowLine',
  component: SubrowLine,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof SubrowLine>

export default meta
type Story = StoryObj<typeof meta>

// The line between row 2 and a subrow under it
export const Default: Story = {
  render: () => (
    <div>
      <p className="px-3 py-2 text-sm">Row 2</p>
      <SubrowLine />
      <p className="px-3 py-2 text-sm">A subrow (search)</p>
    </div>
  ),
}
