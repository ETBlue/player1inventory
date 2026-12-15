import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { NoteHeading } from '@/components/notes/NoteHeading'
import {
  costcoAbout,
  homeAbout,
  locationNote,
  longNote,
  vendorNote,
} from '@/test/noteFixtures'
import { NotesPanel } from '.'

const save = fn(async () => {})

const meta = {
  title: 'Components/Notes/NotesPanel',
  component: NotesPanel,
  parameters: { layout: 'fullscreen' },
  // A page like the app's: a top bar, then the panel, then the list. The
  // top bar panel (`overlay`) lies over the list and makes it inert.
  decorators: [
    (Story) => (
      <main className="h-[600px] [container-type:size] overflow-hidden bg-background-base">
        <div className="flex items-center gap-2 border-b-2 border-accessory-default bg-background-surface px-3 py-2">
          <span className="flex-1 text-sm">Top bar</span>
        </div>
        <Story />
        <ul className="space-y-px">
          {['Apples', 'Bread', 'Butter', 'Coffee', 'Eggs', 'Milk'].map(
            (name) => (
              <li key={name} className="bg-background-surface px-4 py-3">
                {name}
              </li>
            ),
          )}
        </ul>
      </main>
    ),
  ],
  args: {
    id: 'notes-panel',
    canEdit: true,
    onClose: fn(),
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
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
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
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
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
        note: locationNote,
        onSave: save,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
            location="Home"
          />
        ),
        note: vendorNote,
        onSave: save,
      },
    ],
  },
}

// Descriptions (notes descriptions PR B, owner order 2026-12-12): both notes
// first, then one separator, then the location's description and the
// vendor's description and links
export const WithDescriptions: Story = {
  args: {
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
        kind: 'location',
        about: homeAbout,
        onSave: save,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
            location="Home"
          />
        ),
        note: vendorNote,
        kind: 'vendor',
        about: costcoAbout,
        onSave: save,
      },
    ],
  },
}

// The Shopping cart page: the vendor's description, then the cart's own (the
// branch and its address), both under the vendor's entry
export const WithCartDescription: Story = {
  args: {
    entries: [
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
            location="Home"
          />
        ),
        note: vendorNote,
        kind: 'vendor',
        about: [
          costcoAbout,
          {
            placeName: 'Costco at Home',
            heading: 'About Costco at Home',
            description: 'The Neihu branch. Park on level 2.',
            links: [
              {
                url: 'https://maps.example.com/neihu',
                kind: 'custom',
                title: 'Map',
              },
            ],
          },
        ],
        onSave: save,
      },
    ],
  },
}

// A location viewer with no note at all: only the vendor's description and
// links show, with no separator and no "you cannot change this note" line
export const ViewerDescriptionOnly: Story = {
  args: {
    canEdit: false,
    showReadOnlyNote: true,
    entries: [
      {
        key: 'location',
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
            location="Home"
          />
        ),
        kind: 'vendor',
        about: costcoAbout,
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
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
      },
      {
        key: 'vendor:vendor-costco',
        heading: (
          <NoteHeading
            target={{ kind: 'vendor', id: 'vendor-costco' }}
            name="Costco"
            location="Home"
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
        heading: <NoteHeading target={{ kind: 'location' }} location="Home" />,
        note: longNote,
        onSave: save,
      },
    ],
  },
}

// Opened from a list item (a Cooking recipe card): in the flow, so it pushes
// the list down. No dimmed page, nothing inert
export const InList: Story = {
  args: {
    placement: 'inline',
    title: 'Notes for Curry',
    entries: [
      {
        key: 'recipe:curry',
        heading: (
          <NoteHeading
            target={{ kind: 'recipe', id: 'curry' }}
            name="curry"
            location="Home"
          />
        ),
        note: locationNote,
        onSave: save,
      },
    ],
  },
}
