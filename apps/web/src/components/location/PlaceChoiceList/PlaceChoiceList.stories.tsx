import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { PlaceChoiceList, type PlaceChoiceRow } from './PlaceChoiceList'

// The "Take from" choice of the cooking confirm (sub-locations plan PR W2b).
// Demo data only: House › Go bag › Power. The places are in expiry order;
// all are ticked at first. The choice lives in the story, so a tick shows
// at once.

const cookingRows: PlaceChoiceRow[] = [
  {
    id: 'water',
    itemLabel: 'water',
    options: [
      { value: 'bag', label: 'Go bag', detail: '2 left · Mar 1, 2027' },
      { value: 'house', label: 'House', detail: '3 left · May 1, 2027' },
      { value: 'power', label: 'Go bag › Power', detail: '1 left · no date' },
    ],
    checked: ['bag', 'house', 'power'],
  },
  {
    id: 'batteries',
    itemLabel: 'AA batteries',
    options: [
      { value: 'house', label: 'House', detail: '4 left · no date' },
      { value: 'power', label: 'Go bag › Power', detail: '8 left · no date' },
    ],
    checked: ['house', 'power'],
  },
]

const meta = {
  title: 'Components/Location/PlaceChoiceList',
  component: PlaceChoiceList,
  args: {
    heading: 'Take from',
    hint: 'The earliest date is used first. Untick a place to leave it out.',
    rows: cookingRows,
    onChange: () => {},
  },
  render: function Render(args) {
    const [rows, setRows] = useState(args.rows)
    return (
      <div className="max-w-sm p-4">
        <PlaceChoiceList
          {...args}
          rows={rows}
          onChange={(id, checked) => {
            setRows((prev) =>
              prev.map((row) => (row.id === id ? { ...row, checked } : row)),
            )
            args.onChange(id, checked)
          }}
        />
      </div>
    )
  },
} satisfies Meta<typeof PlaceChoiceList>

export default meta
type Story = StoryObj<typeof meta>

/** The default: every place that holds the item, earliest date first. */
export const Cooking: Story = {}

/** One place only: the last ticked place cannot be unticked. */
export const OnePlace: Story = {
  args: {
    rows: [
      {
        id: 'water',
        itemLabel: 'water',
        options: [
          { value: 'bag', label: 'Go bag', detail: '2 left · Mar 1, 2027' },
          { value: 'house', label: 'House', detail: '3 left · May 1, 2027' },
        ],
        checked: ['house'],
      },
    ],
  },
}

/** While the write runs: the choices are turned off. */
export const Disabled: Story = { args: { disabled: true } }

/** No item has a choice: nothing shows. */
export const Empty: Story = { args: { rows: [] } }
