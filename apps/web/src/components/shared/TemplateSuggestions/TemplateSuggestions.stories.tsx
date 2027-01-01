import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import type { TemplateKind } from '@/lib/templateSuggestions'
import type { LocalizedNames } from '@/types'
import { useTemplateSuggestions } from './TemplateSuggestions'

// The REAL name field: `LocalizedNameField` with `useTemplateSuggestions`,
// the way the item, tag, tag type and vendor forms use it. The list opens
// only after typing, so the list stories type in their `play`. This harness
// does not change the field on a pick; the line under it shows the last
// pick (the forms fill themselves, template fill form tasks F.6 to F.8).
function NameFieldHarness({
  kind,
  initial = {},
  enabled = true,
}: {
  kind: TemplateKind
  initial?: LocalizedNames
  enabled?: boolean
}) {
  const [value, setValue] = useState(initial)
  const [picked, setPicked] = useState<string | null>(null)
  const suggestions = useTemplateSuggestions({
    kind,
    value,
    onChange: setValue,
    onPick: (entry) => setPicked(entry.key),
    enabled,
  })
  return (
    <div className="max-w-sm p-4 pb-56 space-y-2">
      <LocalizedNameField
        id="name"
        label="Name"
        value={value}
        readOnly={!enabled}
        {...suggestions}
      />
      <p className="text-xs text-foreground-muted">
        Picked: {picked ?? 'nothing'}
      </p>
    </div>
  )
}

const meta = {
  title: 'Components/Template/TemplateSuggestions',
  component: NameFieldHarness,
} satisfies Meta<typeof NameFieldHarness>

export default meta
type Story = StoryObj<typeof meta>

async function typeInField(text: string) {
  const user = userEvent.setup()
  await user.type(await screen.findByRole('combobox'), text)
}

// EN app, an item field: "milk" lists the item templates with "milk"
export const ItemMilk: Story = {
  args: { kind: 'item' },
  play: async () => {
    await typeInField('milk')
  },
}

// TW app, a tag field: 冷 lists 冷凍 and 冷藏
export const TaiwaneseTag: Story = {
  args: { kind: 'tag' },
  globals: { locale: 'tw' },
  play: async () => {
    await typeInField('冷')
  },
}

// A vendor whose two names are the same shows one name: "LOPIA"
export const VendorSameName: Story = {
  args: { kind: 'vendor' },
  play: async () => {
    await typeInField('lopia')
  },
}

// A read-only field (a household member): a plain text field, no list
export const ReadOnly: Story = {
  args: { kind: 'item', initial: { en: 'Milk' }, enabled: false },
}
