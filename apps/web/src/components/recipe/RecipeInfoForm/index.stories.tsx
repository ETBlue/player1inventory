import type { Meta, StoryObj } from '@storybook/react'
import { type ReactNode, useState } from 'react'
import { Toolbar } from '@/components/shared/Toolbar'
import type { Recipe } from '@/types'
import { RecipeInfoForm } from '.'

const baseRecipe: Recipe = {
  id: 'recipe-1',
  name: 'Pasta Dinner',
  // Demo text (notes plan PR 6)
  description: 'Serves four. Use the big pot.',
  items: [],
  createdAt: new Date('2024-01-01'),
  updatedAt: new Date('2024-01-01'),
}

const meta: Meta<typeof RecipeInfoForm> = {
  title: 'Components/Recipe/RecipeInfoForm',
  component: RecipeInfoForm,
  args: {
    onSave: () => {},
    onDirtyChange: () => {},
  },
}
// A stand-in for the detail page's top bar (`routes/settings/household/
// recipes/$id.tsx`): a title and the slot the form portals its Save into.
function WithTopBar({
  title,
  children,
}: {
  title: string
  children: (slot: HTMLElement | null) => ReactNode
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <div>
      <Toolbar>
        <h1 className="min-w-0 flex-1 truncate">{title}</h1>
        <div ref={setSlot} className="contents" />
      </Toolbar>
      <div className="p-4">{children(slot)}</div>
    </div>
  )
}

export default meta
type Story = StoryObj<typeof RecipeInfoForm>

export const Default: Story = {
  args: {
    recipe: baseRecipe,
  },
}

export const WithValidationError: Story = {
  args: {
    recipe: { ...baseRecipe, name: '' },
  },
}

export const Dirty: Story = {
  args: {
    // The name is different from the original — simulating a user edit.
    // Since committedName is initialised from recipe.name, use a different value
    // to demonstrate the dirty state. In a real scenario the user would type to get dirty.
    recipe: { ...baseRecipe, name: 'Pasta Dinner (modified)' },
  },
}

export const Saving: Story = {
  args: {
    recipe: { ...baseRecipe, name: 'Pasta Dinner (saving)' },
    isPending: true,
  },
}

// A household member (households H5 task F.5): the name is readOnly, any
// select is disabled, and there is no Save button.
export const ReadOnly: Story = {
  args: {
    recipe: { ...baseRecipe, name: 'Pancakes' },
    readOnly: true,
  },
}

/**
 * On the detail page (issue #540): Save is in the top bar, an icon with the
 * name "Save" on a phone, and the form has no Save of its own. Change the
 * name to turn it on.
 */
export const InTopBar: Story = {
  args: { recipe: baseRecipe },
  render: (args) => (
    <WithTopBar title="Pasta Dinner">
      {(slot) => <RecipeInfoForm {...args} saveSlot={slot} />}
    </WithTopBar>
  ),
}
