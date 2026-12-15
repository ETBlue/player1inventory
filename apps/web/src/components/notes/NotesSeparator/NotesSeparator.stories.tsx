import type { Meta, StoryObj } from '@storybook/react'
import { NotesSeparator } from '.'

const meta = {
  title: 'Components/Notes/NotesSeparator',
  component: NotesSeparator,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof NotesSeparator>

export default meta
type Story = StoryObj<typeof meta>

export const BetweenNotesAndDescriptions: Story = {
  render: () => (
    <section className="max-w-sm space-y-3 bg-background-surface px-4 py-3 text-sm">
      <p>Bring the big bags.</p>
      <NotesSeparator />
      <p>The Neihu branch. Park on level 2.</p>
    </section>
  ),
}
