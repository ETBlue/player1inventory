import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { TemplatePackSettings } from './TemplatePackSettings'

const meta = {
  title: 'Template/TemplatePackSettings',
  component: TemplatePackSettings,
  args: { onBack: fn(), onNext: fn() },
} satisfies Meta<typeof TemplatePackSettings>

export default meta
type Story = StoryObj<typeof meta>

/** A go bag: always a new location; people and "Also for" */
export const GoBag: Story = {
  args: {
    initial: {
      pack: 'go-bag',
      where: 'new',
      locationName: 'Go bag',
      people: 1,
      days: 7,
      bottleLitres: 2,
      care: [],
    },
  },
}

/** The home stockpile: a new location or the active one, days, bottle size */
export const HomeStockpile: Story = {
  args: {
    initial: {
      pack: 'home-stockpile',
      where: 'new',
      locationName: 'Emergency stockpile',
      people: 4,
      days: 7,
      bottleLitres: 2,
      care: [],
    },
    activeLocationName: 'My Home',
  },
}

/** The typed name is a location the household has: the items go there */
export const ExistingName: Story = {
  args: {
    initial: {
      pack: 'go-bag',
      where: 'new',
      locationName: 'Go bag',
      people: 1,
      days: 7,
      bottleLitres: 2,
      care: ['pet'],
    },
    existingLocationName: (name: string) =>
      name.trim().toLowerCase() === 'go bag' ? 'Go bag' : undefined,
  },
}
