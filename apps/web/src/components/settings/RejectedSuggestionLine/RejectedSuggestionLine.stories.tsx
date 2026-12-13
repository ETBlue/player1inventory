import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { RejectedSuggestionLine } from '.'

// One line of the Rejected list of the "Missing names" page (plan PR M2).
// Fixtures stay module-local: CSF turns every named export into a story.
const milkRow = {
  suggestion: {
    id: 'rej-milk',
    kind: 'item',
    targetId: 'milk',
    field: 'names' as const,
    lang: 'tw',
    text: '鮮奶',
    by: 'Bea Member',
    createdAt: '2026-12-09T08:00:00.000Z',
    rejectedAt: '2026-12-10T09:00:00.000Z',
  },
  line: {
    key: 'item:milk:names',
    kind: 'item' as const,
    rowId: 'milk',
    field: 'names' as const,
    names: { en: 'Milk' },
    existing: 'Milk',
    missing: 'tw' as const,
  },
}

const meta = {
  title: 'Components/Settings/RejectedSuggestionLine',
  component: RejectedSuggestionLine,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <ul className="max-w-md border border-accessory">
        <Story />
      </ul>
    ),
  ],
  args: {
    row: milkRow,
    onRestore: fn(),
    readOnly: false,
    busy: false,
  },
} satisfies Meta<typeof RejectedSuggestionLine>

export default meta
type Story = StoryObj<typeof meta>

// A manager: the rejected text, who sent it, when, and Restore
export const Manager: Story = {}

// A household member: no Restore
export const ReadOnly: Story = { args: { readOnly: true } }

// A unit of an item, sent by an account that is gone
export const UnitFromGoneAccount: Story = {
  args: {
    row: {
      suggestion: {
        ...milkRow.suggestion,
        id: 'rej-bottle',
        field: 'packageUnitNames',
        text: '罐',
        by: null,
      },
      line: {
        ...milkRow.line,
        key: 'unit:juice:packageUnitNames',
        kind: 'unit',
        rowId: 'juice',
        field: 'packageUnitNames',
        names: { en: 'bottle' },
        existing: 'bottle',
        ownerNames: { en: 'Juice', tw: '果汁' },
      },
    },
    ownerName: 'Juice',
  },
}
