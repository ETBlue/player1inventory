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
import { ApplyNamesDocument, UpdateRecipeDocument } from '@/generated/graphql'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { cloudNames, cloudRecipe } from '@/test/cloudFixtures'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import {
  milkItemPageMocks,
  suggestionPageMocks,
} from '@/test/nameSuggestionFixtures'

// The real generated hooks and Apollo React hooks, so `MockedProvider`
// takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

type Writes = { updateRecipe: unknown[]; applyNames: unknown[] }

function renderPage(
  path: string,
  role: 'manager' | 'member' = 'manager',
  options: { applyFails?: boolean; skipped?: string[] } = {},
): Writes {
  onTestFinished(cloudRoleStorySetup())
  const writes: Writes = { updateRecipe: [], applyNames: [] }
  render(
    <CloudRolePage
      path={path}
      householdRole={role}
      mocks={[
        ...suggestionPageMocks(),
        ...milkItemPageMocks(),
        {
          request: { query: UpdateRecipeDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: (variables: Record<string, unknown>) => {
            writes.updateRecipe.push(variables)
            return {
              data: {
                updateRecipe: {
                  ...cloudRecipe('recipe-names-curry', '咖哩飯'),
                  names: cloudNames('咖哩飯'),
                },
              },
            }
          },
        },
        {
          request: { query: ApplyNamesDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: (variables: { fills: unknown }) => {
            writes.applyNames.push(variables.fills)
            if (options.applyFails) {
              return { errors: [{ message: 'refused' }] }
            }
            return {
              data: {
                applyNames: {
                  __typename: 'ApplyNamesResult',
                  filled: options.skipped?.length ? 0 : 1,
                  skipped: options.skipped ?? [],
                },
              },
            }
          },
        },
      ]}
    />,
  )
  return writes
}

/** Picks "Curry rice" for 咖哩飯's empty EN name and presses Save. */
async function pickCurryRiceAndSave(user: ReturnType<typeof userEvent.setup>) {
  const field = await screen.findByRole(
    'combobox',
    { name: /^name$/i },
    APP_LOAD_WAIT,
  )
  await user.click(field)
  await user.click(await screen.findByRole('option', { name: /Curry rice/ }))
  await user.click(screen.getByRole('button', { name: /^save$/i }))
  return field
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

  it('user saves a picked AI suggestion through applyNames, with its suggestion id, like Approve', async () => {
    // Given a manager who picked the AI suggestion for 咖哩飯's empty EN name
    const user = userEvent.setup()
    const writes = renderPage('/settings/household/recipes/recipe-names-curry')

    // When they press Save
    await pickCurryRiceAndSave(user)

    // Then the recipe's own write leaves EN out, so it is written once
    await waitFor(() => expect(writes.applyNames).toHaveLength(1))
    expect(writes.updateRecipe).toHaveLength(1)
    expect(writes.updateRecipe[0]).toMatchObject({
      names: [{ lang: 'tw', value: '咖哩飯' }],
    })
    // And applyNames fills EN with the suggestion's id, as Approve does
    expect(writes.applyNames[0]).toEqual([
      {
        kind: 'recipe',
        targetId: 'recipe-names-curry',
        field: 'names',
        lang: 'en',
        text: 'Curry rice',
        suggestionId: 'sug-curry',
      },
    ])
  })

  it('user who edits the picked AI text still sends the suggestion id, like the Missing names page', async () => {
    const user = userEvent.setup()
    const writes = renderPage('/settings/household/recipes/recipe-names-curry')
    const field = await screen.findByRole(
      'combobox',
      { name: /^name$/i },
      APP_LOAD_WAIT,
    )
    await user.click(field)
    await user.click(await screen.findByRole('option', { name: /Curry rice/ }))
    await user.type(field, 's')
    await user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(writes.applyNames).toHaveLength(1))
    expect(writes.applyNames[0]).toEqual([
      expect.objectContaining({
        text: 'Curry rices',
        suggestionId: 'sug-curry',
      }),
    ])
  })

  it('user who types a name with no pick saves it with the normal Save only', async () => {
    const user = userEvent.setup()
    const writes = renderPage('/settings/household/recipes/recipe-names-curry')
    const field = await screen.findByRole(
      'combobox',
      { name: /^name$/i },
      APP_LOAD_WAIT,
    )
    await user.type(field, 'Curry')
    await user.click(screen.getByRole('button', { name: /^save$/i }))
    await waitFor(() => expect(writes.updateRecipe).toHaveLength(1))
    expect(writes.updateRecipe[0]).toMatchObject({
      names: [
        { lang: 'en', value: 'Curry' },
        { lang: 'tw', value: '咖哩飯' },
      ],
    })
    expect(writes.applyNames).toHaveLength(0)
  })

  it('user sees one error when applyNames fails, and the name stays unsaved', async () => {
    const user = userEvent.setup()
    const writes = renderPage(
      '/settings/household/recipes/recipe-names-curry',
      'manager',
      { applyFails: true },
    )
    const field = await pickCurryRiceAndSave(user)
    await waitFor(() => expect(writes.applyNames).toHaveLength(1))
    // The page's Save is on again: the EN name is an unsaved change
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /^save$/i })).toBeEnabled(),
    )
    expect(field).toHaveValue('Curry rice')
  })
})
