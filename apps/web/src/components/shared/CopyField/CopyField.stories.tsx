import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { CopyField } from '.'

// Demo data only: never a real token.
const DEMO_TOKEN = 'p1i_pat_DEMOonlyNotARealToken0000000000000000000'

const meta = {
  title: 'Components/Shared/CopyField',
  component: CopyField,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: { onCopied: fn() },
} satisfies Meta<typeof CopyField>

export default meta
type Story = StoryObj<typeof meta>

/** A secret: hidden at first, with Show and Copy joined to the field. */
export const Secret: Story = {
  args: {
    label: 'Your token',
    value: DEMO_TOKEN,
    maskedValue: '••••••••',
    copyLabel: 'Copy token',
    showLabel: 'Show token',
  },
}

/** Not a secret: Copy only. */
export const Plain: Story = {
  args: {
    label: 'Server URL',
    value: 'https://api.example.com/mcp',
    copyLabel: 'Copy server URL',
  },
}

/** A long one-line value with a help line: the field scrolls sideways. */
export const LongWithHelp: Story = {
  args: {
    label: 'Claude Code command',
    value: `claude mcp add --transport http p1i https://api.example.com/mcp --header "Authorization: Bearer ${DEMO_TOKEN}"`,
    maskedValue:
      'claude mcp add --transport http p1i https://api.example.com/mcp --header "Authorization: Bearer ••••••••"',
    copyLabel: 'Copy command',
    showLabel: 'Show command',
    description: 'Paste it in a terminal to add this server to Claude Code.',
  },
}

/** After a copy: the status line under the row. */
export const Copied: Story = {
  args: { ...Plain.args, status: 'Server URL copied.' } as Story['args'],
}
