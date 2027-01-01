import type { Meta, StoryObj } from '@storybook/react'
import type { WarningKind } from '@/hooks/useLocationWarningItems'
import { WithRouterContext } from '@/test/routerContext'
import { LocationWarningList } from '.'

const NAMES: Record<string, string> = { house: 'House', bag: 'Go bag' }
const entry = (
  itemId: string,
  name: string,
  kinds: WarningKind[],
  locationId = 'house',
) => ({ itemId, locationId, item: { id: itemId, name }, kinds })

const meta: Meta<typeof LocationWarningList> = {
  title: 'Components/Location/LocationWarningList',
  component: LocationWarningList,
  decorators: [
    (Story) => (
      <WithRouterContext initialPath="/">
        <div className="max-w-sm bg-background-surface p-4">
          <Story />
        </div>
      </WithRouterContext>
    ),
  ],
  args: {
    locationId: 'house',
    locationName: 'House',
    kinds: ['expiring', 'notChecked', 'low'],
    placeNameOf: (id: string) => NAMES[id] ?? id,
  },
}

export default meta
type Story = StoryObj<typeof LocationWarningList>

/** One warning on one item. */
export const OneWarning: Story = {
  args: {
    kinds: ['notChecked'],
    entries: [entry('rice', 'Rice', ['notChecked'])],
  },
}

/** Milk has two warnings: it shows once, with two marks. Batteries are in
 * the Go bag, so the row names the bag. The rows are given out of order. */
export const TwoWarningsOnOneItem: Story = {
  args: {
    kinds: ['notChecked', 'low'],
    entries: [
      entry('batteries', 'Batteries', ['low'], 'bag'),
      entry('rice', 'Rice', ['notChecked']),
      entry('milk', 'Milk', ['notChecked', 'low']),
    ],
  },
}

/** Milk has all three warnings. */
export const AllThreeWarnings: Story = {
  args: {
    entries: [
      entry('apples', 'Apples', ['notChecked']),
      entry('milk', 'Milk', ['expiring', 'notChecked', 'low']),
      entry('eggs', 'Eggs', ['expiring']),
    ],
  },
}

/** "Expiring soon" is off: no item gets that mark, and the count line does
 * not name it. Milk's row still says "expiring" (as if the switch went off
 * while the panel was open); only the warnings that are on show. */
export const ExpiringTurnedOff: Story = {
  args: {
    kinds: ['notChecked', 'low'],
    entries: [
      entry('milk', 'Milk', ['expiring', 'notChecked', 'low']),
      entry('eggs', 'Eggs', ['expiring']),
      entry('flashlight', 'Flashlight', ['low'], 'bag'),
    ],
  },
}

/** Warnings are on, but no item needs attention. */
export const Empty: Story = {
  args: { kinds: ['expiring'], entries: [] },
}

export const Loading: Story = {
  args: { entries: [], isLoading: true },
}
