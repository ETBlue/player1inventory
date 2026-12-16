import type { Meta, StoryObj } from '@storybook/react'
import type { NutrientSuggestion } from '@/lib/nutrientSuggestions'
import { nutrientView } from '@/test/referenceFixtures'
import { NutrientSuggestionRow } from '.'

const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'

// Brown rice from the template: 3.6 g fibre per 100 g (TW "contains" is 3 g)
const FIBRE: NutrientSuggestion = {
  nutrientRef: 'b:dietary-fibre',
  amount: 3.6,
  unit: 'g',
  basis: '100g',
  inCategory: false,
  source: FDC,
  suggested: 'contains',
}

const meta = {
  title: 'Components/Reference/NutrientSuggestionRow',
  component: NutrientSuggestionRow,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <ul className="max-w-xl">
        <Story />
      </ul>
    ),
  ],
  args: {
    suggestion: FIBRE,
    nutrient: nutrientView('b:dietary-fibre'),
  },
} satisfies Meta<typeof NutrientSuggestionRow>

export default meta
type Story = StoryObj<typeof meta>

// The item tab: Accept and Decline act at once
const BUTTONS = { onAccept: () => {}, onDecline: () => {} }

export const Contains: Story = { args: BUTTONS }

// 7 g per 100 g reaches the "high in" limit (6 g)
export const HighIn: Story = {
  args: { ...BUTTONS, suggestion: { ...FIBRE, amount: 7, suggested: 'high' } },
}

// Brown rice's protein (7.54 g) is under both protein limits: the person judges
export const UnderTheLimits: Story = {
  args: {
    ...BUTTONS,
    suggestion: {
      ...FIBRE,
      nutrientRef: 'b:protein',
      amount: 7.54,
      suggested: null,
    },
    nutrient: nutrientView('b:protein'),
  },
}

// "Add from template": the buttons are toggles, and Decline is chosen
export const DeclinedInTheTemplateStep: Story = {
  args: { ...BUTTONS, toggle: true, decision: 'decline' },
}

// A household member: no buttons
export const ReadOnly: Story = {}
