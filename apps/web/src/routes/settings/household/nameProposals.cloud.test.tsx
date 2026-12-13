// The name proposals dropdown on the Info tabs, in cloud mode (catalog
// templates plan PR M2c). The real route tree, the real generated hooks and
// real Apollo through `MockedProvider`, with the fixtures of the Missing
// names page (`nameSuggestionFixtures.ts`):
// - 咖哩飯 (TW only, a recipe): "Curry rice" (pending) from a gone account,
// - Costco (EN only, a vendor): the template gives 好市多, no AI suggestion,
// - Milk (EN only, an item): the template gives 牛奶, Bea's agent sent 鮮奶.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { GetItemDocument, ItemStocksForItemDocument } from '@/generated/graphql'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { cloudItem } from '@/test/cloudFixtures'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import { suggestionPageMocks } from '@/test/nameSuggestionFixtures'

// The real generated hooks and Apollo React hooks, so `MockedProvider`
// takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

function renderPage(path: string, role: 'manager' | 'member' = 'manager') {
  onTestFinished(cloudRoleStorySetup())
  render(
    <CloudRolePage
      path={path}
      householdRole={role}
      mocks={[
        ...suggestionPageMocks(),
        // The item page reads its item and its stock rows on their own
        {
          request: {
            query: GetItemDocument,
            variables: { id: 'item-names-milk' },
          },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: { data: { item: cloudItem('item-names-milk', 'Milk') } },
        },
        {
          request: {
            query: ItemStocksForItemDocument,
            variables: { itemId: 'item-names-milk' },
          },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: { data: { itemStocksForItem: [] } },
        },
      ]}
    />,
  )
}

describe('name proposals on the Info tabs (cloud)', APP_TEST_TIMEOUT, () => {
  it('user can pick the AI suggestion for an empty recipe name, and it is not saved yet', async () => {
    // Given a manager on the Info tab of 咖哩飯, which has no EN name
    const user = userEvent.setup()
    renderPage('/settings/household/recipes/recipe-names-curry')
    const field = await screen.findByRole(
      'combobox',
      { name: /^name$/i },
      APP_LOAD_WAIT,
    )
    expect(field).toHaveValue('')

    // When they focus the field, the AI suggestion shows with its source
    await user.click(field)
    const option = await screen.findByRole('option', { name: /Curry rice/ })
    // A gone account: "AI" alone
    expect(option).toHaveTextContent(/^Curry rice AI$/)

    // And a click puts it in the field, as an unsaved change
    await user.click(option)
    expect(field).toHaveValue('Curry rice')
    expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled()
  })

  it('user sees the template proposal in the fold input of an empty vendor name', async () => {
    const user = userEvent.setup()
    renderPage('/settings/household/vendors/vendor-names-costco')
    // The EN name is filled: no dropdown on it
    const en = await screen.findByRole(
      'combobox',
      { name: /^name$/i },
      APP_LOAD_WAIT,
    )
    await waitFor(() => expect(en).toHaveValue('Costco'))
    await user.click(en)
    expect(
      screen.queryByRole('listbox', { name: /proposals/i }),
    ).not.toBeInTheDocument()

    // The empty TW name has the template proposal
    const tw = screen.getByRole('combobox', {
      name: 'Name (Traditional Chinese)',
    })
    await user.click(tw)
    const list = await screen.findByRole('listbox', {
      name: 'Proposals for the Traditional Chinese name',
    })
    expect(within(list).getByRole('option')).toHaveTextContent(
      '好市多 Template',
    )
  })

  it('user sees the AI suggestion and the template proposal for an empty item name', async () => {
    const user = userEvent.setup()
    renderPage('/items/item-names-milk')
    const tw = await screen.findByRole(
      'combobox',
      { name: 'Name (Traditional Chinese)' },
      APP_LOAD_WAIT,
    )
    await user.click(tw)
    const list = await screen.findByRole('listbox', {
      name: 'Proposals for the Traditional Chinese name',
    })
    await waitFor(() =>
      expect(
        within(list)
          .getAllByRole('option')
          .map((option) => option.textContent),
      ).toEqual(['鮮奶 AI: Bea Member', '牛奶 Template']),
    )
  })

  it('a household member gets no dropdown', async () => {
    const user = userEvent.setup()
    renderPage('/settings/household/recipes/recipe-names-curry', 'member')
    // Something present first: the read-only note and the read-only field
    await screen.findByText(
      'Only a household owner or manager can change this.',
      undefined,
      APP_LOAD_WAIT,
    )
    const field = screen.getByRole('textbox', { name: /^name$/i })
    await user.click(field)
    expect(screen.queryByRole('combobox', { name: /^name$/i })).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
  })
})
