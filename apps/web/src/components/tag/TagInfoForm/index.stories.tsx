import type { Meta, StoryObj } from '@storybook/react'
import { type ReactNode, useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { Toolbar } from '@/components/shared/Toolbar'
import type { Tag, TagType } from '@/types'
import { TagColor } from '@/types'
import { TagInfoForm } from '.'

const tagTypes: TagType[] = [
  { id: 'type-1', name: 'Category', color: TagColor.blue },
  { id: 'type-2', name: 'Storage', color: TagColor.green },
]

// `parentId` is omitted, not set to `undefined`. `Tag.parentId` is optional
// and `exactOptionalPropertyTypes` rejects an explicit `undefined`.
// TagInfoForm.tsx:44 reads `tag.parentId ?? NO_PARENT`, so absent and
// `undefined` behave the same.
const baseTag: Tag = {
  id: 'tag-1',
  name: 'Dairy',
  typeId: 'type-1',
  // Demo text (notes plan PR 6); shows only with `showDescription`
  description: 'Milk, cheese and yogurt. Keep cold.',
}

const parentOptions: Array<Tag & { depth: number }> = [
  { id: 'tag-2', name: 'Refrigerated', typeId: 'type-1', depth: 0 },
  {
    id: 'tag-3',
    name: 'Cheese',
    typeId: 'type-1',
    parentId: 'tag-2',
    depth: 1,
  },
]

// Types the search text, then picks the template row
async function pickTemplate(text: string, row: string) {
  const user = userEvent.setup()
  const box = await screen.findByRole('combobox', { name: /^name$/i })
  await user.clear(box)
  await user.type(box, text)
  await user.click(await screen.findByRole('option', { name: row }))
}

const meta: Meta<typeof TagInfoForm> = {
  title: 'Components/Tag/TagInfoForm',
  component: TagInfoForm,
  args: {
    onSave: () => {},
    onDirtyChange: () => {},
  },
}
// A stand-in for the detail page's top bar (`routes/settings/household/
// tags/$id.tsx`): a title and the slot the form portals its Save into.
function WithTopBar({
  title,
  children,
}: {
  title: string
  children: (slot: HTMLElement | null) => ReactNode
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null)
  return (
    <div>
      <Toolbar>
        <h1 className="min-w-0 flex-1 truncate">{title}</h1>
        <div ref={setSlot} className="contents" />
      </Toolbar>
      <div className="p-4">{children(slot)}</div>
    </div>
  )
}

export default meta
type Story = StoryObj<typeof TagInfoForm>

export const Default: Story = {
  args: {
    tag: baseTag,
    // As on the tag's detail page
    showDescription: true,
    tagTypes,
    parentOptions: [],
  },
}

export const WithParentOptions: Story = {
  args: {
    tag: { ...baseTag, name: 'Yogurt', id: 'tag-4' },
    tagTypes,
    parentOptions,
  },
}

export const WithValidationError: Story = {
  args: {
    tag: { ...baseTag, name: '' },
    tagTypes,
    parentOptions: [],
  },
}

export const Dirty: Story = {
  args: {
    tag: { ...baseTag, name: 'Dairy (changed)' },
    tagTypes,
    parentOptions: [],
  },
}

export const Saving: Story = {
  args: {
    tag: { ...baseTag, name: 'Dairy (saving)' },
    tagTypes,
    parentOptions: [],
    isPending: true,
  },
}

export const TypeReadonly: Story = {
  args: {
    tag: baseTag,
    tagTypes,
    parentOptions: [],
    typeReadonly: true,
  },
}

// A household member (households H5 task F.5): the name is readOnly, any
// select is disabled, and there is no Save button.
export const ReadOnly: Story = {
  args: {
    tag: baseTag,
    tagTypes,
    parentOptions: [],
    readOnly: true,
  },
}

// Template fill form, task F.6: after a pick the name holds the template,
// and "Was: Cold" names the saved name
export const AfterTemplatePick: Story = {
  args: {
    tag: { ...baseTag, name: 'Cold', names: { en: 'Cold' } },
    tagTypes,
    parentOptions: [],
    templateSuggestions: true,
  },
  play: async () => {
    await pickTemplate('冷凍', 'Frozen · 冷凍')
  },
}

/**
 * On the detail page (issue #540): Save is in the top bar, an icon with the
 * name "Save" on a phone, and the form has no Save of its own. Change the
 * name to turn it on.
 */
export const InTopBar: Story = {
  args: { tag: baseTag, tagTypes, parentOptions: [] },
  render: (args) => (
    <WithTopBar title="Dairy">
      {(slot) => <TagInfoForm {...args} saveSlot={slot} />}
    </WithTopBar>
  ),
}
