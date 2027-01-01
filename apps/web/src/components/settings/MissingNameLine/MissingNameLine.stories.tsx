import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { MissingNameLine } from '.'

// One line of the "Missing names" page. Fixtures stay module-local: CSF
// turns every named export into a story.
const milk = {
  key: 'item:milk:names',
  kind: 'item' as const,
  rowId: 'milk',
  field: 'names' as const,
  names: { en: 'Milk' },
  existing: 'Milk',
  missing: 'tw' as const,
  proposal: '牛奶',
  source: 'template' as const,
}

const meta = {
  title: 'Components/Names & Suggestions/MissingNameLine',
  component: MissingNameLine,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <ul className="max-w-md border border-accessory">
        <Story />
      </ul>
    ),
  ],
  args: {
    line: milk,
    value: '牛奶',
    onChange: fn(),
    onApprove: fn(),
    onReject: fn(),
    rejected: false,
    readOnly: false,
  },
} satisfies Meta<typeof MissingNameLine>

export default meta
type Story = StoryObj<typeof meta>

// A template proposal, filled in the field: Approve and Reject.
export const WithProposal: Story = {}

// A row with only a TW name and no proposal: the person types the name.
export const NoProposal: Story = {
  args: {
    line: {
      key: 'recipe:curry:names',
      kind: 'recipe',
      rowId: 'curry',
      field: 'names',
      names: { tw: '咖哩飯' },
      existing: '咖哩飯',
      missing: 'en',
    },
    value: '',
  },
}

// A unit of an item: the line names the item.
export const Unit: Story = {
  args: {
    line: {
      ...milk,
      key: 'unit:juice:packageUnitNames',
      kind: 'unit',
      rowId: 'juice',
      field: 'packageUnitNames',
      names: { en: 'bottle' },
      existing: 'bottle',
      proposal: '瓶',
      ownerNames: { en: 'Juice', tw: '果汁' },
    },
    ownerName: 'Juice',
    value: '瓶',
  },
}

// A TW unit of two rows of the unit table (罐: can, jar). Both EN names are
// proposed, each with its own Use, and the field starts empty: the person
// picks one.
export const UnitTwoProposals: Story = {
  args: {
    line: {
      key: 'unit:jam:packageUnitNames',
      kind: 'unit',
      rowId: 'jam',
      field: 'packageUnitNames',
      names: { tw: '罐' },
      existing: '罐',
      missing: 'en',
      proposal: 'can',
      moreProposals: ['jar'],
      source: 'template',
      ownerNames: { en: 'Jam', tw: '果醬' },
    },
    ownerName: 'Jam',
    value: '',
  },
}

// A vendor: the same name in both languages is a real proposal.
export const VendorSameName: Story = {
  args: {
    line: {
      ...milk,
      key: 'vendor:ikea:names',
      kind: 'vendor',
      rowId: 'ikea',
      names: { en: 'IKEA' },
      existing: 'IKEA',
      proposal: 'IKEA',
    },
    value: 'IKEA',
  },
}

// A household member: the proposal shows, with no field and no buttons.
export const ReadOnly: Story = { args: { readOnly: true } }

// After Reject: the proposal is gone and the field is empty.
export const Rejected: Story = { args: { rejected: true, value: '' } }

// Phase 2 (plan PR M2): an AI suggestion AND a template proposal, both as
// visible lines with their source. The field holds the AI text, so only the
// template line has a Use button.
export const AiAndTemplate: Story = {
  args: {
    line: { ...milk, suggestion: { id: 'sug-milk', text: '鮮奶', by: 'Bea' } },
    value: '鮮奶',
  },
}

// The person typed their own text, then a new AI suggestion arrived: the
// field keeps the typed text, the AI line is marked New, and both lines
// have a Use button (neither text is in the field)
export const NewSuggestionWhileTyping: Story = {
  args: {
    line: { ...milk, suggestion: { id: 'sug-milk', text: '鮮奶', by: 'Bea' } },
    value: '牛乳',
    newSuggestion: true,
  },
}

// An AI suggestion with the same text as the template: one proposal, both
// sources
export const AiSameAsTemplate: Story = {
  args: {
    line: { ...milk, suggestion: { id: 'sug-milk', text: '牛奶', by: 'Bea' } },
    value: '牛奶',
  },
}

// An AI suggestion only, from an account that is gone
export const AiOnlyGoneAccount: Story = {
  args: {
    line: {
      key: 'recipe:curry:names',
      kind: 'recipe',
      rowId: 'curry',
      field: 'names',
      names: { tw: '咖哩飯' },
      existing: '咖哩飯',
      missing: 'en',
      suggestion: { id: 'sug-curry', text: 'Curry rice', by: null },
    },
    value: 'Curry rice',
  },
}
