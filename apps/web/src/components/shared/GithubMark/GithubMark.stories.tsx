import type { Meta, StoryObj } from '@storybook/react'
import { GithubMark } from '.'

const meta = {
  title: 'Components/Shared/GithubMark',
  component: GithubMark,
  parameters: {
    layout: 'centered',
  },
} satisfies Meta<typeof GithubMark>

export default meta
type Story = StoryObj<typeof meta>

// The size the welcome screen uses (h-5 w-5).
export const Default: Story = {
  args: { className: 'h-5 w-5' },
}

// It follows the text colour, as on the welcome screen link.
export const MutedText: Story = {
  args: { className: 'h-5 w-5' },
  render: (args) => (
    <span className="text-foreground-muted">
      <GithubMark {...args} />
    </span>
  ),
}

export const Large: Story = {
  args: { size: 48 },
}

// Inside a link with its own label, the way callers use it.
export const InLabelledLink: Story = {
  args: { className: 'h-5 w-5' },
  render: (args) => (
    <a href="https://github.com/ETBlue/player1inventory" aria-label="GitHub">
      <GithubMark {...args} />
    </a>
  ),
}
