import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { TemplatePackSummary } from './TemplatePackSummary'

const meta = {
  title: 'Components/Template/TemplatePackSummary',
  component: TemplatePackSummary,
  args: { onChange: fn(), onStop: fn(), onEditItems: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TemplatePackSummary>

export default meta
type Story = StoryObj<typeof meta>

/** A go bag for one person, into a new location */
export const GoBag: Story = {
  args: {
    pack: 'go-bag',
    people: 1,
    location: { name: 'Go bag', isNew: true },
    pickedCount: 18,
    totalCount: 20,
  },
}

/** The home stockpile for four people, at the active location */
export const HomeAtActiveLocation: Story = {
  args: {
    pack: 'home-stockpile',
    people: 4,
    days: 7,
    location: { name: 'My Home', isNew: false },
    pickedCount: 52,
    totalCount: 52,
  },
}

/** A go bag into a new sub-location of Car (sub-locations plan W4.1) */
export const GoBagInside: Story = {
  args: {
    pack: 'go-bag',
    people: 2,
    location: { name: 'Go bag', isNew: true, parentName: 'Car' },
    pickedCount: 20,
    totalCount: 20,
  },
}
