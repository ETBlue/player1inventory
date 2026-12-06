import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { TrackingUnitFilter } from '@/lib/trackingUnitFilter'
import type { Item, LocalizedNames } from '@/types'
import { TrackingUnitFilterDropdown } from '.'

function item(id: string, unit?: LocalizedNames): Item {
  return {
    id,
    name: id,
    tagIds: [],
    targetUnit: unit ? 'measurement' : 'package',
    ...(unit ? { measurementUnitNames: unit } : {}),
    consumeAmount: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
  }
}

const items = [
  item('Tissue'),
  item('Eggs'),
  item('Rice', { en: 'g', tw: '克' }),
  item('Flour', { en: 'g' }),
  item('Milk', { en: 'ml', tw: '毫升' }),
  item('Oil', { en: 'ml', tw: '毫升' }),
  item('Potatoes', { en: 'kg', tw: '公斤' }),
]

function Interactive({ initial }: { initial: TrackingUnitFilter }) {
  const [value, setValue] = useState<TrackingUnitFilter>(initial)
  return (
    <TrackingUnitFilterDropdown
      value={value}
      onChange={setValue}
      items={items}
    />
  )
}

const meta: Meta<typeof Interactive> = {
  title: 'Components/Item/TrackingUnitFilterDropdown',
  component: Interactive,
}

export default meta
type Story = StoryObj<typeof Interactive>

export const All: Story = { args: { initial: { kind: 'all' } } }

export const Packages: Story = { args: { initial: { kind: 'package' } } }

export const OneUnit: Story = {
  args: { initial: { kind: 'measurement', unit: { en: 'g', tw: '克' } } },
}
