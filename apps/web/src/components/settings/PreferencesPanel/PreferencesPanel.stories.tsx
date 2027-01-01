import type { Meta, StoryObj } from '@storybook/react'
import { PreferencesPanel } from '.'

// Theme and language. The same in local and cloud mode, so the stories set no
// data mode.
const meta: Meta<typeof PreferencesPanel> = {
  title: 'Components/Account & Data/PreferencesPanel',
  component: PreferencesPanel,
  parameters: {
    layout: 'padded',
  },
}

export default meta
type Story = StoryObj<typeof PreferencesPanel>

// Full width, as the mobile `/settings` accordion shows it
export const Default: Story = {}

// Compact, in the 224px column the desktop sidebar gives it
export const Compact: Story = {
  args: { compact: true },
  decorators: [
    (Story) => (
      <div className="w-56 bg-background-surface">
        <Story />
      </div>
    ),
  ],
}
