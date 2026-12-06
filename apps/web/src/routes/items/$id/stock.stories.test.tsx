import { composeStories } from '@storybook/react'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as stories from './stock.stories'

// setup.ts globally stubs `useGetItemQuery` to return `data: undefined` (every
// other test runs in local mode). The CloudMode story mocks GetItem through
// `MockedProvider`, which only takes effect with a real Apollo context — i.e.
// in actual Storybook, not under vitest. Override the generated hook here,
// scoped to this file, so the cloud smoke test sees the same item the story
// shows in Storybook. The fixture is repeated rather than imported from the
// stories module: importing it inside the mock factory would re-enter the
// module graph this factory is mocking, and hang.
const { CLOUD_ITEM, CLOUD_LOCATIONS, CLOUD_STOCKS } = vi.hoisted(() => ({
  CLOUD_ITEM: {
    id: 'item-cloud-1',
    name: 'Cloud Milk',
    tagIds: [],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
  },
  CLOUD_LOCATIONS: [
    {
      id: 'cloud-kitchen',
      name: 'Cloud Kitchen',
      order: 0,
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-08-01T10:00:00.000Z',
      // The Stock tab follows the location role (households H5 task F.6)
      myRole: 'organizer',
    },
    {
      id: 'cloud-garage',
      name: 'Cloud Garage',
      order: 1,
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-08-01T10:00:00.000Z',
      // The Stock tab follows the location role (households H5 task F.6)
      myRole: 'organizer',
    },
  ],
  CLOUD_STOCKS: [
    {
      id: 'stock-cloud-garage',
      itemId: 'item-cloud-1',
      locationId: 'cloud-garage',
      targetQuantity: 4,
      refillThreshold: 2,
      packedQuantity: 2,
      unpackedQuantity: 0,
      dueDate: null,
      createdAt: '2026-08-01T10:00:00.000Z',
      updatedAt: '2026-08-01T10:00:00.000Z',
    },
  ],
}))

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  // Everything except the three the Stock tab reads in cloud mode keeps the
  // same inert default setup.ts uses, so the ancestor routes rendering
  // alongside the stock tab can't reach a real Apollo hook.
  const queryStub = () => ({
    data: undefined,
    loading: false,
    error: undefined,
  })
  const mutationStub = () => [
    vi.fn().mockResolvedValue({ data: undefined }),
    {},
  ]
  const stubbed: Record<string, unknown> = { ...original }
  for (const key of Object.keys(stubbed)) {
    if (!key.startsWith('use')) continue
    if (key.endsWith('Mutation')) stubbed[key] = mutationStub
    else if (key.endsWith('Query')) stubbed[key] = queryStub
  }
  stubbed.useGetItemQuery = () => ({
    data: { item: CLOUD_ITEM },
    loading: false,
    error: undefined,
  })
  stubbed.useGetLocationsQuery = () => ({
    data: { locations: CLOUD_LOCATIONS },
    loading: false,
    error: undefined,
  })
  stubbed.useItemStocksForItemQuery = () => ({
    data: { itemStocksForItem: CLOUD_STOCKS },
    loading: false,
    error: undefined,
  })
  return stubbed
})

const {
  PackageItem,
  InactiveWithTarget,
  MeasurementItem,
  NotConsumableItem,
  DateModeItem,
  MultipleLocations,
  ViewingAnotherLocation,
  NotStockedHere,
  RemoveFromLocationConfirmation,
  CloudMode,
} = composeStories(stories)

describe('Item detail stock tab stories smoke tests', () => {
  it('PackageItem renders the Target Quantity stock field and no pager chrome', async () => {
    render(<PackageItem />)
    expect(
      await screen.findByRole('spinbutton', { name: /target quantity/i }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('tablist')).not.toBeInTheDocument()
  })

  it('InactiveWithTarget shows the Active here switch off and the target kept', async () => {
    render(<InactiveWithTarget />)
    expect(
      await screen.findByRole('spinbutton', { name: /target quantity/i }),
    ).toHaveValue(4)
    expect(
      screen.getByRole('switch', { name: 'Active at this location' }),
    ).not.toBeChecked()
  })

  it('MeasurementItem renders the Packed stock field after setup', async () => {
    render(<MeasurementItem />)
    expect(await screen.findByLabelText(/^packed/i)).toBeInTheDocument()
  })

  it('NotConsumableItem draws one square per piece', async () => {
    render(<NotConsumableItem />)
    // One "Amount" field in place of Packed and Unpacked
    await screen.findByLabelText(/^amount \(/i)
    const squares = await screen.findAllByTestId('count-square')
    expect(squares).toHaveLength(5)
    expect(squares.filter((s) => s.dataset.filled === 'true')).toHaveLength(3)
  })

  it('DateModeItem renders the "Expires on" row holding the stored date', async () => {
    render(<DateModeItem />)

    const dueDate = await screen.findByLabelText(/expires on/i)
    expect(dueDate).toHaveValue('2030-06-30')
  })

  it('MultipleLocations opens on the active location with a dot per location', async () => {
    render(<MultipleLocations />)
    const tablist = await screen.findByRole('tablist', {
      name: /stock by location/i,
    })
    expect(within(tablist).getAllByRole('tab')).toHaveLength(3)
    expect(await screen.findByRole('tab', { name: 'My Home' })).toHaveAttribute(
      'aria-selected',
      'true',
    )
  })

  it('ViewingAnotherLocation shows the viewed location stock and My Home is no longer selected', async () => {
    render(<ViewingAnotherLocation />)
    const user = userEvent.setup()

    await screen.findByLabelText(/^packed/i)
    await user.click(await screen.findByRole('tab', { name: 'Cabin' }))

    expect(await screen.findByLabelText(/^packed/i)).toHaveValue(7)
    expect(screen.getByRole('tab', { name: 'My Home' })).toHaveAttribute(
      'aria-selected',
      'false',
    )
    // The stock heading names the viewed location (owner request 2026-12-06)
    expect(
      screen.getByRole('heading', { name: 'At Cabin (only this location)' }),
    ).toBeInTheDocument()
  })

  it('NotStockedHere shows the empty state and the Add to location button', async () => {
    render(<NotStockedHere />)
    const user = userEvent.setup()

    await screen.findByLabelText(/^packed/i)
    await user.click(await screen.findByRole('tab', { name: 'Cabin' }))

    expect(
      await screen.findByRole('button', { name: /add to location/i }),
    ).toBeInTheDocument()
    expect(
      await screen.findByText(/not stocked at this location/i),
    ).toBeInTheDocument()
  })

  it('RemoveFromLocationConfirmation opens a dialog naming the item and the location', async () => {
    render(<RemoveFromLocationConfirmation />)
    const user = userEvent.setup()

    await screen.findByLabelText(/^packed/i)
    await user.click(await screen.findByRole('tab', { name: 'Cabin' }))
    await user.click(
      await screen.findByRole('button', { name: /remove from location/i }),
    )

    const dialog = await screen.findByRole('alertdialog')
    expect(
      within(dialog).getByText('Remove Milk from Cabin?'),
    ).toBeInTheDocument()
  })

  describe('CloudMode', () => {
    beforeEach(() => {
      localStorage.setItem('data-mode', 'cloud')
      localStorage.setItem('active-location-id:cloud', 'cloud-kitchen')
      // `__root.tsx` now reads the data mode at render time, so this test
      // genuinely mounts PostLoginMigrationDialog. An earlier test in this
      // file (e.g. ViewingAnotherLocation) can leave items behind in local
      // Dexie, and that dialog would otherwise open on top of the page and
      // cover the tabs this test clicks — see the matching comment on the
      // CloudMode story's own `beforeEach` in stock.stories.tsx.
      localStorage.setItem('migration-prompted', '1')
    })
    afterEach(() => {
      localStorage.removeItem('data-mode')
      localStorage.removeItem('active-location-id:cloud')
      localStorage.removeItem('migration-prompted')
    })

    it('pages over the cloud locations, opening on the one the item is not stocked in', async () => {
      render(<CloudMode />)
      const user = userEvent.setup()

      const tablist = await screen.findByRole('tablist', {
        name: /stock by location/i,
      })
      expect(within(tablist).getAllByRole('tab')).toHaveLength(2)
      expect(
        await screen.findByRole('button', { name: /add to location/i }),
      ).toBeInTheDocument()

      await user.click(screen.getByRole('tab', { name: 'Cloud Garage' }))

      expect(await screen.findByLabelText(/^packed/i)).toHaveValue(2)
      expect(
        screen.getByRole('button', { name: /remove from location/i }),
      ).toBeInTheDocument()
    })
  })

  it('PackageItem shows no manage link in the top bar', async () => {
    render(<PackageItem />)
    // Present first: the stock form has rendered
    expect(
      await screen.findByRole('spinbutton', { name: /target quantity/i }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('link', { name: /^manage /i }),
    ).not.toBeInTheDocument()
  })
})
