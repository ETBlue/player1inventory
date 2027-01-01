import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { RejectedSuggestionLine } from '.'

// One line of the Rejected list of the "Missing names" page (plan PRs M2
// and M2b: a rejected AI suggestion has "Delete forever"; a rejected
// template proposal has Restore only).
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
  title: 'Components/Names & Suggestions/RejectedSuggestionLine',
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
    onDelete: fn(async () => {}),
    readOnly: false,
    busy: false,
  },
} satisfies Meta<typeof RejectedSuggestionLine>

export default meta
type Story = StoryObj<typeof meta>

// A manager: the rejected text, who sent it, when, Restore and Delete forever
export const Manager: Story = {}

// A rejected TEMPLATE proposal (plan PR M2b): from the template, who
// rejected it and when, and Restore only
export const TemplateProposal: Story = {
  args: {
    row: {
      rejection: {
        id: 'npr-costco',
        kind: 'vendor',
        targetId: 'costco',
        field: 'names',
        lang: 'tw',
        text: '好市多',
        by: 'Olive Owner',
        rejectedAt: '2026-12-11T10:00:00.000Z',
      },
      line: {
        key: 'vendor:costco:names',
        kind: 'vendor',
        rowId: 'costco',
        field: 'names',
        names: { en: 'Costco' },
        existing: 'Costco',
        missing: 'tw',
      },
    },
  },
}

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
