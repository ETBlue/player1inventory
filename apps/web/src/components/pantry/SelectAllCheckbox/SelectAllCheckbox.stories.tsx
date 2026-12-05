import type { Meta, StoryObj } from '@storybook/react'
import { SelectAllCheckbox } from '.'

// The select-all row of Select mode (design
// docs/features/items/2026-12-05-bulk-select-all-checkbox-design.md).
const meta: Meta<typeof SelectAllCheckbox> = {
  title: 'Components/Pantry/SelectAllCheckbox',
  component: SelectAllCheckbox,
  args: {
    disabled: false,
    onSelectShown: () => {},
    onDeselectShown: () => {},
  },
}
export default meta
type Story = StoryObj<typeof SelectAllCheckbox>

// No shown item is picked.
export const NonePicked: Story = { args: { checked: false } }

// Some shown items are picked: a dash, "mixed" to a screen reader.
export const SomePicked: Story = { args: { checked: 'indeterminate' } }

// Every shown item is picked.
export const AllPicked: Story = { args: { checked: true } }

// A search shows nothing: the checkbox is off.
export const NothingShown: Story = { args: { checked: false, disabled: true } }
