import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { ReferenceInfoForm } from '.'

const meta = {
  title: 'Components/Reference/ReferenceInfoForm',
  component: ReferenceInfoForm,
  parameters: { layout: 'padded' },
  args: { onSave: fn(), idPrefix: 'nutrient' },
} satisfies Meta<typeof ReferenceInfoForm>

export default meta
type Story = StoryObj<typeof meta>

// A built-in nutrient: read only, the sources open in a new tab. Each says
// what it is about, then the address, then the page title
export const BuiltInReadOnly: Story = {
  args: {
    names: { en: 'Calcium', tw: '鈣' },
    description: 'The mineral calcium.',
    links: [
      {
        url: 'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f638466352067586963',
      },
      { url: 'https://fdc.nal.usda.gov/' },
    ],
    readOnly: true,
  },
}

// An own effect, editable. Save shows at the end of the form here; the
// page puts it in the top bar
export const OwnEditable: Story = {
  args: {
    idPrefix: 'effect',
    names: { en: 'Low FODMAP' },
    description: 'Foods our family can eat on the low FODMAP diet.',
    links: [],
    goodDirection: null,
  },
}

// A household version of a built-in effect: its good direction is Lowers in
// the app, so "None" is not offered (a version cannot remove it)
export const HouseholdVersionGoodDirection: Story = {
  args: {
    idPrefix: 'effect',
    names: { en: 'Inflammatory markers' },
    description: '',
    links: [],
    goodDirection: 'lowers',
    allowNoGoodDirection: false,
  },
}
