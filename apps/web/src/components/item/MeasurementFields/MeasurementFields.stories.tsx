import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { LocalizedNames } from '@/types'
import {
  MeasurementFields,
  type MeasurementFieldsProps,
} from './MeasurementFields'

// The fields hold no state, so each story keeps the values itself. The
// switch here only flips the unit; `ItemForm` also converts the amounts.
function Controlled(
  props: Pick<
    MeasurementFieldsProps,
    | 'targetUnit'
    | 'measurementUnitNames'
    | 'amountPerPackage'
    | 'measurementUnitError'
    | 'amountPerPackageError'
    | 'readOnly'
    | 'was'
  >,
) {
  const [targetUnit, setTargetUnit] = useState(props.targetUnit)
  const [names, setNames] = useState<LocalizedNames>(props.measurementUnitNames)
  const [amount, setAmount] = useState(props.amountPerPackage)
  return (
    <div className="max-w-md space-y-4">
      <MeasurementFields
        ids={{
          targetUnit: 'targetUnit',
          measurementUnit: 'measurementUnit',
          amountPerPackage: 'amountPerPackage',
        }}
        targetUnit={targetUnit}
        onTargetUnitChange={(checked) =>
          setTargetUnit(checked ? 'measurement' : 'package')
        }
        measurementUnitNames={names}
        onMeasurementUnitNamesChange={setNames}
        amountPerPackage={amount}
        onAmountPerPackageChange={setAmount}
        measurementUnitError={props.measurementUnitError}
        amountPerPackageError={props.amountPerPackageError}
        readOnly={props.readOnly}
        was={props.was}
      />
    </div>
  )
}

const meta: Meta<typeof Controlled> = {
  title: 'Components/Item/MeasurementFields',
  component: Controlled,
  parameters: { layout: 'padded' },
  args: {
    targetUnit: 'package',
    measurementUnitNames: {},
    amountPerPackage: '',
    measurementUnitError: undefined,
    amountPerPackageError: undefined,
    readOnly: false,
  },
}

export default meta
type Story = StoryObj<typeof Controlled>

// Tracked in packages: the unit and amount fields are disabled
export const Packages: Story = {}

// Tracked in mL, 250 mL per package
export const Measurement: Story = {
  args: {
    targetUnit: 'measurement',
    measurementUnitNames: { en: 'mL', tw: '毫升' },
    amountPerPackage: '250',
  },
}

// Tracked in a measurement unit with no unit and no amount yet
export const MeasurementWithErrors: Story = {
  args: {
    targetUnit: 'measurement',
    measurementUnitError: 'Measurement unit is required.',
    amountPerPackageError: 'Amount per package is required.',
  },
}

// A person who may only read: the switch is off and the fields are read only
export const ReadOnly: Story = {
  args: {
    targetUnit: 'measurement',
    measurementUnitNames: { en: 'g', tw: '克' },
    amountPerPackage: '500',
    readOnly: true,
  },
}

// After a template pick (template fill form, plan task F.5): Milk set mL
// and 936; the item had g and 500. A real caller builds the text with
// `wasText`. No line under the switch (design T8).
export const WithWasLines: Story = {
  args: {
    targetUnit: 'measurement',
    measurementUnitNames: { en: 'mL', tw: '毫升' },
    amountPerPackage: '936',
    was: { measurementUnit: 'Was: g · 克', amountPerPackage: 'Was: 500' },
  },
}
