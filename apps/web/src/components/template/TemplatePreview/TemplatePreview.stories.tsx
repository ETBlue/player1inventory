import type { Meta, StoryObj } from '@storybook/react'
import * as template from '@/data/template'
import { type HouseholdCatalog, planTemplateAdd } from '@/lib/addFromTemplate'
import { TemplatePreview } from './TemplatePreview'

// Demo household: its own "PX Mart" with no links, and a category tag
// "‼️Produce" under its own type "Usage"
const household: HouseholdCatalog = {
  items: [{ id: 'h-milk', names: { en: 'Milk', tw: '牛奶' } }],
  tags: [{ id: 'h-produce', names: { en: '‼️Produce' }, typeId: 'h-usage' }],
  tagTypes: [{ id: 'h-usage', names: { en: 'Usage' } }],
  vendors: [{ id: 'h-px', names: { en: 'PX Mart' }, links: [] }],
}

let n = 0
const makeId = () => `story-${++n}`

const plan = planTemplateAdd(
  template,
  household,
  {
    itemKeys: ['milk', 'rice', 'eggs', 'toothpaste'],
    vendorKeys: ['px-mart', 'costco', 'poya'],
    stockAt: 'loc-home',
    language: 'en',
  },
  makeId,
)

const nothing = planTemplateAdd(
  template,
  household,
  { itemKeys: ['milk'], vendorKeys: [], language: 'en' },
  makeId,
)

const meta: Meta<typeof TemplatePreview> = {
  title: 'Components/Template/TemplatePreview',
  component: TemplatePreview,
  parameters: { layout: 'fullscreen' },
  args: {
    plan,
    household,
    stockLocationName: 'My Home',
    onBack: () => {},
    onAdd: () => {},
  },
}

export default meta
type Story = StoryObj<typeof TemplatePreview>

/** New items, matched rows, a store that gets the template links, stock */
export const Default: Story = {}

/** The box was off: catalog only */
export const CatalogOnly: Story = {
  args: {
    plan: planTemplateAdd(
      template,
      household,
      { itemKeys: ['rice'], vendorKeys: ['px-mart'], language: 'en' },
      makeId,
    ),
  },
}

/** Everything picked is in the household already: Add is off */
export const NothingToAdd: Story = { args: { plan: nothing } }

/** A write failed: the error line, and Add can be pressed again */
export const AddFailed: Story = { args: { error: true } }

// Only nutrient choices (plan PR N3b): nothing new, but Add stays on
export const OnlyNutrientChoices: Story = {
  args: { plan: nothing, nutrients: { accepted: 2, declined: 1 } },
}
