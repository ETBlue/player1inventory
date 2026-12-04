import type { Meta, StoryObj } from '@storybook/react'
import { screen, userEvent } from 'storybook/test'
import type { TagType } from '@/types'
import { TagColor } from '@/types'
import { TagTypeInfoForm } from '.'

const baseTagType: TagType = {
  id: 'type-1',
  name: 'Category',
  color: TagColor.blue,
}

// Types the search text, then picks the template row
async function pickTemplate(text: string, row: string) {
  const user = userEvent.setup()
  const box = await screen.findByRole('combobox', { name: /^name$/i })
  await user.clear(box)
  await user.type(box, text)
  await user.click(await screen.findByRole('option', { name: row }))
}

const meta: Meta<typeof TagTypeInfoForm> = {
  title: 'Components/Tag/TagTypeInfoForm',
  component: TagTypeInfoForm,
  args: {
    onSave: () => {},
    onDirtyChange: () => {},
  },
}
export default meta
type Story = StoryObj<typeof TagTypeInfoForm>

export const CreateMode: Story = {
  args: {
    // No tagType — create mode, blank form
  },
}

export const EditMode: Story = {
  args: {
    tagType: baseTagType,
  },
}

export const WithValidationError: Story = {
  args: {
    tagType: { ...baseTagType, name: '' },
  },
}

export const Dirty: Story = {
  args: {
    tagType: { ...baseTagType, name: 'Category (changed)' },
  },
}

export const Saving: Story = {
  args: {
    tagType: { ...baseTagType, name: 'Category (saving)' },
    isPending: true,
  },
}

// Template fill form, task F.6: an edit after a pick, with "Was: Category"
export const AfterTemplatePick: Story = {
  args: {
    tagType: baseTagType,
    templateSuggestions: true,
  },
  play: async () => {
    await pickTemplate('保存', 'Preservation · 保存方式')
  },
}

// Create mode after a pick: the fold turned on and opened (T12), no line
export const CreateAfterTemplatePick: Story = {
  args: {
    templateSuggestions: true,
  },
  play: async () => {
    await pickTemplate('保存', 'Preservation · 保存方式')
  },
}
