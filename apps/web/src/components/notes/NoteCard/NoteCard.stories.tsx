import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import {
  costcoAbout,
  deletedAuthorNote,
  localNote,
  locationNote,
  longNote,
} from '@/test/noteFixtures'
import { NoteCard } from '.'

const meta = {
  title: 'Components/Notes/NoteCard',
  component: NoteCard,
  parameters: { layout: 'padded' },
  args: {
    heading: 'Location note',
    canEdit: true,
    onSave: fn(async () => {}),
  },
} satisfies Meta<typeof NoteCard>

export default meta
type Story = StoryObj<typeof meta>

// A participant with no note here yet
export const NoNoteParticipant: Story = {}

// One note with its author and time, and ✎
export const OneNote: Story = { args: { note: locationNote } }

// A viewer reads it, with no ✎
export const Viewer: Story = { args: { note: locationNote, canEdit: false } }

// The author's account was deleted
export const DeletedAuthor: Story = { args: { note: deletedAuthorNote } }

// Local mode: a time, no author
export const LocalMode: Story = { args: { note: localNote } }

// A note at the 1000-character limit wraps
export const LongNote: Story = { args: { note: longNote } }

// A vendor note with the vendor's description and links above it
export const WithDescription: Story = {
  args: {
    heading: 'Note for Costco at Home',
    note: localNote,
    about: costcoAbout,
  },
}
