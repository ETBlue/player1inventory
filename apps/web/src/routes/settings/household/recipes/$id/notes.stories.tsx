import type { Meta, StoryObj } from '@storybook/react'
import { createRecipe } from '@/db/operations'
import { NotesTabStory } from '@/test/notesTabStory'
import type { NoteTarget } from '@/types'

// The recipe page's Notes tab (notes descriptions plan PR A), local
// mode: the note at every location, each editable. Demo data only.

const meta = {
  title: 'Pages/Settings/Household/Recipes/Notes',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

async function seed(): Promise<{
  id: string
  path: string
  target: NoteTarget
}> {
  const recipe = await createRecipe({ name: 'curry' })
  return {
    id: recipe.id,
    path: `/settings/household/recipes/${recipe.id}/notes`,
    target: { kind: 'recipe', id: recipe.id },
  }
}

const BOTH = {
  home: 'Use the mild curry powder.',
  cabin: 'Make a double pot on Sunday.',
}

/** A note at Home and at Cabin, each with Edit. */
export const TwoLocations: Story = {
  render: () => <NotesTabStory seed={seed} notes={BOTH} />,
}

/** No note yet: each location offers Add a note. */
export const NoNoteYet: Story = {
  render: () => <NotesTabStory seed={seed} />,
}
