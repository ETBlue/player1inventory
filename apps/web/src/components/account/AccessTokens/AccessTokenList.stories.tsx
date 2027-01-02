import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import type { AccessToken } from '@/hooks/useAccessTokens'
import type { HouseholdChoice } from '@/hooks/useMyHouseholds'
import { AccessTokenList } from '.'

// The REAL access tokens card (MCP plan PR 3b). Demo data only: made-up
// token names, households and last four characters. The dates are set from
// "now", so "Last used 2 days ago" stays true on any day.

const DAY = 24 * 60 * 60 * 1000
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString()

const households: HouseholdChoice[] = [
  {
    __typename: 'HouseholdChoice',
    id: 'hh-lin',
    name: 'the Lin home',
    role: 'owner',
    isActive: true,
  },
  {
    __typename: 'HouseholdChoice',
    id: 'hh-cabin',
    name: 'Lake cabin',
    role: 'member',
    isActive: false,
  },
]

function token(
  id: string,
  name: string,
  overrides: Partial<AccessToken> = {},
): AccessToken {
  return {
    __typename: 'AccessToken',
    id,
    name,
    lastFour: 'Qx7d',
    createdAt: at(-10),
    expiresAt: at(80),
    lastUsedAt: at(-2),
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

const meta = {
  title: 'Components/Account & Data/AccessTokenList',
  component: AccessTokenList,
  args: {
    view: 'active',
    tokens: [],
    households,
    onCreate: fn(async (input) => ({
      __typename: 'CreatedAccessToken' as const,
      plainToken: 'p1i_pat_DEMOonlyNotARealToken0000000000000000000',
      token: token('tok-new', input.name),
    })),
    onRevoke: fn(async () => {}),
  },
  parameters: { layout: 'padded' },
} satisfies Meta<typeof AccessTokenList>

export default meta
type Story = StoryObj<typeof meta>

/** No token yet. */
export const Empty: Story = {}

/** Three open tokens, two households, never used and never expiring too. */
export const SeveralTokens: Story = {
  args: {
    tokens: [
      token('t1', 'Claude Code on my laptop'),
      token('t2', 'Shopping agent', {
        lastFour: 'b2Zk',
        expiresAt: null,
        lastUsedAt: null,
      }),
      token('t3', 'Cabin helper', {
        lastFour: 'P0wE',
        household: {
          __typename: 'AccessTokenHousehold',
          id: 'hh-cabin',
          name: 'Lake cabin',
        },
      }),
    ],
  },
}

const mixed = [
  token('t1', 'Claude Code on my laptop'),
  token('t2', 'Old agent', { lastFour: 'r3vK', revokedAt: at(-1) }),
  token('t3', 'Trial', { lastFour: 'eXp1', expiresAt: at(-3) }),
]

/** The Active tab of a mix: only the open token shows. */
export const ActiveOfMixed: Story = {
  args: { tokens: mixed },
}

/**
 * The Revoked tab of the same mix: the revoked and the expired token, no
 * Revoke button, muted names, no New token.
 */
export const RevokedAndExpired: Story = {
  args: { view: 'revoked', tokens: mixed },
}

/** The Revoked tab with nothing revoked. */
export const NothingRevoked: Story = {
  args: { view: 'revoked', tokens: [token('t1', 'Claude Code on my laptop')] },
}

/** A token of a household the person left: "No access to …", Revoke stays. */
export const NoAccess: Story = {
  args: {
    tokens: [
      token('t1', 'Cabin helper', {
        hasAccess: false,
        household: {
          __typename: 'AccessTokenHousehold',
          id: 'hh-cabin',
          name: 'Lake cabin',
        },
      }),
    ],
  },
}

/** Seven tokens: the 5 newest, then "Show all (7)". */
export const ManyTokens: Story = {
  args: {
    tokens: Array.from({ length: 7 }, (_, i) =>
      token(`t${i}`, `Agent ${i + 1}`),
    ),
  },
}
