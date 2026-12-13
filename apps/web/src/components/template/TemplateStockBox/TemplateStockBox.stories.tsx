import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { TemplateStockTarget } from '@/hooks/useAddFromTemplate'
import { TemplateStockBox } from './TemplateStockBox'

const ready: TemplateStockTarget = {
  state: 'ready',
  locationId: 'loc-home',
  locationName: 'My Home',
}

function Stateful({
  target,
  initial,
}: {
  target: TemplateStockTarget
  initial: boolean
}) {
  const [checked, setChecked] = useState(initial)
  return (
    <TemplateStockBox
      target={target}
      checked={checked}
      onCheckedChange={setChecked}
    />
  )
}

const meta: Meta<typeof Stateful> = {
  title: 'Components/Template/TemplateStockBox',
  component: Stateful,
  parameters: { layout: 'padded' },
}

export default meta
type Story = StoryObj<typeof Stateful>

/** Onboarding: on by default, naming the location */
export const OnByDefault: Story = { args: { target: ready, initial: true } }

/** Settings: off by default (owner answer Q5) */
export const OffByDefault: Story = { args: { target: ready, initial: false } }

/** Cloud, the location list still loads */
export const Waiting: Story = {
  args: { target: { state: 'waiting' }, initial: true },
}

/** No location, or a viewer of the active one: catalog only */
export const CatalogOnly: Story = {
  args: { target: { state: 'none' }, initial: true },
}
