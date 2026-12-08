import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { NotesButton } from '.'

const meta = {
  title: 'Components/Notes/NotesButton',
  component: NotesButton,
  parameters: { layout: 'padded' },
  args: {
    canEdit: true,
    hasNote: false,
    isNew: false,
    expanded: false,
    controlsId: 'notes-panel',
    onClick: fn(),
  },
} satisfies Meta<typeof NotesButton>

export default meta
type Story = StoryObj<typeof meta>

// A participant with no note yet: the button shows, to add the first note.
export const NoNoteParticipant: Story = {}

// A note this device has not shown since it changed: the dot.
export const NewNote: Story = {
  args: { hasNote: true, isNew: true },
}

// A location viewer and a note: the viewer can open it.
export const ViewerWithNote: Story = {
  args: { canEdit: false, hasNote: true },
}

// The small button on a Cooking recipe card, named for the recipe.
export const RecipeCard: Story = {
  args: { size: 'sm', placeName: 'Curry', hasNote: true, isNew: true },
}
