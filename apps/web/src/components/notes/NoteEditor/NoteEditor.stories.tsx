import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { longNote } from '@/test/noteFixtures'
import { NoteEditor } from '.'

const meta = {
  title: 'Components/Notes/NoteEditor',
  component: NoteEditor,
  parameters: { layout: 'padded' },
  args: {
    label: 'Add a note',
    initialText: '',
    onSave: fn(async () => {}),
    onCancel: fn(),
  },
} satisfies Meta<typeof NoteEditor>

export default meta
type Story = StoryObj<typeof meta>

export const Empty: Story = {}

export const Editing: Story = {
  args: { label: 'Edit note', initialText: 'Bring the big bags.' },
}

// At the limit: the counter reads 1000 / 1000 and speaks
export const AtTheLimit: Story = {
  args: { label: 'Edit note', initialText: longNote.text },
}

// Another person changed the note while this one was typing (design L9)
export const NoteChanged: Story = {
  args: {
    label: 'Edit note',
    initialText: 'My draft text',
    error: 'Someone changed this note. Check it and save again.',
  },
}
