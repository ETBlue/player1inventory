import type { Meta, StoryObj } from '@storybook/react'
import { LanguageCard } from '.'

const meta: Meta<typeof LanguageCard> = {
  title: 'Components/Account & Data/LanguageCard',
  component: LanguageCard,
  parameters: {
    layout: 'padded',
  },
}

export default meta
type Story = StoryObj<typeof LanguageCard>

/** Auto, English and 台灣華語 as one group of buttons. */
export const Default: Story = {}

/** The 224px desktop sidebar. */
export const Compact: Story = {
  args: { compact: true },
  decorators: [
    (Story) => (
      <div className="w-56">
        <Story />
      </div>
    ),
  ],
}
