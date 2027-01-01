import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { TemplateAddNutrients } from './TemplateAddNutrients'

const meta = {
  title: 'Components/Template/TemplateAddNutrients',
  component: TemplateAddNutrients,
  args: { onAdd: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TemplateAddNutrients>

export default meta
type Story = StoryObj<typeof meta>

export const TwoItems: Story = {
  args: { itemNames: ['Brown Rice', 'Rolled Oats'] },
}

export const Adding: Story = {
  args: { itemNames: ['Brown Rice'], pending: true },
}

/** No item can get nutrients: nothing shows */
export const NoItems: Story = {
  args: { itemNames: [] },
}
