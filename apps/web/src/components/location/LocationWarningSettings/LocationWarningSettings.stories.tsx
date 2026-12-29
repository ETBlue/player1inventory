import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import {
  type LocationWarningDraft,
  LocationWarningSettings,
} from './LocationWarningSettings'

// "Warnings" on the location page (sub-locations plan PR W3, task W3.3).
// Demo data only.

const allOff: LocationWarningDraft = {
  warnExpiring: false,
  warnNotChecked: false,
  notCheckedDays: '180',
  warnLowStock: false,
}

const meta = {
  title: 'Components/Location/LocationWarningSettings',
  component: LocationWarningSettings,
  args: {
    id: 'go-bag',
    locationName: 'Go bag',
    value: allOff,
    onChange: () => {},
  },
  render: (args) => {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-md">
        <LocationWarningSettings {...args} value={value} onChange={setValue} />
      </div>
    )
  },
} satisfies Meta<typeof LocationWarningSettings>

export default meta
type Story = StoryObj<typeof meta>

/** An organizer, every switch off (the default, N9). */
export const AllOff: Story = {}

/** An organizer, every switch on: the days field shows. */
export const AllOn: Story = {
  args: {
    value: {
      warnExpiring: true,
      warnNotChecked: true,
      notCheckedDays: '180',
      warnLowStock: true,
    },
  },
}

/** Not an organizer: read only, with a note. */
export const ReadOnly: Story = {
  args: {
    readOnly: true,
    value: { ...allOff, warnExpiring: true },
  },
}
