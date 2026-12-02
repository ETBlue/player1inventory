import type { Decorator, Meta, StoryObj } from '@storybook/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { screen, userEvent } from 'storybook/test'
import type { ItemSettingsPlan } from '@/lib/itemSettingsChange'
import {
  EDITABLE_SETTINGS,
  READ_ONLY_SETTINGS,
} from '@/test/quickUpdateSettings'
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
    await screen.findByRole('button', { name: 'Stock settings' }),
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

// An item tracked in a measurement unit: Consumable cannot be turned off
// here, and a line says to use the Info tab (owner decision P1).
export const SettingsMeasurementLocked: Story = {
  name: 'Stock settings — Consumable locked (measurement item)',
  args: {
    item: mockDualUnitItem,
    isOpen: true,
  },
  play: openSettings,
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
