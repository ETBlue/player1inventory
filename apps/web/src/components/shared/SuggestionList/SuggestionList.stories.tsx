import type { Meta, StoryObj } from '@storybook/react'
import { Input } from '@/components/ui/input'
import { SuggestionList } from './SuggestionList'

// The shared list under a field. The unit list (`UnitSuggestions`) and the
// template list (`TemplateSuggestions`) both use it, through
// `useSuggestionCombobox`; their stories show it on a real field. Here it is
// open on its own, with the second row highlighted.
const rows = ['bottle · 瓶', 'box · 盒', 'bag · 袋']

function ListHarness({ activeIndex }: { activeIndex: number }) {
  return (
    <div className="max-w-sm p-4 pb-40">
      <Input aria-label="Unit" defaultValue="b" aria-controls="story-list" />
      <SuggestionList
        id="story-list"
        label="Suggested units"
        rows={rows}
        rowKey={(row) => row}
        renderRow={(row) => row}
        activeIndex={activeIndex}
        onPick={() => {}}
        onHover={() => {}}
        onClose={() => {}}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Shared/SuggestionList',
  component: ListHarness,
} satisfies Meta<typeof ListHarness>

export default meta
type Story = StoryObj<typeof meta>

export const Open: Story = { args: { activeIndex: -1 } }

export const SecondRowHighlighted: Story = { args: { activeIndex: 1 } }
