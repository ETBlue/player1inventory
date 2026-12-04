import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { LocalizedNames } from '@/types'
import {
  LocalizedNameField,
  type LocalizedNameFieldProps,
} from './LocalizedNameField'

// The field is controlled, so each story mounts it with its own state. The
// app language comes from the `locale` global (the toolbar's Language).
function Controlled(props: Omit<LocalizedNameFieldProps, 'onChange'>) {
  const [value, setValue] = useState<LocalizedNames>(props.value)
  return (
    <div className="max-w-sm">
      <LocalizedNameField {...props} value={value} onChange={setValue} />
    </div>
  )
}

const meta: Meta<typeof LocalizedNameField> = {
  title: 'Components/Shared/LocalizedNameField',
  component: LocalizedNameField,
  parameters: {
    layout: 'padded',
  },
  render: (args) => <Controlled {...args} />,
  args: {
    id: 'name',
    label: 'Name',
    inputClassName: 'capitalize',
  },
}

export default meta
type Story = StoryObj<typeof LocalizedNameField>

// TW app, a row with both names: the field shows 牛奶, the closed fold
// shows "其他語言 · Milk"
export const TwBothNames: Story = {
  globals: { locale: 'tw' },
  args: { label: '名稱', value: { en: 'Milk', tw: '牛奶' } },
}

// TW app, a row with only an EN name: the field is empty, with "Milk" as a
// grey placeholder (decision D5). It is not required: EN has a name
export const TwEnglishOnly: Story = {
  globals: { locale: 'tw' },
  args: { label: '名稱', value: { en: 'Milk' } },
}

// EN app, a row with both names
export const EnApp: Story = {
  globals: { locale: 'en' },
  args: { value: { en: 'Milk', tw: '牛奶' } },
}

// A create dialog: the app-language field only, no fold (decision D3)
export const CreateMode: Story = {
  globals: { locale: 'en' },
  args: { value: {}, fold: false, placeholder: 'e.g. Milk' },
}

// After a template pick on an edit page: the field shows the template's
// name, and a "Was" line under it shows the saved name (template fill form)
export const WithWasLine: Story = {
  globals: { locale: 'en' },
  args: { value: { en: 'Milk', tw: '牛奶' }, description: 'Was: milk' },
}

// The caller opens the fold, as after a template pick in a create dialog
// (template fill form, decision T12)
export const FoldOpenFromParent: Story = {
  globals: { locale: 'en' },
  args: { value: { en: 'Milk', tw: '牛奶' }, foldOpen: true },
}

// A bulk edit where the picked items hold different units (design
// 2026-12-05, B9): the field is empty, with the placeholder "Mixed".
export const Mixed: Story = {
  args: {
    id: 'packageUnit',
    label: 'Package Unit',
    value: {},
    required: false,
    inputClassName: '',
    mixed: true,
  },
}
