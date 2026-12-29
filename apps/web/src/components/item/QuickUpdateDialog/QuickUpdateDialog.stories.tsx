import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import type React from 'react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { Button } from '@/components/ui/button'
import {
  type ItemSettingsPlan,
  planItemSettingsChange,
  type StockSettingsValues,
} from '@/lib/itemSettingsChange'
import {
  EDITABLE_SETTINGS,
  READ_ONLY_SETTINGS,
} from '@/test/quickUpdateSettings'
import type { PantryItem } from '@/types'
import {
  mockDualUnitItem,
  mockItem,
} from '../ItemCard/ItemCard.stories.fixtures'
import { QuickUpdateDialog } from '.'

const queryClient = new QueryClient()

const withQueryClient: Decorator = (Story) => (
  <QueryClientProvider client={queryClient}>
    <Story />
  </QueryClientProvider>
)

const meta: Meta<typeof QuickUpdateDialog> = {
  title: 'Components/Item/QuickUpdateDialog',
  component: QuickUpdateDialog,
  decorators: [withQueryClient],
  args: {
    onSubmit: async () => {},
    onClose: () => {},
    settingsAccess: EDITABLE_SETTINGS,
  },
}

export default meta
type Story = StoryObj<typeof QuickUpdateDialog>

export const Default: Story = {
  name: 'Default — Single Unit',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 2,
      unpackedQuantity: 0,
    },
    isOpen: true,
  },
}

export const DualUnit: Story = {
  name: 'Dual Unit — Shows Open Package',
  args: {
    item: mockDualUnitItem,
    isOpen: true,
  },
}

export const AtZero: Story = {
  name: 'At Zero',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 0,
      unpackedQuantity: 0,
    },
    isOpen: true,
  },
}

export const FullStock: Story = {
  name: 'Full Stock',
  args: {
    item: {
      ...mockItem,
      packedQuantity: mockItem.targetQuantity,
      unpackedQuantity: 0,
    },
    isOpen: true,
  },
}

export const WithUnpacked: Story = {
  name: 'With Unpacked — Pack Button Enabled',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 1,
      unpackedQuantity: 2,
    },
    isOpen: true,
  },
}

export const Inactive: Story = {
  name: 'Inactive — Target 0',
  args: {
    item: {
      ...mockItem,
      targetQuantity: 0,
      refillThreshold: 0,
      packedQuantity: 1,
      unpackedQuantity: 0,
    },
    isOpen: true,
  },
}

// Turned off here with the "Active here" switch, but it keeps its target:
// the switch is off and the bar is grey, while Target still reads 2.
export const InactiveWithTarget: Story = {
  name: 'Inactive here — switch off, target kept',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 1,
      unpackedQuantity: 0,
      isActive: false,
    },
    isOpen: true,
  },
}

export const NearRefillThreshold: Story = {
  name: 'Near Refill Threshold — Fractional Steps',
  args: {
    // Measurement item with consumeAmount 0.25: the Target and Refill steppers
    // move in fractions of a litre, not whole bottles.
    item: {
      ...mockDualUnitItem,
      packedQuantity: 0,
      unpackedQuantity: 0.5,
    },
    isOpen: true,
  },
}

export const WithExpirationDate: Story = {
  name: 'Date Mode — Expires On Field',
  args: {
    // expirationMode: 'date' is the only thing that renders the "Expires on"
    // row. It sits in the same grid as every other row, third — after
    // Packed and Unpacked, above the progress bar — see the item detail
    // Stock tab's identical gate in ItemForm.
    item: {
      ...mockItem,
      packedQuantity: 2,
      unpackedQuantity: 0,
      expirationMode: 'date',
      dueDate: new Date('2026-09-15'),
    },
    isOpen: true,
  },
}

// A non-consumable item (cups): the stock row draws one square per piece,
// like the item's pantry card, and there are no opened packs.
export const NotConsumable: Story = {
  name: 'Not consumable — one square per piece',
  args: {
    item: {
      ...mockItem,
      name: 'cups',
      packageUnit: 'cup',
      consumable: false,
      packedQuantity: 3,
      unpackedQuantity: 0,
      targetQuantity: 5,
      refillThreshold: 2,
    },
    isOpen: true,
  },
}

// Opens the folded Stock settings section, the way a person does.
const openSettings = async () => {
  await userEvent.click(
    await screen.findByRole('button', {
      name: 'Stock settings (applies to every location)',
    }),
  )
}

// The Stock settings section opened: Consumable, Package Unit and Amount per
// Consume, with the step buttons. A person who may change them.
export const SettingsOpen: Story = {
  name: 'Stock settings — open',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 2,
      unpackedQuantity: 0,
    },
    isOpen: true,
  },
  play: openSettings,
}

// A household member: the three fields are read only, with the note.
export const SettingsReadOnly: Story = {
  name: 'Stock settings — read only (member)',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 2,
      unpackedQuantity: 0,
    },
    isOpen: true,
    settingsAccess: READ_ONLY_SETTINGS,
  },
  play: openSettings,
}

// Milk tracked in ml, 500 ml per bottle, stocked in the Kitchen (the
// active location) and in my Garage. For the two stories below.
const MILK_IN_ML: PantryItem = {
  ...mockItem,
  id: 'milk',
  name: 'Milk',
  packageUnit: 'bottle',
  measurementUnit: 'ml',
  amountPerPackage: 500,
  targetUnit: 'measurement',
  locationId: 'loc-kitchen',
  consumeAmount: 100,
  targetQuantity: 1000,
  refillThreshold: 500,
  packedQuantity: 2,
  unpackedQuantity: 250,
}

// The real plan builder for Milk, so the confirm shows the real converted
// amounts (no second copy of the rule in a story).
const MILK_SETTINGS = {
  ...EDITABLE_SETTINGS,
  plan: (next: StockSettingsValues) =>
    planItemSettingsChange({
      item: MILK_IN_ML,
      next,
      recipes: [],
      stocks: [
        {
          locationId: 'loc-kitchen',
          unpackedQuantity: 250,
          targetQuantity: 1000,
          refillThreshold: 500,
        },
        {
          locationId: 'loc-garage',
          unpackedQuantity: 100,
          targetQuantity: 1500,
          refillThreshold: 400,
        },
      ],
      locations: [
        { id: 'loc-kitchen', name: 'Kitchen' },
        { id: 'loc-garage', name: 'my Garage' },
      ],
      language: 'en',
    }),
}

// Settings open on a phone (owner request 2026-12-04, decision Q1): the
// dialog body scrolls, and Cancel and Update stay at the bottom. The
// Advanced Stock Settings show under the Stock settings fields (since
// 2026-12-06 they do not fold on their own). Both headings say the settings
// apply to every location (since 2026-12-06).
export const SettingsOpenOnPhone: Story = {
  name: 'Stock settings — open on a phone',
  globals: { viewport: { value: 'mobile1', isRotated: false } },
  args: {
    item: MILK_IN_ML,
    isOpen: true,
    settingsAccess: { ...EDITABLE_SETTINGS, scope: 'household' },
  },
  play: openSettings,
}

// An item tracked in ml can be made not consumable here (decisions Q3,
// Q4): the dialog moves it to whole bottles, and Update shows the converted
// amounts of every location before anything is saved.
export const MeasurementNotConsumable: Story = {
  name: 'Stock settings — measurement item, Consumable off',
  args: {
    item: MILK_IN_ML,
    isOpen: true,
    settingsAccess: MILK_SETTINGS,
  },
  play: async () => {
    await openSettings()
    await userEvent.click(
      await screen.findByRole('switch', { name: 'Consumable' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Update' }))
  },
}

// Opens the section, types a new package unit and presses Update: the
// confirm opens on top (plan task Q.7).
const openConfirmWithNewPackageUnit = async () => {
  await openSettings()
  const field = await screen.findByLabelText('Package Unit')
  await userEvent.clear(field)
  await userEvent.type(field, 'bottle')
  await userEvent.click(screen.getByRole('button', { name: 'Update' }))
}

// "Change settings for all locations?" after a package unit change: the
// settings are shared by every location. Nothing else is rewritten, so the
// confirm has only its sentence. Household wording (cloud).
export const ConfirmOpen: Story = {
  name: 'Stock settings — confirm',
  args: {
    item: {
      ...mockItem,
      packedQuantity: 2,
      unpackedQuantity: 0,
    },
    isOpen: true,
    settingsAccess: { ...EDITABLE_SETTINGS, scope: 'household' },
  },
  play: openConfirmWithNewPackageUnit,
}

// The plan of turning Consumable off, for the story below: the item leaves
// two recipes, and two locations are rounded up to whole packs.
const NON_CONSUMABLE_PLAN: ItemSettingsPlan = {
  adjustments: [],
  conversions: [
    {
      locationId: 'loc-kitchen',
      locationName: 'Kitchen',
      before: {
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 1.5,
      },
      after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
    },
    {
      locationId: 'loc-garage',
      locationName: 'my Garage',
      before: {
        unpackedQuantity: 0.5,
        targetQuantity: 3.5,
        refillThreshold: 0.5,
      },
      after: { unpackedQuantity: 0, targetQuantity: 4, refillThreshold: 1 },
    },
  ],
  toNonConsumable: true,
  removedFromRecipes: 2,
}

// Turns Consumable off and presses Update, so the confirm opens.
async function turnConsumableOffAndUpdate() {
  await openSettings()
  await userEvent.click(
    await screen.findByRole('switch', { name: 'Consumable' }),
  )
  await userEvent.click(screen.getByRole('button', { name: 'Update' }))
}

// Consumable turned off: the confirm also lists the recipes the item leaves
// and each location's numbers, like the Info tab's dialog. Local wording.
// The Kitchen is the active location: its row shows the numbers of this
// dialog, as text. The garage's new Target and Refill are number fields
// (shelf design C29, C34).
export const ConfirmWithRecipes: Story = {
  name: 'Stock settings — confirm with recipes and locations',
  args: {
    item: {
      ...mockItem,
      locationId: 'loc-kitchen',
      packedQuantity: 2,
      unpackedQuantity: 0.5,
      targetQuantity: 2.5,
      refillThreshold: 1.5,
      consumeAmount: 0.5,
    },
    isOpen: true,
    settingsAccess: { ...EDITABLE_SETTINGS, plan: () => NON_CONSUMABLE_PLAN },
  },
  play: turnConsumableOffAndUpdate,
}

// The same confirm for a person who can only view the garage (shelf design
// C33): its row is text with the reason, and Apply is off.
export const ConfirmViewOnlyLocation: Story = {
  name: 'Stock settings — confirm with a view-only location',
  args: {
    ...ConfirmWithRecipes.args,
    settingsAccess: {
      ...EDITABLE_SETTINGS,
      plan: () => NON_CONSUMABLE_PLAN,
      canEditLocation: (id) => id !== 'loc-garage',
    },
  },
  play: turnConsumableOffAndUpdate,
}

// The total view (sub-locations plan PR W2, owner answer N6): the item is in
// three places of the tree House › Go bag › Power. Demo data only. The pick
// lives in the story, so a tap on a place shows its own numbers.
const PLACE_ROWS = [
  { locationId: 'house', label: 'House', packed: 1, name: 'House' },
  { locationId: 'bag', label: 'Go bag', packed: 3, name: 'Go bag' },
  { locationId: 'power', label: 'Go bag › Power', packed: 0, name: 'Power' },
]
const threePlaces = PLACE_ROWS.map((row) => ({
  locationId: row.locationId,
  label: row.label,
  item: {
    ...mockItem,
    stockId: `stock-${row.locationId}`,
    locationId: row.locationId,
    packedQuantity: row.packed,
    unpackedQuantity: 0,
  },
}))

function ThreePlacesDialog(
  args: React.ComponentProps<typeof QuickUpdateDialog>,
) {
  const [picked, setPicked] = useState('house')
  const place =
    threePlaces.find((p) => p.locationId === picked) ?? threePlaces[0]
  const name = PLACE_ROWS.find((row) => row.locationId === picked)?.name ?? ''
  return (
    <QuickUpdateDialog
      {...args}
      item={place?.item ?? mockItem}
      places={threePlaces}
      onSelectPlace={setPicked}
      settingsAccess={{ ...args.settingsAccess, locationName: name }}
    />
  )
}

export const ThreePlaces: Story = {
  name: 'Three Places — Total View',
  args: { item: mockItem, isOpen: true },
  render: (args) => <ThreePlacesDialog {...args} />,
}

/** One place only: no list, the dialog works as on the own view. */
export const OnePlace: Story = {
  name: 'One Place — Own View',
  args: {
    item: { ...mockItem, packedQuantity: 1, unpackedQuantity: 0 },
    places: threePlaces.slice(0, 1),
    isOpen: true,
  },
}

/**
 * The **Move…** button of the picked place (move stock plan M2.5). The
 * pantry views pass `quickEditMoveAction`, which reads the data; this story
 * passes a plain button in its place.
 */
export const WithMoveButton: Story = {
  name: 'With the Move button',
  args: {
    item: { ...mockItem, packedQuantity: 2, unpackedQuantity: 0 },
    isOpen: true,
    moveAction: ({ disabled }) => (
      <Button
        type="button"
        variant="neutral-outline"
        size="sm"
        className="mt-4"
        disabled={disabled}
      >
        Move…
      </Button>
    ),
  },
}
