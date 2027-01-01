import type { Meta, StoryObj } from '@storybook/react'
import { fn, screen, userEvent } from 'storybook/test'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { NewAccessTokenDialog } from '.'

// The REAL new token dialog (MCP plan PR 3b). `onCreate` answers at once
// with a made-up token. Demo data only: never a real token.

const households: HouseholdChoice[] = [
  {
    __typename: 'HouseholdChoice',
    id: 'hh-cabin',
    name: 'Lake cabin',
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

const meta = {
  title: 'Components/Account & Data/NewAccessTokenDialog',
  component: NewAccessTokenDialog,
  args: {
    onClose: fn(),
    households,
    onCreate: fn(async (input) => ({
      __typename: 'CreatedAccessToken' as const,
      plainToken: 'p1i_pat_DEMOonlyNotARealToken0000000000000000000',
      token: {
        __typename: 'AccessToken' as const,
        id: 'tok-new',
        name: input.name,
        lastFour: '0000',
        createdAt: new Date().toISOString(),
        expiresAt: null,
        lastUsedAt: null,
        revokedAt: null,
        household: {
          __typename: 'AccessTokenHousehold' as const,
          id: input.householdId,
          name: 'the Lin home',
        },
        hasAccess: true,
      },
    })),
  },
} satisfies Meta<typeof NewAccessTokenDialog>

export default meta
type Story = StoryObj<typeof meta>

/** The form: 90 days and the household the person acts in, chosen. */
export const NewTokenDialog: Story = {}

/** While the households load: the select waits and Create is off. */
export const HouseholdsLoading: Story = {
  args: { households: undefined },
}

async function createToken() {
  const user = userEvent.setup()
  // EN or TW, so the story works with the locale toolbar too
  await user.type(await screen.findByLabelText(/^(Name|名稱)$/), 'Claude Code')
  await user.click(screen.getByRole('button', { name: /^(Create|建立)$/ }))
  await screen.findByLabelText(/^(Your token|你的權杖)$/)
  await screen.findByLabelText(/^(Claude Code command|Claude Code 指令)$/)
}

/**
 * After Create: the token, shown once and hidden, with Show and Copy joined
 * to its field; the server URL with Copy; the Claude Code command, hidden
 * only in its token part, with its own Show and Copy; and Done alone at the
 * right of the footer.
 */
export const TokenShownOnce: Story = {
  play: createToken,
}

/** The same, after Show token and Show command. */
export const TokenRevealed: Story = {
  play: async () => {
    await createToken()
    const user = userEvent.setup()
    await user.click(
      screen.getByRole('button', { name: /^(Show token|顯示權杖)$/ }),
    )
    await user.click(
      screen.getByRole('button', { name: /^(Show command|顯示指令)$/ }),
    )
  },
}
