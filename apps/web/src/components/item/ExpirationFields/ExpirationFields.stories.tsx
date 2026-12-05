import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { ExpirationMode } from '@/types'
import {
  ExpirationFields,
  type ExpirationFieldsProps,
} from './ExpirationFields'

// The fields hold no state, so each story keeps the values itself.
function Controlled(
  props: Pick<
    ExpirationFieldsProps,
    | 'expirationMode'
    | 'estimatedDueDays'
    | 'expirationThreshold'
    | 'readOnly'
    | 'mixed'
  >,
) {
  const [mode, setMode] = useState<ExpirationMode>(props.expirationMode)
  const [days, setDays] = useState(props.estimatedDueDays)
  const [threshold, setThreshold] = useState(props.expirationThreshold)
  return (
    <div className="max-w-md space-y-4">
      <ExpirationFields
        ids={{
          expirationMode: 'expirationMode',
          estimatedDueDays: 'expirationDueDays',
          expirationThreshold: 'expirationThreshold',
        }}
        expirationMode={mode}
        onExpirationModeChange={setMode}
        estimatedDueDays={days}
        onEstimatedDueDaysChange={setDays}
        expirationThreshold={threshold}
        onExpirationThresholdChange={setThreshold}
        readOnly={props.readOnly}
        mixed={props.mixed}
      />
    </div>
  )
}

const meta: Meta<typeof Controlled> = {
  title: 'Components/Item/ExpirationFields',
  component: Controlled,
  parameters: { layout: 'padded' },
  args: {
    expirationMode: 'disabled',
    estimatedDueDays: '',
    expirationThreshold: '',
    readOnly: false,
  },
}

export default meta
type Story = StoryObj<typeof Controlled>

// No expiration: only the mode select
export const Disabled: Story = {}

// A date per location: the hint and "Warning in"
export const SpecificDate: Story = {
  args: { expirationMode: 'date', expirationThreshold: '3' },
}

// Days from purchase: "Expires in" and "Warning in"
export const DaysFromPurchase: Story = {
  args: {
    expirationMode: 'days from purchase',
    estimatedDueDays: '7',
    expirationThreshold: '2',
  },
}

// A person who may only read
export const ReadOnly: Story = {
  args: {
    expirationMode: 'days from purchase',
    estimatedDueDays: '7',
    expirationThreshold: '2',
    readOnly: true,
  },
}

// A bulk edit where the picked items use different modes and warnings
// (design 2026-12-05, B9): the select says "Mixed", and only "Warning in"
// shows, empty, with the placeholder "Mixed".
export const Mixed: Story = {
  args: {
    mixed: { expirationMode: true, expirationThreshold: true },
  },
}
