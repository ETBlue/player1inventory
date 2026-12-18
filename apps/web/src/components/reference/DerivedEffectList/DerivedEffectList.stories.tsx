import type { Meta, StoryObj } from '@storybook/react'
import { derivedEffectLines } from '@/lib/itemEffects'
import { referenceViews } from '@/test/referenceFixtures'
import { DerivedEffectList } from '.'

const { nutrients, effects } = referenceViews()
const names = new Map(
  [...nutrients, ...effects].map((row) => [row.ref, row.names.en ?? row.ref]),
)

const meta = {
  title: 'Components/Reference/DerivedEffectList',
  component: DerivedEffectList,
  parameters: { layout: 'padded' },
  args: {
    nameOf: (ref: string) => names.get(ref) ?? ref,
    lines: [],
  },
} satisfies Meta<typeof DerivedEffectList>

export default meta
type Story = StoryObj<typeof meta>

// Brown rice with fibre and protein: four lines, lowering ones first
export const BrownRice: Story = {
  args: {
    lines: derivedEffectLines(
      [
        { nutrientRef: 'b:dietary-fibre', level: 'contains' },
        { nutrientRef: 'b:protein', level: 'contains' },
      ],
      nutrients,
    ),
  },
}

// No nutrient with an effect link
export const Empty: Story = {}
