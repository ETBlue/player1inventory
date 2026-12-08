import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { locationNote, longNote, vendorNote } from '@/test/noteFixtures'
import { NotesPanel } from '.'

const save = fn(async () => {})

const meta = {
  title: 'Components/Notes/NotesPanel',
  component: NotesPanel,
  parameters: { layout: 'fullscreen' },
  args: {
    id: 'notes-panel',
    canEdit: true,
    onClose: fn(),
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} />,
        onSave: save,
      },
    ],
  },
} satisfies Meta<typeof NotesPanel>

export default meta
type Story = StoryObj<typeof meta>

// A participant on a page with no note yet
export const NoNoteParticipant: Story = {}

// The Pantry list: the location note only
export const OneNote: Story = {
  args: {
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} />,
        note: locationNote,
        onSave: save,
      },
    ],
  },
}

// The cart page: the location note first, then the cart note (design L5)
export const TwoNotes: Story = {
  args: {
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} />,
        note: locationNote,
        onSave: save,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
          />
        ),
        note: vendorNote,
        onSave: save,
      },
    ],
  },
}

// A location viewer: only the places with a note, and why there is no ✎
export const Viewer: Story = {
  args: {
    canEdit: false,
    showReadOnlyNote: true,
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} />,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
          />
        ),
        note: vendorNote,
      },
    ],
  },
}

// A note at the 1000-character limit: the panel scrolls on its own
export const LongNote: Story = {
  args: {
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} />,
        note: longNote,
        onSave: save,
      },
    ],
  },
}
