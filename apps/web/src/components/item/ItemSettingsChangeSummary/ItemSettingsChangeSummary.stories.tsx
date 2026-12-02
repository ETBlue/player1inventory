import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import {
  type ConversionEdits,
  conversionEditErrors,
  editsFromPlan,
  type ItemSettingsPlan,
} from '@/lib/itemSettingsChange'
import {
  ItemSettingsChangeLines,
  type ItemSettingsChangeLinesProps,
  ItemSettingsChangeTables,
} from './ItemSettingsChangeSummary'

// The summary is always shown inside an open dialog, so each story mounts the
// REAL two components inside a real, open `AlertDialog`, the same way the
// item Info tab does. The title and the footer are the caller's, so the story
// gives its own.
//
// `editable` turns on the edit props (shelf design C29 to C33, plan PR E): the
// story holds the edits in state, the way a dialog does, starting from the
// plan's suggested values (or `initialEdits`).
type SummaryInDialogProps = ItemSettingsChangeLinesProps & {
  editable?: boolean
  initialEdits?: ConversionEdits
  lockedLocationIds?: string[]
}

function SummaryInDialog({
  editable,
  initialEdits,
  lockedLocationIds,
  ...props
}: SummaryInDialogProps) {
  const [edits, setEdits] = useState<ConversionEdits>(
    () => initialEdits ?? editsFromPlan(props.plan),
  )
  return (
    <AlertDialog open>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Change settings?</AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription>
          <ItemSettingsChangeLines {...props} />
        </AlertDialogDescription>
        <ItemSettingsChangeTables
          plan={props.plan}
          {...(editable
            ? {
                edits,
                onEditsChange: setEdits,
                errors: conversionEditErrors(props.plan, edits),
              }
            : {})}
          {...(lockedLocationIds ? { lockedLocationIds } : {})}
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

const meta = {
  title: 'Components/Item/ItemSettingsChangeSummary',
  component: SummaryInDialog,
} satisfies Meta<typeof SummaryInDialog>

export default meta
type Story = StoryObj<typeof meta>

// Consumable goes off: opened packs are removed at two locations, and the
// item leaves two recipes.
const nonConsumablePlan: ItemSettingsPlan = {
  adjustments: [],
  conversions: [
    {
      locationId: 'loc-home',
      locationName: 'home',
      before: {
        unpackedQuantity: 0.5,
        targetQuantity: 2.5,
        refillThreshold: 1.2,
      },
      after: { unpackedQuantity: 0, targetQuantity: 3, refillThreshold: 2 },
    },
    {
      locationId: 'loc-office',
      locationName: 'office',
      before: {
        unpackedQuantity: 0.3,
        targetQuantity: 1,
        refillThreshold: 0.5,
      },
      after: { unpackedQuantity: 0, targetQuantity: 1, refillThreshold: 1 },
    },
  ],
  toNonConsumable: true,
  removedFromRecipes: 2,
}

export const NonConsumableWithRecipes: Story = {
  args: {
    plan: nonConsumablePlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 1,
    switchedToUnit: 'bottle',
  },
}

// The consume amount goes from 1 to 0.5: two recipe amounts snap to it.
const recipeAmountsPlan: ItemSettingsPlan = {
  adjustments: [
    {
      recipeId: 'recipe-pancakes',
      recipeName: 'pancakes',
      oldAmount: 3,
      newAmount: 3,
    },
    {
      recipeId: 'recipe-omelette',
      recipeName: 'omelette',
      oldAmount: 1.3,
      newAmount: 1.5,
    },
  ],
  conversions: [],
  toNonConsumable: false,
  removedFromRecipes: 0,
}

export const RecipeAmounts: Story = {
  args: {
    plan: recipeAmountsPlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 0.5,
    switchedToUnit: 'pack',
  },
}

// "Track in measurement" turns on (500 g per pack): every location's
// numbers move from packs to grams. The location name has mixed casing on
// purpose: it must show as stored (root CLAUDE.md, Name Display Convention).
const unitSwitchPlan: ItemSettingsPlan = {
  adjustments: [],
  conversions: [
    {
      locationId: 'loc-garage',
      locationName: 'my Garage',
      before: { unpackedQuantity: 0.5, targetQuantity: 2, refillThreshold: 1 },
      after: {
        unpackedQuantity: 250,
        targetQuantity: 1000,
        refillThreshold: 500,
      },
    },
  ],
  toNonConsumable: false,
  removedFromRecipes: 0,
}

export const UnitSwitch: Story = {
  args: {
    plan: unitSwitchPlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 1,
    switchedToUnit: 'g',
  },
}

// The same change, with the new Target and Refill of each location as number
// fields, filled with the suggested values.
export const NonConsumableEditable: Story = {
  args: {
    plan: nonConsumablePlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 1,
    switchedToUnit: 'bottle',
    editable: true,
  },
}

// A fraction typed as the office refill point: the field shows the error.
export const NonConsumableWithError: Story = {
  args: {
    plan: nonConsumablePlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 1,
    switchedToUnit: 'bottle',
    editable: true,
    initialEdits: {
      'loc-home': { targetQuantity: '3', refillThreshold: '2' },
      'loc-office': { targetQuantity: '1', refillThreshold: '1.5' },
    },
  },
}

// The person can only view the office: its row is text, with the reason.
export const NonConsumableViewOnlyRow: Story = {
  args: {
    plan: nonConsumablePlan,
    fromConsumeAmount: 1,
    toConsumeAmount: 1,
    switchedToUnit: 'bottle',
    editable: true,
    lockedLocationIds: ['loc-office'],
  },
}
