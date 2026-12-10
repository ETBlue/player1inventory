import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { SearchInput } from '.'

const meta = {
  title: 'Components/Shared/SearchInput',
  component: SearchInput,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof SearchInput>

export default meta
type Story = StoryObj<typeof meta>

// The real field, holding its text the way a page does (the page keeps the
// committed text; the field keeps its draft while an IME composes)
function SearchRow({ initial }: { initial: string }) {
  const [value, setValue] = useState(initial)
  return (
    <div className="flex items-center gap-2 border border-accessory-default px-3">
      <SearchInput
        label="Search items..."
        value={value}
        onValueChange={setValue}
      />
    </div>
  )
}

// No text: no × button. Escape here is left for the page
export const Empty: Story = {
  args: { label: 'Search items...', value: '', onValueChange: () => {} },
  render: () => <SearchRow initial="" />,
}

// With text: the × button shows. Escape clears the text first
export const WithText: Story = {
  args: { label: 'Search items...', value: 'milk', onValueChange: () => {} },
  render: () => <SearchRow initial="milk" />,
}
