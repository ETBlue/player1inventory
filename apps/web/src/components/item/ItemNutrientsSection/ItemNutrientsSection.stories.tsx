import type { Meta, StoryObj } from '@storybook/react'
import type { ItemNutrientView } from '@/lib/referenceView'
import { referenceViews } from '@/test/referenceFixtures'
import { ItemNutrientsSection } from '.'

const { nutrients, effects } = referenceViews()

// Brown rice from the template: fibre and protein per 100 g (FDC)
const FDC = 'https://fdc.nal.usda.gov/food-details/169703/nutrients'
const BROWN_RICE: ItemNutrientView[] = [
  {
    nutrientRef: 'b:dietary-fibre',
    level: 'contains',
    amount: 3.6,
    unit: 'g',
    basis: '100g',
    links: [{ url: FDC }],
  },
  {
    nutrientRef: 'b:protein',
    level: 'contains',
    amount: 7.54,
    unit: 'g',
    basis: '100g',
    links: [{ url: FDC }],
  },
]

const meta = {
  title: 'Components/Item/ItemNutrientsSection',
  component: ItemNutrientsSection,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="max-w-xl">
        <Story />
      </div>
    ),
  ],
  args: { rows: BROWN_RICE, nutrients, effects },
} satisfies Meta<typeof ItemNutrientsSection>

export default meta
type Story = StoryObj<typeof meta>

/** Folded, as the Info tab first shows it */
export const Folded: Story = {}

/** A row declined before 2026-12-17 is not shown */
export const WithAnOldDeclinedRow: Story = {
  args: {
    rows: [
      ...BROWN_RICE.slice(0, 1),
      { ...(BROWN_RICE[1] as ItemNutrientView), level: 'declined' },
    ],
  },
}

/** An item with no nutrient (a non-food item): nothing shows */
export const NoNutrients: Story = {
  args: { rows: [] },
}
