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

// Worship goods and a household item, with a supermarket, a drugstore and
// 小北百貨 picked: each kind lists only its own stores
const noStores: HouseholdCatalog = { ...household, vendors: [] }
const worship = planTemplateAdd(
  template,
  noStores,
  {
    itemKeys: ['joss-paper', 'dish-soap'],
    vendorKeys: ['px-mart', 'poya', 'showba'],
    language: 'en',
  },
  makeId,
)

// Pet goods and a household item, with a supermarket, a drugstore, a
// home-goods store, Costco and a pet store picked: pet goods skip the
// drugstore and the home-goods store (baby, kids and pets batch)
const pets = planTemplateAdd(
  template,
  noStores,
  {
    itemKeys: ['cat-litter-tofu', 'dish-soap'],
    vendorKeys: ['px-mart', 'poya', 'ikea', 'costco', 'petpark'],
    language: 'en',
  },
  makeId,
)

// A medicine and a medical supply, with a supermarket, a drugstore and a
// pharmacy picked: only the pharmacy gets the medicine (medicine, drinks and
// kitchen batch)
const medicines = planTemplateAdd(
  template,
  noStores,
  {
    itemKeys: ['cold-medicine', 'plasters'],
    vendorKeys: ['px-mart', 'poya', 'great-tree'],
    language: 'en',
  },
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

/** Worship goods: supermarkets, hypermarkets and 小北百貨, not drugstores */
export const WorshipGoods: Story = {
  args: { plan: worship, household: noStores, stockLocationName: undefined },
}

/** Pet goods: pet stores, supermarkets, hypermarkets and warehouse stores only */
export const PetSupplies: Story = {
  args: { plan: pets, household: noStores, stockLocationName: undefined },
}

/** Medicines: pharmacies only; medical supplies also drugstores and supermarkets */
export const Medicines: Story = {
  args: { plan: medicines, household: noStores, stockLocationName: undefined },
}

// Emergency packs (plan PR T4). The household has a flashlight already.
const packHousehold: HouseholdCatalog = {
  ...noStores,
  items: [{ id: 'h-flashlight', names: { en: 'Flashlight', tw: '手電筒' } }],
}
const goBagPlan = planTemplateAdd(
  template,
  packHousehold,
  {
    itemKeys: [],
    packItemKeys: [
      'drinking-water-small',
      'canned-food',
      'flashlight',
      'whistle',
    ],
    vendorKeys: [],
    newLocationName: 'Go bag',
    pack: { pack: 'go-bag', people: 3, days: 7, care: [], bottleLitres: 2 },
    language: 'en',
  },
  makeId,
)
const homePlan = planTemplateAdd(
  template,
  packHousehold,
  {
    itemKeys: [],
    packItemKeys: ['drinking-water-large', 'canned-food', 'flashlight'],
    vendorKeys: [],
    packAt: 'loc-home',
    pack: {
      pack: 'home-stockpile',
      people: 4,
      days: 7,
      care: [],
      bottleLitres: 2,
    },
    language: 'en',
  },
  makeId,
)

/** A go bag for 3 people into a new location: the targets and their rules */
export const GoBagPack: Story = {
  args: {
    plan: goBagPlan,
    household: packHousehold,
    packLocationName: 'Go bag',
    pack: 'go-bag',
    people: 3,
    sourceNames: template.emergencySources,
  },
}

/** The home stockpile for 4 people for 7 days, at the active location */
export const HomeStockpilePack: Story = {
  args: {
    plan: homePlan,
    household: packHousehold,
    packLocationName: 'My Home',
    pack: 'home-stockpile',
    people: 4,
    sourceNames: template.emergencySources,
  },
}

const picksAndPackPlan = planTemplateAdd(
  template,
  packHousehold,
  {
    itemKeys: ['rice', 'eggs'],
    packItemKeys: ['drinking-water-small', 'flashlight'],
    vendorKeys: [],
    stockAt: 'loc-home',
    newLocationName: 'Go bag',
    pack: { pack: 'go-bag', people: 2, days: 7, care: [], bottleLitres: 2 },
    language: 'en',
  },
  makeId,
)

/** Items picked in Items (stocked at My Home) and a go bag (at its new location) */
export const PicksAndGoBag: Story = {
  args: {
    plan: picksAndPackPlan,
    household: packHousehold,
    stockLocationName: 'My Home',
    packLocationName: 'Go bag',
    pack: 'go-bag',
    people: 2,
    sourceNames: template.emergencySources,
  },
}

const goBagInsidePlan = planTemplateAdd(
  template,
  packHousehold,
  {
    itemKeys: [],
    packItemKeys: ['drinking-water-small', 'flashlight'],
    vendorKeys: [],
    newLocationName: 'Go bag',
    newLocationParentId: 'loc-car',
    newLocationParentName: 'Car',
    pack: { pack: 'go-bag', people: 1, days: 7, care: [], bottleLitres: 2 },
    language: 'en',
  },
  makeId,
)

/** A go bag into a new sub-location of Car (sub-locations plan W4.1) */
export const GoBagInside: Story = {
  args: {
    plan: goBagInsidePlan,
    household: packHousehold,
    packLocationName: 'Go bag',
    pack: 'go-bag',
    people: 1,
    sourceNames: template.emergencySources,
  },
}
