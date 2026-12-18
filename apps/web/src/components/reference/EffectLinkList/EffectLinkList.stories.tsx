import type { Meta, StoryObj } from '@storybook/react'
import { referenceViews } from '@/test/referenceFixtures'
import { EffectLinkList } from '.'

const { nutrients, effects } = referenceViews([
  {
    kind: 'nutrientEffect',
    key: 'epa-dha>inflammation',
    data: {},
    hidden: true,
    baseRev: 1,
  },
])
const names = new Map(
  [...nutrients, ...effects].map((row) => [row.ref, row.names.en ?? row.ref]),
)
const nameOf = (ref: string) => names.get(ref) ?? ref
const epaDha = nutrients.find((n) => n.ref === 'b:epa-dha')?.effects ?? []

const meta = {
  title: 'Components/Reference/EffectLinkList',
  component: EffectLinkList,
  parameters: { layout: 'padded' },
  args: { nameOf, emptyText: 'No effects are linked to this nutrient' },
} satisfies Meta<typeof EffectLinkList>

export default meta
type Story = StoryObj<typeof meta>

// EPA and DHA: its links, one hidden by the household
export const NutrientEffects: Story = {
  args: { links: epaDha, show: 'effect' },
}

// No links: the empty text
export const Empty: Story = { args: { links: [], show: 'effect' } }
