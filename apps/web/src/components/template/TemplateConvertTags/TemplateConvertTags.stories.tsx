import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { TemplateConvertTags } from './TemplateConvertTags'

const TYPES = [
  { id: 'type-category', label: 'Category' },
  { id: 'type-composition', label: 'Composition' },
  { id: 'type-storage', label: 'Storage' },
]

const meta = {
  title: 'Components/Template/TemplateConvertTags',
  component: TemplateConvertTags,
  args: {
    typeOptions: TYPES,
    typeId: 'type-composition',
    tagCount: 17,
    matchCount: 13,
    onTypeChange: fn(),
    onReview: fn(),
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TemplateConvertTags>

export default meta
type Story = StoryObj<typeof meta>

/** The household has a type named Composition, and most tags match */
export const Found: Story = {}

/** No type is named Composition: the person picks one */
export const NoTypeFound: Story = {
  args: { typeId: undefined, tagCount: 0, matchCount: 0 },
}

/** Run again: only the kept tags are left, and none matches */
export const NothingLeft: Story = {
  args: { tagCount: 3, matchCount: 0 },
}

/** The household has no tag types: nothing shows */
export const NoTagTypes: Story = {
  args: { typeOptions: [], typeId: undefined, tagCount: 0, matchCount: 0 },
}
