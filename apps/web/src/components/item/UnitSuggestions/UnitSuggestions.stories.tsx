import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import type { LocalizedNames } from '@/types'
import { useUnitSuggestions } from './UnitSuggestions'

// The REAL unit field: `LocalizedNameField` with `useUnitSuggestions`, the
// way `StockSettingsFields`, `ItemForm` and `NewItemDialog` use it. The list
// opens only after typing, so the list stories type in their `play`.
function UnitFieldHarness({
  initial = {},
  enabled = true,
}: {
  initial?: LocalizedNames
  enabled?: boolean
}) {
  const [value, setValue] = useState(initial)
  const suggestions = useUnitSuggestions({
    value,
    onChange: setValue,
    enabled,
  })
  return (
    <div className="max-w-sm p-4 pb-56">
      <LocalizedNameField
        id="packageUnit"
        label="Package Unit"
        value={value}
        required={false}
        readOnly={!enabled}
        placeholder="default: pack"
        {...suggestions}
      />
    </div>
  )
}

const meta = {
  title: 'Components/Item/UnitSuggestions',
  component: UnitFieldHarness,
} satisfies Meta<typeof UnitFieldHarness>

export default meta
type Story = StoryObj<typeof meta>

async function typeInField(text: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByRole('combobox'), text)
}

// EN app: "piece" lists the 20 TW measure words that are "piece" in EN.
export const EnglishPiece: Story = {
  args: {},
  play: async () => {
    await typeInField('piece')
  },
}

// TW app: 瓶 lists one row, "瓶 · bottle".
export const TaiwaneseBottle: Story = {
  args: {},
  globals: { locale: 'tw' },
  play: async () => {
    await typeInField('瓶')
  },
}

// TW app: 罐 lists two rows, "罐 · can" and "罐 · jar" (jar is a unit of
// its own since 2026-12-31).
export const TaiwaneseCanOrJar: Story = {
  args: {},
  globals: { locale: 'tw' },
  play: async () => {
    await typeInField('罐')
  },
}

// After a pick: both languages are set; the fold names the other one.
export const Picked: Story = {
  args: { initial: { en: 'piece', tw: '顆' } },
}

// A read-only field (a household member): a plain text field, no list.
export const ReadOnly: Story = {
  args: { initial: { en: 'bottle', tw: '瓶' }, enabled: false },
}
