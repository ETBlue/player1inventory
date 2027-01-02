import type { Meta, StoryObj } from '@storybook/react'
import { NameProposalOption } from './NameProposals'

// One option of the name proposals dropdown (catalog templates plan PR
// M2c). The dropdown itself is shown on `LocalizedNameField`'s stories
// (`TwEmptyWithProposals`, `FoldInputWithProposal`).
const meta: Meta<typeof NameProposalOption> = {
  title: 'Components/Names & Suggestions/NameProposalOption',
  component: NameProposalOption,
  parameters: { layout: 'padded' },
  args: { textClassName: 'capitalize' },
}

export default meta
type Story = StoryObj<typeof NameProposalOption>

// An AI suggestion sent by Bea's agent
export const Ai: Story = {
  args: {
    proposal: { source: 'ai', text: '鮮奶', by: 'Bea', suggestionKey: 's:1' },
  },
}

// An AI suggestion from an account that is gone: "AI" alone
export const AiGoneAccount: Story = {
  args: {
    proposal: { source: 'ai', text: 'Curry rice', by: null },
  },
}

// The template proposal
export const Template: Story = {
  args: { proposal: { source: 'template', text: '牛奶' } },
}

// The AI text and the template text are the same: one option, both sources
export const Both: Story = {
  args: {
    proposal: { source: 'both', text: '牛奶', by: 'Bea', suggestionKey: 's:2' },
  },
}

// An AI suggestion that arrived after the person typed in the field
export const NewAi: Story = {
  args: {
    proposal: { source: 'ai', text: '鮮奶', by: 'Bea', suggestionKey: 's:3' },
    isNew: true,
  },
}
