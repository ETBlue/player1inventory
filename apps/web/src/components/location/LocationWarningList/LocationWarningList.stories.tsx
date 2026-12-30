import type { Meta, StoryObj } from '@storybook/react'
import { WithRouterContext } from '@/test/routerContext'
import { LocationWarningList } from '.'

const NAMES: Record<string, string> = { house: 'House', bag: 'Go bag' }
const item = (id: string, name: string) => ({ id, name })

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
    placeNameOf: (id: string) => NAMES[id] ?? id,
  },
}

export default meta
type Story = StoryObj<typeof LocationWarningList>

/** Two warnings on; one item is in the Go bag, so it names the bag. */
export const WithSubLocation: Story = {
  args: {
    sections: [
      {
        kind: 'notChecked',
        entries: [
          {
            itemId: 'water',
            locationId: 'house',
            item: item('water', 'Water'),
          },
          {
            itemId: 'crackers',
            locationId: 'bag',
            item: item('crackers', 'Crackers'),
          },
        ],
      },
      {
        kind: 'low',
        entries: [
          {
            itemId: 'flashlight',
            locationId: 'bag',
            item: item('flashlight', 'Flashlight'),
          },
        ],
      },
    ],
  },
}

/** A warning that is on with nothing in it. */
export const EmptySection: Story = {
  args: { sections: [{ kind: 'expiring', entries: [] }] },
}

export const Loading: Story = {
  args: { sections: [], isLoading: true },
}
