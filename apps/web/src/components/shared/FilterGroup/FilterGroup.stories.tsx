import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { FilterGroup } from './FilterGroup'

// The toggle row of the review pages (Missing names, Suggested links).
type State = 'waiting' | 'rejected'

function Harness({ start }: { start: State }) {
  const [value, setValue] = useState<State>(start)
  return (
    <div className="p-4">
      <FilterGroup
        label="Show"
        options={['waiting', 'rejected'] as const}
        value={value}
        onChange={setValue}
        labelOf={(option) => (option === 'waiting' ? 'Waiting' : 'Rejected')}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Shared/FilterGroup',
  component: Harness,
} satisfies Meta<typeof Harness>

export default meta
type Story = StoryObj<typeof meta>

export const WaitingPicked: Story = { args: { start: 'waiting' } }

export const RejectedPicked: Story = { args: { start: 'rejected' } }
