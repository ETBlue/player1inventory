import type { Meta, StoryObj } from '@storybook/react'
import { ClearRecipeFiltersDialog } from './ClearRecipeFiltersDialog'

const meta = {
  title: 'Components/Shelf/ClearRecipeFiltersDialog',
  component: ClearRecipeFiltersDialog,
  args: {
    open: true,
    recipeCount: 1,
    onCancel: () => {},
    onConfirm: () => {},
  },
} satisfies Meta<typeof ClearRecipeFiltersDialog>

export default meta
type Story = StoryObj<typeof meta>

// The question when "Not consumable" is chosen for a shelf with one recipe
// filter (shelf consumable decision C19)
export const OneRecipe: Story = {}

// The plural text
export const SeveralRecipes: Story = {
  args: { recipeCount: 3 },
}
