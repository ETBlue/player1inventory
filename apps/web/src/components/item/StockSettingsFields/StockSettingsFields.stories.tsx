import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { StockSettingsFields } from './StockSettingsFields'

// The fields hold no state, so each story mounts the REAL component under a
// small owner of the three values. That way the switch and the two fields
// can be used in Storybook.
interface HarnessProps {
  consumable: boolean
  packageUnit: string
  consumeAmount: string
  consumeAmountUnit?: string
  readOnly?: boolean
  consumableDisabled?: boolean
  consumableNote?: string
}

function StockSettingsFieldsHarness({
  consumeAmountUnit,
  readOnly = false,
  consumableDisabled,
  consumableNote,
  ...initial
}: HarnessProps) {
  const [consumable, setConsumable] = useState(initial.consumable)
  const [packageUnit, setPackageUnit] = useState(initial.packageUnit)
  const [consumeAmount, setConsumeAmount] = useState(initial.consumeAmount)
  const amount = Number(consumeAmount)
  return (
    <div className="max-w-md space-y-4 p-4">
      <StockSettingsFields
        ids={{
          consumable: 'consumable',
          packageUnit: 'packageUnit',
          consumeAmount: 'consumeAmount',
        }}
        consumable={consumable}
        onConsumableChange={setConsumable}
        consumableDisabled={consumableDisabled}
        consumableNote={consumableNote}
        packageUnit={packageUnit}
        onPackageUnitChange={setPackageUnit}
        consumeAmountInputProps={{
          value: consumeAmount,
          onChange: (e) => setConsumeAmount(e.target.value),
          onBlur: () => {},
        }}
        consumeAmountUnit={consumeAmountUnit ?? (packageUnit || undefined)}
        consumeAmountError={
          consumeAmount.trim() === '' || !(amount > 0)
            ? 'Must be greater than 0.'
            : undefined
        }
        readOnly={readOnly}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Item/StockSettingsFields',
  component: StockSettingsFieldsHarness,
} satisfies Meta<typeof StockSettingsFieldsHarness>

export default meta
type Story = StoryObj<typeof meta>

// A consumable item packed in bottles.
export const Editable: Story = {
  args: { consumable: true, packageUnit: 'bottle', consumeAmount: '1' },
}

// A location viewer or a household member: nothing can be changed, but the
// text can still be selected.
export const ReadOnly: Story = {
  args: {
    consumable: true,
    packageUnit: 'bottle',
    consumeAmount: '0.5',
    readOnly: true,
  },
}

// Cups: the switch is off.
export const NotConsumable: Story = {
  args: { consumable: false, packageUnit: 'cup', consumeAmount: '1' },
}

// A consume amount of 0 shows the error under the field.
export const ConsumeAmountError: Story = {
  args: { consumable: true, packageUnit: 'bag', consumeAmount: '0' },
}

// The caller blocks the switch and says why (the quick edit dialog does this
// for an item tracked in a measurement unit).
export const ConsumableBlocked: Story = {
  args: {
    consumable: true,
    packageUnit: 'bottle',
    consumeAmount: '50',
    consumeAmountUnit: 'ml',
    consumableDisabled: true,
    consumableNote:
      "This item is tracked in a measurement unit. To make it not consumable, use the item's Info tab.",
  },
}
