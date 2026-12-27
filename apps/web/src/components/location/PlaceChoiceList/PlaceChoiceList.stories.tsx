import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { PlaceChoiceList, type PlaceChoiceRow } from './PlaceChoiceList'

// The place choice of the checkout and the cooking confirm (sub-locations
// plan PR W2b). Demo data only: House › Go bag › Power. The choice lives in
// the story, so a pick shows at once.

const checkoutRows: PlaceChoiceRow[] = [
  {
    id: 'water',
    itemLabel: 'water',
    value: 'house',
    options: [
      { value: 'house', label: 'House' },
      { value: 'bag', label: 'Go bag' },
    ],
  },
  {
    id: 'batteries',
    itemLabel: 'AA batteries',
    value: 'bag',
    options: [
      { value: 'bag', label: 'Go bag' },
      { value: 'power', label: 'Go bag › Power' },
    ],
  },
]

const meta = {
  title: 'Components/Location/PlaceChoiceList',
  component: PlaceChoiceList,
  args: {
    heading: 'Put the new stock in',
    rows: checkoutRows,
    onChange: () => {},
  },
  render: function Render(args) {
    const [rows, setRows] = useState(args.rows)
    return (
      <div className="max-w-sm p-4">
        <PlaceChoiceList
          {...args}
          rows={rows}
          onChange={(id, value) => {
            setRows((prev) =>
              prev.map((row) => (row.id === id ? { ...row, value } : row)),
            )
            args.onChange(id, value)
          }}
        />
      </div>
    )
  },
} satisfies Meta<typeof PlaceChoiceList>

export default meta
type Story = StoryObj<typeof meta>

/** The checkout: two items whose target is in more than one place. */
export const Checkout: Story = {}

/** The cook: the default takes from House first, then the earliest date. */
export const Cooking: Story = {
  args: {
    heading: 'Take from',
    rows: [
      {
        id: 'water',
        itemLabel: 'water',
        value: 'auto',
        options: [
          { value: 'auto', label: 'House first, then the earliest date' },
          { value: 'house', label: 'House' },
          { value: 'bag', label: 'Go bag' },
        ],
      },
    ],
  },
}

/** While the write runs: the choices are turned off. */
export const Disabled: Story = { args: { disabled: true } }

/** No item has a choice: nothing shows. */
export const Empty: Story = { args: { rows: [] } }
