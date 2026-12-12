import type { Meta, StoryObj } from '@storybook/react'
import { TemplateProgress } from './TemplateProgress'

const meta: Meta<typeof TemplateProgress> = {
  title: 'Components/Template/TemplateProgress',
  component: TemplateProgress,
  parameters: { layout: 'fullscreen' },
  args: {
    done: 3,
    total: 6,
    onGoToPantry: () => {},
    onGoToStores: () => {},
  },
}

export default meta
type Story = StoryObj<typeof TemplateProgress>

/** The writes run: half done */
export const Running: Story = {}

/** Finished: the summary and the two links */
export const Done: Story = {
  args: {
    done: 6,
    total: 6,
    result: { items: 12, vendors: 2, vendorLinks: 1 },
  },
}
