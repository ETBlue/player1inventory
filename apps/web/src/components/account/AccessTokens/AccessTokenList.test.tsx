import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AccessToken } from '@/hooks/useAccessTokens'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { AccessTokenList, type AccessTokenListProps } from '.'

// MCP plan PR 3b, task 3b.2. The list takes its data as props; the hooks
// are tested in `hooks/useAccessTokens.cloud.test.tsx`.

const NOW = new Date('2026-12-07T12:00:00.000Z')
// A made-up token. Never a real one.
const PLAIN = 'p1i_pat_demoDEMOdemoDEMOdemoDEMOdemoDEMOdemoWxYz'
// The command the dialog shows, written out by hand (not built with
// `claudeCodeCommand`), so a broken helper fails these tests.
const COMMAND =
  'claude mcp add --transport http p1i http://localhost:4000/mcp ' +
  `--header "Authorization: Bearer ${PLAIN}"`
// The same command while its row is hidden: only the token part is dots.
const MASKED_COMMAND =
  'claude mcp add --transport http p1i http://localhost:4000/mcp ' +
  '--header "Authorization: Bearer ••••••••"'

// The ACTIVE household is the SECOND in the list, so a dialog that took the
// first one would send the wrong id.
const HOUSEHOLDS: HouseholdChoice[] = [
  {
    __typename: 'HouseholdChoice',
    id: 'hh-chen',
    name: 'Chen flat',
    role: 'member',
    isActive: false,
  },
  {
    __typename: 'HouseholdChoice',
    id: 'hh-lin',
    name: 'the Lin home',
    role: 'owner',
    isActive: true,
  },
]

function token(id: string, overrides: Partial<AccessToken> = {}): AccessToken {
  return {
    __typename: 'AccessToken',
    id,
    name: `Token ${id}`,
    lastFour: 'AbCd',
    createdAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2027-03-06T00:00:00.000Z',
    lastUsedAt: null,
    revokedAt: null,
    household: {
      __typename: 'AccessTokenHousehold',
      id: 'hh-lin',
      name: 'the Lin home',
    },
    hasAccess: true,
    ...overrides,
  }
}

function renderList(props: Partial<AccessTokenListProps> = {}) {
  const onCreate = vi.fn(async (input: { name: string }) => ({
    __typename: 'CreatedAccessToken' as const,
    plainToken: PLAIN,
    token: token('tok-new', { name: input.name }),
  }))
  const onRevoke = vi.fn(async () => {})
  render(
    <AccessTokenList
      view="active"
      tokens={[token('tok-1')]}
      households={HOUSEHOLDS}
      onCreate={onCreate}
      onRevoke={onRevoke}
      now={NOW}
      {...props}
    />,
  )
  return { onCreate, onRevoke }
}

async function openDialogAndName(name: string) {
  const user = userEvent.setup()
  await user.click(screen.getByRole('button', { name: 'New token' }))
  const dialog = await screen.findByRole('dialog')
  await user.type(within(dialog).getByLabelText('Name'), name)
  return { user, dialog }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('AccessTokenList', () => {
  it('user sees that a token can also send name and link suggestions for review', () => {
    // Catalog templates plan PR M2, task M2.2: the MCP tool `suggest_names`;
    // vendor links plan PR V2b: `suggest_links`
    renderList()
    expect(
      screen.getByText(
        /Let an AI agent read your carts and stock, and suggest missing names and store links\. It cannot change anything else\. A household owner or manager reviews each suggestion on the Missing names page or the Suggested links page\./,
      ),
    ).toBeInTheDocument()
  })

  it('user sees each token with its last four characters, household and expiry', () => {
    renderList()

    expect(screen.getByText('Token tok-1')).toBeInTheDocument()
    expect(screen.getByText('p1i_pat_…AbCd')).toBeInTheDocument()
    expect(screen.getByText(/Expires Mar 6, 2027/)).toHaveTextContent(
      'Expires Mar 6, 2027 · Never used',
    )
    // The household name as stored: no `capitalize` anywhere above it
    const household = screen.getByText(/the Lin home/)
    expect(household.closest('.capitalize')).toBeNull()
  })

  it('user sees an empty list when there is no token', () => {
    renderList({ tokens: [] })
    expect(screen.getByText('No tokens yet.')).toBeInTheDocument()
  })

  it('user sees "No access" on a token of a household they left, and can still revoke it', () => {
    renderList({ tokens: [token('tok-gone', { hasAccess: false })] })

    expect(screen.getByText('No access to the Lin home')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Revoke Token tok-gone' }),
    ).toBeInTheDocument()
  })

  it('user sees only active tokens in the Active tab, with a count', () => {
    // Given a revoked, an expired, a "No access" and an open token
    renderList({
      tokens: [
        token('tok-r', { revokedAt: '2026-12-02T00:00:00.000Z' }),
        token('tok-e', { expiresAt: '2026-12-06T00:00:00.000Z' }),
        token('tok-gone', { hasAccess: false }),
        token('tok-open'),
      ],
    })

    // Then the Active tab shows the open one and the "No access" one only
    expect(
      screen.getByRole('heading', { name: 'Active tokens (2)' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Token tok-open')).toBeInTheDocument()
    expect(screen.getByText('Token tok-gone')).toBeInTheDocument()
    expect(screen.queryByText('Token tok-r')).toBeNull()
    expect(screen.queryByText('Token tok-e')).toBeNull()
    expect(screen.getByRole('button', { name: 'New token' })).toBeEnabled()
  })

  it('user sees revoked and expired tokens in the Revoked tab, with no Revoke button and no New token', () => {
    renderList({
      view: 'revoked',
      tokens: [
        token('tok-r', { revokedAt: '2026-12-02T00:00:00.000Z' }),
        token('tok-e', { expiresAt: '2026-12-06T00:00:00.000Z' }),
        token('tok-open'),
      ],
    })

    expect(
      screen.getByRole('heading', {
        name: 'Revoked and expired tokens (2)',
      }),
    ).toBeInTheDocument()
    // The open token is not in this tab
    expect(screen.queryByText('Token tok-open')).toBeNull()
    expect(screen.queryByRole('button', { name: 'New token' })).toBeNull()

    expect(screen.getByText('Revoked')).toBeInTheDocument()
    expect(screen.getByText('Expired')).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Revoke Token tok-r' }),
    ).toBeNull()
    expect(
      screen.queryByRole('button', { name: 'Revoke Token tok-e' }),
    ).toBeNull()
  })

  it('user sees a plain line when nothing is revoked', () => {
    renderList({ view: 'revoked' })
    expect(
      screen.getByText('No revoked or expired tokens.'),
    ).toBeInTheDocument()
  })

  it('user sees the 5 newest tokens, then Show all', async () => {
    const user = userEvent.setup()
    const tokens = Array.from({ length: 7 }, (_, i) => token(`t${i + 1}`))
    renderList({ tokens })

    expect(screen.getByText('Token t5')).toBeInTheDocument()
    expect(screen.queryByText('Token t6')).toBeNull()

    await user.click(screen.getByRole('button', { name: 'Show all (7)' }))

    expect(screen.getByText('Token t7')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show all/ })).toBeNull()
  })

  it('user with 20 open tokens cannot start a new one, and is told why', () => {
    const tokens = Array.from({ length: 20 }, (_, i) => token(`t${i}`))
    renderList({ tokens })

    const button = screen.getByRole('button', { name: 'New token' })
    expect(button).toBeDisabled()
    expect(button).toHaveAccessibleDescription(
      'You have 20 open tokens, the most allowed. Revoke one to make a new one.',
    )
  })

  it('a revoked token does not count toward the limit', () => {
    const tokens = Array.from({ length: 20 }, (_, i) =>
      token(`t${i}`, i === 0 ? { revokedAt: '2026-12-02T00:00:00.000Z' } : {}),
    )
    renderList({ tokens })
    expect(screen.getByRole('button', { name: 'New token' })).toBeEnabled()
  })
})

describe('the new token dialog', () => {
  it('user creates a token for the household they act in by default', async () => {
    // Given the active household is the second one in the list
    const { onCreate } = renderList()

    // When the person names the token and presses Create
    const { user, dialog } = await openDialogAndName('  Claude  ')
    expect(
      within(dialog).getByRole('combobox', { name: 'Household' }),
    ).toHaveTextContent('the Lin home')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    // Then the token reads the active household, for 90 days, with the
    // trimmed name
    expect(onCreate).toHaveBeenCalledWith({
      name: 'Claude',
      expiry: 'DAYS_90',
      householdId: 'hh-lin',
    })
  })

  it('user can pick another household and another expiry', async () => {
    const { onCreate } = renderList()
    const { user, dialog } = await openDialogAndName('Agent')

    await user.click(
      within(dialog).getByRole('combobox', { name: 'Household' }),
    )
    await user.click(await screen.findByRole('option', { name: 'Chen flat' }))
    await user.click(within(dialog).getByRole('combobox', { name: 'Expires' }))
    await user.click(await screen.findByRole('option', { name: 'Never' }))
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    expect(onCreate).toHaveBeenCalledWith({
      name: 'Agent',
      expiry: 'NEVER',
      householdId: 'hh-chen',
    })
  })

  it('keeps Create off while the name is empty or the households load', async () => {
    const user = userEvent.setup()
    renderList({ households: undefined })
    await user.click(screen.getByRole('button', { name: 'New token' }))
    const dialog = await screen.findByRole('dialog')
    const create = within(dialog).getByRole('button', { name: 'Create' })

    expect(create).toBeDisabled()
    await user.type(within(dialog).getByLabelText('Name'), 'Claude')
    // Still off: no household to read yet
    expect(create).toBeDisabled()
  })

  it('user sees the token once; after Done it is gone, also when the dialog opens again', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    // The token shows once, hidden at first, with the warning and the
    // server URL. The real token is not on the page until Show token
    const field = await within(dialog).findByLabelText('Your token')
    expect(field).toHaveValue('••••••••')
    expect(document.body.innerHTML).not.toContain(PLAIN)
    await user.click(within(dialog).getByRole('button', { name: 'Show token' }))
    expect(field).toHaveValue(PLAIN)
    expect(
      within(dialog).getByText(
        'Copy your token now. You will not see it again.',
      ),
    ).toBeInTheDocument()
    expect(within(dialog).getByLabelText('Server URL')).toHaveValue(
      'http://localhost:4000/mcp',
    )

    // When the person presses Done
    await user.click(within(dialog).getByRole('button', { name: 'Done' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())

    // Then the token is nowhere on the page
    expect(document.body.innerHTML).not.toContain(PLAIN)

    // And opening the dialog again shows the empty form, not the token
    await user.click(screen.getByRole('button', { name: 'New token' }))
    const again = await screen.findByRole('dialog')
    expect(within(again).getByLabelText('Name')).toHaveValue('')
    expect(within(again).queryByLabelText('Your token')).toBeNull()
    expect(document.body.innerHTML).not.toContain(PLAIN)
  })

  it('user can copy the token, and hears that it was copied', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    // After `userEvent.setup()`, which puts its own clipboard stub in place
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await within(dialog).findByLabelText('Your token')

    await user.click(within(dialog).getByRole('button', { name: 'Copy token' }))

    expect(writeText).toHaveBeenCalledWith(PLAIN)
    // Three status lines: the token's says Token copied, the others say nothing
    const [tokenStatus, urlStatus, commandStatus] =
      within(dialog).getAllByRole('status')
    expect(tokenStatus).toHaveTextContent(/^Token copied\.$/)
    expect(urlStatus).toBeEmptyDOMElement()
    expect(commandStatus).toBeEmptyDOMElement()
  })

  it('user sees the Claude Code command with the server URL and the token', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    // The command field holds the whole one-line command. Hidden at first,
    // only the token part is dots
    const field = await within(dialog).findByLabelText('Claude Code command')
    expect(field).toHaveValue(MASKED_COMMAND)
    // Show command shows the real command, and leaves the token row hidden:
    // each row has its own toggle
    await user.click(
      within(dialog).getByRole('button', { name: 'Show command' }),
    )
    expect(field).toHaveValue(COMMAND)
    expect(within(dialog).getByLabelText('Your token')).toHaveValue('••••••••')
    expect(field).toHaveAccessibleDescription(
      'Paste it in a terminal to add this server to Claude Code.',
    )
  })

  it('user can copy the command, and hears that the command was copied', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    // After `userEvent.setup()`, which puts its own clipboard stub in place
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await within(dialog).findByLabelText('Claude Code command')

    await user.click(
      within(dialog).getByRole('button', { name: 'Copy command' }),
    )

    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith(COMMAND)
    const [tokenStatus, urlStatus, commandStatus] =
      within(dialog).getAllByRole('status')
    expect(commandStatus).toHaveTextContent(/^Command copied\.$/)
    expect(tokenStatus).toBeEmptyDOMElement()
    expect(urlStatus).toBeEmptyDOMElement()

    // When the token is copied after it, only the token's line speaks
    await user.click(within(dialog).getByRole('button', { name: 'Copy token' }))
    expect(tokenStatus).toHaveTextContent(/^Token copied\.$/)
    expect(commandStatus).toBeEmptyDOMElement()
  })

  it('user is told to copy the command by hand when copying fails, and the real command is shown and selected', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    // No Clipboard API and no execCommand: both ways fail
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    const field = (await within(dialog).findByLabelText(
      'Claude Code command',
    )) as HTMLTextAreaElement

    await user.click(
      within(dialog).getByRole('button', { name: 'Copy command' }),
    )

    expect(within(dialog).getAllByRole('status')[2]).toHaveTextContent(
      'Could not copy. Select the command and copy it by hand.',
    )
    expect(field).toHaveValue(COMMAND)
    expect(field).toHaveFocus()
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe(COMMAND.length)
  })

  it('user can copy the server URL, and hears that the server URL was copied', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    // After `userEvent.setup()`, which puts its own clipboard stub in place
    const writeText = vi.fn(async () => {})
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    await within(dialog).findByLabelText('Server URL')

    await user.click(
      within(dialog).getByRole('button', { name: 'Copy server URL' }),
    )

    // Then only the server URL is copied, not the token or the command
    expect(writeText).toHaveBeenCalledTimes(1)
    expect(writeText).toHaveBeenCalledWith('http://localhost:4000/mcp')
    const [tokenStatus, urlStatus, commandStatus] =
      within(dialog).getAllByRole('status')
    expect(urlStatus).toHaveTextContent(/^Server URL copied\.$/)
    expect(tokenStatus).toBeEmptyDOMElement()
    expect(commandStatus).toBeEmptyDOMElement()
  })

  it('user is told to copy the server URL by hand when copying fails, and the URL is selected', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    // No Clipboard API and no execCommand: both ways fail
    Object.defineProperty(navigator, 'clipboard', {
      value: undefined,
      configurable: true,
    })
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    const field = (await within(dialog).findByLabelText(
      'Server URL',
    )) as HTMLInputElement

    await user.click(
      within(dialog).getByRole('button', { name: 'Copy server URL' }),
    )

    expect(within(dialog).getAllByRole('status')[1]).toHaveTextContent(
      'Could not copy. Select the server URL and copy it by hand.',
    )
    expect(field).toHaveFocus()
    expect(field.selectionStart).toBe(0)
    expect(field.selectionEnd).toBe('http://localhost:4000/mcp'.length)
  })

  it('user finds each Copy button in the row of the field it copies, and Done alone at the right of the footer', async () => {
    renderList()
    const { user, dialog } = await openDialogAndName('Claude')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    const token = await within(dialog).findByLabelText('Your token')
    const url = within(dialog).getByLabelText('Server URL')
    const command = within(dialog).getByLabelText('Claude Code command')

    // Each icon button is in the row of its field
    const rows: [HTMLElement, string[]][] = [
      [token, ['Show token', 'Copy token']],
      [url, ['Copy server URL']],
      [command, ['Show command', 'Copy command']],
    ]
    for (const [field, names] of rows) {
      const row = field.closest('[data-copy-row]') as HTMLElement
      expect(
        within(row)
          .getAllByRole('button')
          .map((b) => b.getAttribute('aria-label')),
      ).toEqual(names)
      // Icon only: no visible text. The name and the tooltip say it
      for (const name of names) {
        const button = within(row).getByRole('button', { name })
        expect(button).toHaveTextContent(/^$/)
        expect(button).toHaveAttribute('title', name)
      }
    }
    // The command is a one-line field now, not a text area
    expect(command.tagName).toBe('INPUT')

    // Done is the only footer button, pushed to the right
    const done = within(dialog).getByRole('button', { name: 'Done' })
    const footer = done.parentElement as HTMLElement
    expect(within(footer).getAllByRole('button')).toEqual([done])
    expect(footer).toHaveClass('justify-end')
  })

  it('stays on the form when the server refuses the create', async () => {
    const onCreate = vi.fn(async () => {
      throw new Error('refused')
    })
    renderList({ onCreate })
    const { user, dialog } = await openDialogAndName('Claude')

    await user.click(within(dialog).getByRole('button', { name: 'Create' }))

    await waitFor(() =>
      expect(
        within(dialog).getByRole('button', { name: 'Create' }),
      ).toBeEnabled(),
    )
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Claude')
    expect(within(dialog).queryByLabelText('Your token')).toBeNull()
  })
})

describe('revoke', () => {
  it('user is asked first, then the token is revoked and focus moves to the list heading', async () => {
    const user = userEvent.setup()
    const { onRevoke } = renderList()

    // When the person presses Revoke
    await user.click(screen.getByRole('button', { name: 'Revoke Token tok-1' }))

    // Then a confirm asks first, and nothing is revoked yet
    const confirm = await screen.findByRole('alertdialog')
    expect(within(confirm).getByText('Revoke Token tok-1?')).toBeInTheDocument()
    expect(
      within(confirm).getByText('An agent using it stops working at once.'),
    ).toBeInTheDocument()
    expect(onRevoke).not.toHaveBeenCalled()

    // When they confirm
    await user.click(within(confirm).getByRole('button', { name: 'Revoke' }))

    // Then the token is revoked and focus is on the heading
    expect(onRevoke).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'tok-1' }),
    )
    await waitFor(() =>
      expect(
        screen.getByRole('heading', { name: /^Active tokens/ }),
      ).toHaveFocus(),
    )
  })

  it('Cancel revokes nothing', async () => {
    const user = userEvent.setup()
    const { onRevoke } = renderList()
    await user.click(screen.getByRole('button', { name: 'Revoke Token tok-1' }))
    const confirm = await screen.findByRole('alertdialog')
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }))
    expect(onRevoke).not.toHaveBeenCalled()
  })
})
