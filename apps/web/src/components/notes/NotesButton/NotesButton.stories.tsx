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

// A participant and a note: the filled icon.
export const WithNote: Story = {
  args: { hasNote: true },
}

// A note this device has not shown since it changed: the dot.
export const NewNote: Story = {
  args: { hasNote: true, isNew: true },
}

// A location viewer and a note: the viewer can open it.
export const ViewerWithNote: Story = {
  args: { canEdit: false, hasNote: true },
}

// The small button on a Cooking recipe card with no note: the outline icon.
export const RecipeCardEmpty: Story = {
  args: { size: 'sm', placeName: 'Curry' },
}

// The small button on a Cooking recipe card, named for the recipe.
export const RecipeCard: Story = {
  args: { size: 'sm', placeName: 'Curry', hasNote: true, isNew: true },
}

// The panel lists warnings: the warning dot and "needs attention" in the name.
export const WithWarning: Story = {
  args: { hasNote: true, hasWarning: true },
}

// A new note and a warning: one dot, split in half (left "new", right warning).
export const NewNoteWithWarning: Story = {
  args: { hasNote: true, isNew: true, hasWarning: true },
}

// A warning and no note: the outline button with the warning dot only.
export const WarningNoNote: Story = {
  args: { hasWarning: true },
}

// A note, panel open: the only state that inverts the button.
export const OpenWithNote: Story = {
  args: { hasNote: true, expanded: true },
}
