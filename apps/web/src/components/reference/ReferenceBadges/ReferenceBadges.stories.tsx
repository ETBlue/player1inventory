import type { Meta, StoryObj } from '@storybook/react'
import { DirectionMark, EvidenceBadge, OriginBadges } from '.'

const meta = {
  title: 'Components/Reference/ReferenceBadges',
  component: OriginBadges,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="flex flex-wrap items-center gap-2">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof OriginBadges>

export default meta
type Story = StoryObj<typeof meta>

// A built-in row nobody changed
export const BuiltIn: Story = { args: { origin: 'builtIn' } }

// A household version whose built-in value changed since it was made
export const HouseholdVersionChanged: Story = {
  args: { origin: 'household', builtInChanged: true },
}

// An own row ("Low FODMAP")
export const Own: Story = { args: { origin: 'own' } }

// A link: the direction and the evidence level, each with its word
export const LinkMarks: Story = {
  args: { origin: 'builtIn' },
  render: () => (
    <>
      <DirectionMark direction="lowers" />
      <EvidenceBadge evidence="mixed" />
      <DirectionMark direction="raises" />
      <EvidenceBadge evidence="authorised" />
    </>
  ),
}
