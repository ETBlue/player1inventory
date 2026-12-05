import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useUnitName } from '@/hooks/useDisplayName'
import type { LocalizedNames } from '@/types'
import { StockSettingsFields } from './StockSettingsFields'

// The fields hold no state, so each story mounts the REAL component under a
// small owner of the three values. That way the switch, the two fields and
// the consume amount stepper can be used in Storybook.
interface HarnessProps {
  consumable: boolean
  packageUnitNames: LocalizedNames
  consumeAmount: string
  // The size of one press. The real callers work it out with
  // `consumeAmountStep(…)`; 0.1 is the step of an item tracked in packages.
  consumeAmountStep?: number
  consumeAmountUnit?: string
  readOnly?: boolean
  consumableDisabled?: boolean
  consumableNote?: string
  was?: { packageUnit?: string; consumeAmount?: string }
  mixed?: {
    consumable?: boolean
    packageUnit?: boolean
    consumeAmount?: boolean
  }
}

function StockSettingsFieldsHarness({
  consumeAmountStep = 0.1,
  consumeAmountUnit,
  readOnly = false,
  consumableDisabled,
  consumableNote,
  was,
  mixed,
  ...initial
}: HarnessProps) {
  const [consumable, setConsumable] = useState(initial.consumable)
  const [packageUnitNames, setPackageUnitNames] = useState(
    initial.packageUnitNames,
  )
  const { t } = useTranslation()
  const { unit } = useUnitName()
  const packageUnit = unit(packageUnitNames)
  // The typed text, and the last number it held: the buttons step from the
  // number, never from a draft such as '' or '-'.
  const [consumeAmountText, setConsumeAmountText] = useState(
    initial.consumeAmount,
  )
  const [consumeAmount, setConsumeAmount] = useState(
    Number(initial.consumeAmount) || 0,
  )
  const textIsNumber =
    consumeAmountText.trim() !== '' &&
    Number.isFinite(Number(consumeAmountText))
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
        packageUnitNames={packageUnitNames}
        onPackageUnitNamesChange={setPackageUnitNames}
        consumeAmount={consumeAmount}
        consumeAmountStep={consumeAmountStep}
        onConsumeAmountStep={(next) => {
          setConsumeAmount(next)
          setConsumeAmountText(String(next))
        }}
        consumeAmountInputProps={{
          value: consumeAmountText,
          onChange: (e) => {
            setConsumeAmountText(e.target.value)
            const parsed = Number(e.target.value)
            if (e.target.value.trim() !== '' && Number.isFinite(parsed)) {
              setConsumeAmount(parsed)
            }
          },
          onBlur: () => {},
        }}
        consumeAmountUnit={consumeAmountUnit ?? (packageUnit || undefined)}
        consumeAmountError={
          !textIsNumber || !(consumeAmount > 0)
            ? t('validation.positiveNumber')
            : undefined
        }
        readOnly={readOnly}
        consumableDisabled={consumableDisabled}
        consumableNote={consumableNote}
        was={was}
        mixed={mixed}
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

// A consumable item packed in bottles. Type "pie" in the Package Unit field
// to see the unit suggestions ("piece · 個", …); a pick sets both languages.
export const Editable: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bottle', tw: '瓶' },
    consumeAmount: '1',
  },
}

// A location viewer or a household member: nothing can be changed, but the
// text can still be selected.
export const ReadOnly: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bottle', tw: '瓶' },
    consumeAmount: '0.5',
    readOnly: true,
  },
}

// Cups: the switch is off.
export const NotConsumable: Story = {
  args: {
    consumable: false,
    packageUnitNames: { en: 'cup', tw: '杯' },
    consumeAmount: '1',
  },
}

// The page fixed the switch (Add Item from a recipe's Items tab): the
// switch is on and disabled, and a line says why. The other fields work.
export const ConsumableFixed: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bottle', tw: '瓶' },
    consumeAmount: '1',
    consumableDisabled: true,
    consumableNote: 'An item in a recipe must be consumable.',
  },
}

// A consume amount of 0 shows the error under the field.
export const ConsumeAmountError: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bag', tw: '袋' },
    consumeAmount: '0',
  },
}

// Tracked in grams with 500 g per package: one press moves 50 g (a tenth of
// a package, owner decision P3).
export const MeasuredStep: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bag', tw: '袋' },
    consumeAmount: '100',
    consumeAmountStep: 50,
    consumeAmountUnit: 'g',
  },
}

// After a template pick (template fill form, plan task F.5): Milk set the
// unit to bottle and the consume amount to 250 mL. The "Was" lines name
// the saved values. A real caller builds the text with `wasText`.
export const WithWasLines: Story = {
  args: {
    consumable: true,
    packageUnitNames: { en: 'bottle', tw: '瓶' },
    consumeAmount: '250',
    consumeAmountStep: 50,
    consumeAmountUnit: 'mL',
    was: { packageUnit: 'Was: can · 罐', consumeAmount: 'Was: 1 pack' },
  },
}

// A bulk edit where the picked items differ in all three settings (design
// 2026-12-05, B9): Consumable says "Mixed", and the two fields are empty
// with the placeholder "Mixed".
export const Mixed: Story = {
  args: {
    consumable: false,
    packageUnitNames: {},
    consumeAmount: '',
    consumeAmountUnit: '',
    mixed: { consumable: true, packageUnit: true, consumeAmount: true },
  },
}
