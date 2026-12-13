// The "Missing names" page in cloud mode with stored AI suggestions
// (catalog templates design 9.6; plan PR M2, task M2.1). The real route
// tree, the real generated hooks and real Apollo through `MockedProvider`,
// so every write is checked by the variables the server would get.
//
// The household has:
// - Milk (EN only): the template gives 牛奶, and Bea's agent sent 鮮奶,
// - 豆腐 (TW only): the template gives Tofu; a rejected suggestion
//   "Bean curd" waits in the Rejected list,
// - Costco (EN only, a vendor): the template gives 好市多, no AI suggestion,
// - 咖哩飯 (TW only, a recipe): no template row; an AI suggestion
//   "Curry rice" from an account that is gone.
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import {
  ApplyNamesDocument,
  RejectNameSuggestionsDocument,
  RestoreNameSuggestionsDocument,
} from '@/generated/graphql'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'
import {
  PENDING_SUGGESTIONS,
  REJECTED_SUGGESTIONS,
  suggestionPageMocks,
} from '@/test/nameSuggestionFixtures'

// The real generated hooks and Apollo React hooks, so `MockedProvider`
// takes effect. `setup.ts` stubs both for every other test.
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

type Calls = {
  apply: unknown[]
  reject: unknown[]
  restore: unknown[]
}

/** The page as a manager (or `role`), with the three writes recorded. */
function renderPage(
  role: 'manager' | 'member' = 'manager',
  applyAnswer = { filled: 1, skipped: [] as string[] },
) {
  onTestFinished(cloudRoleStorySetup())
  const calls: Calls = { apply: [], reject: [], restore: [] }
  // What the server holds: the ids rejected and restored by this test
  const rejectedIds = new Set<string>()
  const restoredIds = new Set<string>()
  const mocks = [
    ...suggestionPageMocks({
      pending: () => [
        ...PENDING_SUGGESTIONS.filter(
          (row) => !rejectedIds.has(row.id) || restoredIds.has(row.id),
        ),
        ...REJECTED_SUGGESTIONS.filter((row) => restoredIds.has(row.id)).map(
          (row) => ({ ...row, state: 'pending', rejectedAt: null }),
        ),
      ],
      rejected: () => [
        ...REJECTED_SUGGESTIONS.filter((row) => !restoredIds.has(row.id)),
        ...PENDING_SUGGESTIONS.filter(
          (row) => rejectedIds.has(row.id) && !restoredIds.has(row.id),
        ).map((row) => ({
          ...row,
          state: 'rejected',
          rejectedAt: '2026-12-13T10:00:00.000Z',
        })),
      ],
    }),
    {
      request: { query: ApplyNamesDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { fills: unknown }) => {
        calls.apply.push(variables.fills)
        return {
          data: {
            applyNames: { __typename: 'ApplyNamesResult', ...applyAnswer },
          },
        }
      },
    },
    {
      request: { query: RejectNameSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.reject.push(variables.ids)
        for (const id of variables.ids) rejectedIds.add(id)
        return { data: { rejectNameSuggestions: 1 } }
      },
    },
    {
      request: { query: RestoreNameSuggestionsDocument, variables: () => true },
      maxUsageCount: Number.POSITIVE_INFINITY,
      result: (variables: { ids: string[] }) => {
        calls.restore.push(variables.ids)
        for (const id of variables.ids) restoredIds.add(id)
        return { data: { restoreNameSuggestions: 1 } }
      },
    },
  ]
  render(
    <CloudRolePage
      path="/settings/household/names"
      householdRole={role}
      mocks={mocks}
    />,
  )
  return calls
}

async function findField(name: string) {
  return screen.findByRole('textbox', { name }, APP_LOAD_WAIT)
}

describe(
  'the Missing names page with AI suggestions (cloud)',
  APP_TEST_TIMEOUT,
  () => {
    it('user sees the AI suggestion and the template proposal, and can pick one', async () => {
      const user = userEvent.setup()
      renderPage()

      // Then the field starts with the AI text, and both proposals show
      const field = await findField('TW name of Milk')
      await waitFor(() => expect(field).toHaveValue('鮮奶'))
      expect(screen.getByText('AI: Bea Member')).toBeInTheDocument()
      const useAi = screen.getByRole('button', {
        name: 'Use the AI suggestion for the TW name of Milk',
      })
      const useTemplate = screen.getByRole('button', {
        name: 'Use the template proposal for the TW name of Milk',
      })
      expect(useAi).toHaveAttribute('aria-pressed', 'true')

      // When the user picks the template proposal
      await user.click(useTemplate)

      // Then the field holds it
      expect(field).toHaveValue('牛奶')
      expect(useTemplate).toHaveAttribute('aria-pressed', 'true')
      expect(useAi).toHaveAttribute('aria-pressed', 'false')
      // And a suggestion from a gone account says only "AI"
      expect(await findField('EN name of 咖哩飯')).toHaveValue('Curry rice')
      expect(screen.getByText('AI')).toBeInTheDocument()
    })

    it('user can approve a template proposal, and it goes through applyNames', async () => {
      const user = userEvent.setup()
      const calls = renderPage()
      await findField('TW name of Costco')

      // When the user approves the template proposal for Costco
      await user.click(
        screen.getByRole('button', { name: 'Approve the TW name of Costco' }),
      )

      // Then ONE applyNames carries it, with no suggestion id
      await waitFor(() => expect(calls.apply).toHaveLength(1))
      expect(calls.apply[0]).toEqual([
        {
          kind: 'vendor',
          targetId: 'vendor-names-costco',
          field: 'names',
          lang: 'tw',
          text: '好市多',
        },
      ])
      expect(await screen.findByText('Saved 1 name.')).toBeInTheDocument()
    })

    it('user can approve all shown in one call, and sees the names filled by someone else', async () => {
      const user = userEvent.setup()
      const calls = renderPage('manager', { filled: 3, skipped: ['sug-milk'] })
      await findField('TW name of Milk')

      await user.click(
        screen.getByRole('button', { name: 'Approve all shown' }),
      )

      // Then one call holds the four lines; the AI lines name their suggestion
      await waitFor(() => expect(calls.apply).toHaveLength(1))
      const fills = calls.apply[0] as Array<Record<string, unknown>>
      expect(fills).toHaveLength(4)
      expect(fills).toContainEqual({
        kind: 'item',
        targetId: 'item-names-milk',
        field: 'names',
        lang: 'tw',
        text: '鮮奶',
        suggestionId: 'sug-milk',
      })
      expect(fills).toContainEqual({
        kind: 'recipe',
        targetId: 'recipe-names-curry',
        field: 'names',
        lang: 'en',
        text: 'Curry rice',
        suggestionId: 'sug-curry',
      })
      expect(
        await screen.findByText(
          'Saved 3 names. 1 name was filled by someone else in the meantime.',
        ),
      ).toBeInTheDocument()
    })

    it('user can reject an AI suggestion: it is rejected on the server', async () => {
      const user = userEvent.setup()
      const calls = renderPage()
      const field = await findField('TW name of Milk')
      await waitFor(() => expect(field).toHaveValue('鮮奶'))

      await user.click(
        screen.getByRole('button', {
          name: 'Reject the proposal for the TW name of Milk',
        }),
      )

      await waitFor(() => expect(calls.reject).toEqual([['sug-milk']]))
      // And the field is empty, the line stays (the name is still missing)
      expect(field).toHaveValue('')
      expect(calls.apply).toHaveLength(0)
    })

    it('user can reject an AI suggestion, find it under Rejected, and restore it to Waiting', async () => {
      const user = userEvent.setup()
      renderPage()
      const field = await findField('TW name of Milk')
      await waitFor(() => expect(field).toHaveValue('鮮奶'))

      // When the user rejects it, then opens the Rejected list
      await user.click(
        screen.getByRole('button', {
          name: 'Reject the proposal for the TW name of Milk',
        }),
      )
      await user.click(screen.getByRole('button', { name: 'Rejected' }))

      // Then it is listed there (the list was read again after the write)
      const restore = await screen.findByRole('button', {
        name: 'Restore the suggestion for the TW name of Milk',
      })
      expect(screen.getByText('鮮奶')).toBeInTheDocument()

      // When the user restores it and goes back to Waiting
      await user.click(restore)
      await screen.findByText('The suggestion is back in Waiting.')
      await user.click(screen.getByRole('button', { name: 'Waiting' }))

      // Then the line shows the AI text again
      expect(await findField('TW name of Milk')).toHaveValue('鮮奶')
      expect(screen.getByText('AI: Bea Member')).toBeInTheDocument()
    })

    it('user sees the Rejected list with who sent each one and when, and can restore one', async () => {
      const user = userEvent.setup()
      const calls = renderPage()
      await findField('TW name of Milk')

      // When the user shows the Rejected list
      await user.click(screen.getByRole('button', { name: 'Rejected' }))

      // Then the rejected suggestion shows with its sender and date
      expect(
        screen.getByText('Rejected suggestions are deleted after 30 days.'),
      ).toBeInTheDocument()
      const main = screen.getByRole('main')
      expect(await within(main).findByText('Bean curd')).toBeInTheDocument()
      expect(
        within(main).getByText(/Sent by Bea Member · rejected on Dec 10, 2026/),
      ).toBeInTheDocument()
      // And no text field and no Approve: it is a list to restore from
      expect(within(main).queryByRole('textbox')).toBeNull()

      // When the user restores it
      await user.click(
        screen.getByRole('button', {
          name: 'Restore the suggestion for the EN name of 豆腐',
        }),
      )

      // Then restoreNameSuggestions gets its id
      await waitFor(() => expect(calls.restore).toEqual([['rej-tofu']]))
      expect(
        await screen.findByText('The suggestion is back in Waiting.'),
      ).toBeInTheDocument()
    })

    it('household member sees both lists read only', async () => {
      const user = userEvent.setup()
      renderPage('member')
      const main = await screen.findByRole('main', {}, APP_LOAD_WAIT)
      // The data first: the AI text shows, as text
      expect(
        await within(main).findByText('鮮奶', {}, APP_LOAD_WAIT),
      ).toBeInTheDocument()
      expect(
        within(main).queryByRole('button', { name: /^Use the/ }),
      ).toBeNull()
      expect(
        within(main).queryByRole('button', { name: /^Approve/ }),
      ).toBeNull()

      await user.click(within(main).getByRole('button', { name: 'Rejected' }))

      expect(await within(main).findByText('Bean curd')).toBeInTheDocument()
      expect(
        within(main).queryByRole('button', { name: /^Restore/ }),
      ).toBeNull()
    })
  },
)
