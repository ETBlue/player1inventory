import type { Meta, StoryObj } from '@storybook/react'
import type { ItemNutrientView } from '@/lib/referenceView'
import { nutrientView } from '@/test/referenceFixtures'
import { ItemNutrientRow } from '.'

const ACCEPTED: ItemNutrientView = {
  nutrientRef: 'b:dietary-fibre',
  level: 'contains',
  amount: 3.6,
  unit: 'g',
  basis: '100g',
  links: [{ url: 'https://fdc.nal.usda.gov/food-details/169703/nutrients' }],
}

const meta = {
  title: 'Components/Reference/ItemNutrientRow',
  component: ItemNutrientRow,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <ul className="max-w-xl">
        <Story />
      </ul>
    ),
  ],
  args: {
    row: ACCEPTED,
    nutrient: nutrientView('b:dietary-fibre'),
  },
} satisfies Meta<typeof ItemNutrientRow>

export default meta
type Story = StoryObj<typeof meta>

// Accepted from the template: level buttons, amount, source, Remove
const EDIT = { onLevelChange: () => {}, onRemove: () => {} }

export const Accepted: Story = { args: EDIT }

// Added by hand: no amount and no source
export const AddedByHand: Story = {
  args: {
    ...EDIT,
    row: {
      nutrientRef: 'b:protein',
      level: 'high',
      amount: null,
      unit: null,
      basis: null,
      links: [],
    },
    nutrient: nutrientView('b:protein'),
  },
}

// A declined suggestion, under "Declined": Restore
export const Declined: Story = {
  args: {
    row: { ...ACCEPTED, level: 'declined' },
    onRestore: () => {},
  },
}

// A household member: the level is a badge, no buttons
export const ReadOnly: Story = {}
