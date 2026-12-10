import { composeStories } from '@storybook/react'
import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as stories from './HouseholdSwitcher.stories'

// `.run()`, not `render(<Story />)`: only `.run()` calls the meta's
// `beforeEach`, which sets cloud mode (in local mode the switcher renders
// nothing), and the story's `play`, which opens the dialog.
//
// The stories answer through `MockedProvider`, so the real generated hooks
// and Apollo React hooks must run. `src/test/setup.ts` stubs both; this file
// puts the real modules back.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

const {
  OneHousehold,
  TwoHouseholds,
  OtherPicked,
  LongName,
  Loading,
  LoadError,
  Switching,
  CreateDialogOpen,
  Card,
} = composeStories(stories)

afterEach(() => localStorage.removeItem('data-mode'))

async function dialog() {
  return screen.findByRole('dialog', { name: 'Switch household' })
}

describe('HouseholdSwitcher stories smoke tests', () => {
  it('OneHousehold lists that household and Create new', async () => {
    await OneHousehold.run()
    const list = await dialog()
    expect(within(list).getAllByRole('radio')).toHaveLength(1)
    expect(
      within(list).getByRole('button', { name: 'Create new' }),
    ).toBeInTheDocument()
  })

  it('TwoHouseholds checks the current one, with Switch off', async () => {
    await TwoHouseholds.run()
    const list = await dialog()
    expect(
      within(list).getByRole('radio', { name: /the Lin home/ }),
    ).toBeChecked()
    expect(
      within(list).getByRole('radio', { name: /Chen flat/ }),
    ).not.toBeChecked()
    expect(within(list).getByRole('button', { name: 'Switch' })).toBeDisabled()
  })

  it('OtherPicked turns Switch on', async () => {
    await OtherPicked.run()
    const list = await dialog()
    expect(within(list).getByRole('radio', { name: /Chen flat/ })).toBeChecked()
    expect(within(list).getByRole('button', { name: 'Switch' })).toBeEnabled()
  })

  it('LongName shows the whole long name', async () => {
    await LongName.run()
    const list = await dialog()
    expect(
      within(list).getByText(
        'The Lin family household on Roosevelt Road, second floor, back door',
      ),
    ).toBeInTheDocument()
  })

  it('Loading shows the loading line', async () => {
    await Loading.run()
    const list = await dialog()
    expect(within(list).getByText('Loading households…')).toBeInTheDocument()
  })

  it('LoadError shows the error line', async () => {
    await LoadError.run()
    const list = await dialog()
    expect(
      within(list).getByText('Could not load your households.'),
    ).toBeInTheDocument()
  })

  it('Switching keeps the dialog open with every row off', async () => {
    await Switching.run()
    const list = await dialog()
    await waitFor(() => {
      for (const row of within(list).getAllByRole('radio')) {
        expect(row).toBeDisabled()
      }
    })
  })

  it('CreateDialogOpen shows the create dialog', async () => {
    await CreateDialogOpen.run()
    const create = await screen.findByRole('dialog', {
      name: 'Create a new household',
    })
    expect(within(create).getByLabelText('Household name')).toBeInTheDocument()
  })

  it('Card shows the accordion button', async () => {
    await Card.run()
    expect(
      await screen.findByRole('button', {
        name: 'Switch to… Move to another household, or create one',
      }),
    ).toBeInTheDocument()
  })
})
