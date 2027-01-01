import type { Meta, StoryObj } from '@storybook/react'
import { createShelf } from '@/db/operations'
import { NotesTabStory } from '@/test/notesTabStory'
import type { NoteTarget } from '@/types'

// The shelf page's Notes tab (notes descriptions plan PR A), local
// mode: the note at every location, each editable. Demo data only.

const meta = {
  title: 'Pages/Settings/Household/Shelves/Notes',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

async function seed(): Promise<{
  id: string
  path: string
  target: NoteTarget
}> {
  const shelf = await createShelf({
    name: 'top shelf',
    type: 'selection',
    order: 0,
    itemIds: [],
  })
  return {
    id: shelf.id,
    path: `/settings/household/shelves/${shelf.id}/notes`,
    target: { kind: 'shelf', id: shelf.id },
  }
}

const BOTH = {
  home: 'Keep the jam here.',
  cabin: 'Only cans on this shelf.',
}

/** A note at Home and at Cabin, each with Edit. */
export const TwoLocations: Story = {
  render: () => <NotesTabStory seed={seed} notes={BOTH} />,
}

/** No note yet: each location offers Add a note. */
export const NoNoteYet: Story = {
  render: () => <NotesTabStory seed={seed} />,
}
