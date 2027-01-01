import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { newLocationParents } from '@/lib/locationMove'
import { TemplatePackSettings } from './TemplatePackSettings'

// A household with two trees: Car (an organizer there) and Office (the
// person is not an organizer of Office in cloud)
const ROWS = [
  { id: 'home', name: 'My Home', order: 0, parentId: null },
  { id: 'car', name: 'Car', order: 1, parentId: null },
  { id: 'trunk', name: 'Trunk box', order: 2, parentId: 'car' },
  { id: 'office', name: 'Office', order: 3, parentId: null },
]
const parentsOf = (isOrganizerAt?: (top: string) => boolean) =>
  newLocationParents(ROWS, 4, isOrganizerAt)

const meta = {
  title: 'Components/Template/TemplatePackSettings',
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
      parentId: null,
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
      parentId: null,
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
      parentId: null,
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

/** A go bag with the optional "Parent location" field (sub-locations plan
 *  W4): cloud, where the person is not an organizer of Office */
export const GoBagWithParent: Story = {
  args: {
    initial: {
      pack: 'go-bag',
      where: 'new',
      parentId: null,
      locationName: 'Go bag',
      people: 1,
      days: 7,
      bottleLitres: 2,
      care: [],
    },
    parentTargets: parentsOf((top) => top !== 'office'),
    maxDepth: 4,
  },
}

/** The home stockpile: two choices, and the Parent field for a new location */
export const HomeStockpileWithParent: Story = {
  args: {
    initial: {
      pack: 'home-stockpile',
      where: 'new',
      parentId: null,
      locationName: 'Emergency stockpile',
      people: 4,
      days: 7,
      bottleLitres: 2,
      care: [],
    },
    activeLocationName: 'My Home',
    parentTargets: parentsOf(),
    maxDepth: 4,
  },
}
