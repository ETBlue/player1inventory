import type { Meta, StoryObj } from '@storybook/react'
import { TagColor } from '@/types'
import { EditTagTypeDialog } from '.'

const meta: Meta<typeof EditTagTypeDialog> = {
  title: 'Components/Tag/EditTagTypeDialog',
  component: EditTagTypeDialog,
}

export default meta
type Story = StoryObj<typeof EditTagTypeDialog>

export const Default: Story = {
  render: () => (
    <EditTagTypeDialog
      tagType={{
        id: '1',
        name: 'Category',
        color: TagColor.blue,
      }}
      onSave={(data) => console.log('Save:', data)}
      onClose={() => {}}
    />
  ),
}

export const WithValidationError: Story = {
  render: () => (
    <EditTagTypeDialog
      tagType={{
        id: '2',
        name: '',
        color: TagColor.green,
      }}
      onSave={(data) => console.log('Save:', data)}
      onClose={() => {}}
    />
  ),
}

/**
 * A household member opens a tag type with View (design guide, *Read only,
 * never hidden*, 2026-12-09): every field read only, the full description,
 * the note, and a lone Done.
 */
export const ReadOnly: Story = {
  render: () => (
    <EditTagTypeDialog
      tagType={{
        id: '3',
        name: 'Storage',
        color: TagColor.blue,
        description:
          'Where the item is kept at home. Cold things go in the fridge on the left, frozen things in the big freezer under the stairs.',
      }}
      onSave={(data) => console.log('Save:', data)}
      onClose={() => {}}
      readOnly
    />
  ),
}
