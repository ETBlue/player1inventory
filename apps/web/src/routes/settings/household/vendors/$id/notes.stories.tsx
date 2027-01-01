import type { Meta, StoryObj } from '@storybook/react'
import { createVendor } from '@/db/operations'
import { NotesTabStory } from '@/test/notesTabStory'
import type { NoteTarget } from '@/types'

// The vendor page's Notes tab (notes descriptions plan PR A), local
// mode: the note at every location, each editable. Demo data only.

const meta = {
  title: 'Pages/Settings/Household/Vendors/Notes',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

async function seed(): Promise<{
  id: string
  path: string
  target: NoteTarget
}> {
  const vendor = await createVendor('Costco')
  return {
    id: vendor.id,
    path: `/settings/household/vendors/${vendor.id}/notes`,
    target: { kind: 'vendor', id: vendor.id },
  }
}

const BOTH = {
  home: 'Bring the big bags.',
  cabin: 'Buy two packs of coffee for the Cabin.',
}

/** A note at Home and at Cabin, each with Edit. */
export const TwoLocations: Story = {
  render: () => <NotesTabStory seed={seed} notes={BOTH} />,
}

/** No note yet: each location offers Add a note. */
export const NoNoteYet: Story = {
  render: () => <NotesTabStory seed={seed} />,
}
