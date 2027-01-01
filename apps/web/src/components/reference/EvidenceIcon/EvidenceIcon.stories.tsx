import type { Meta, StoryObj } from '@storybook/react'
import { EvidenceIcon, EvidenceLegend } from './EvidenceIcon'

const meta: Meta<typeof EvidenceIcon> = {
  title: 'Components/Reference/EvidenceIcon',
  component: EvidenceIcon,
}

export default meta
type Story = StoryObj<typeof EvidenceIcon>

export const EveryLevel: Story = {
  render: () => (
    <p className="flex items-center gap-3 text-sm">
      <EvidenceIcon evidence="authorised" />
      <EvidenceIcon evidence="review" />
      <EvidenceIcon evidence="mixed" />
      <EvidenceIcon evidence="household" />
    </p>
  ),
}

export const Legend: Story = {
  render: () => (
    <div className="text-sm">
      <EvidenceLegend />
    </div>
  ),
}
