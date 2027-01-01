import type { MockedProviderProps } from '@apollo/client/testing/react'
import type { Meta, StoryObj } from '@storybook/react'
import { MyAccessTokensDocument } from '@/generated/graphql'
import type { AccessToken } from '@/hooks/useAccessTokens'
import { accessTokenStoryMocks } from '@/test/accessTokenMocks'
import { CloudRolePage, cloudRoleStorySetup } from '@/test/cloudRoleStory'

// The REAL Access tokens page, in cloud mode, with the real token hooks.
// Demo data only: never a real token.

const meta = {
  title: 'Pages/Settings/Access Tokens',
  parameters: { layout: 'fullscreen' },
} satisfies Meta

export default meta
type Story = StoryObj<typeof meta>

const DAY = 24 * 60 * 60 * 1000
const at = (days: number) => new Date(Date.now() + days * DAY).toISOString()

function token(
  id: string,
  name: string,
  overrides: Partial<AccessToken> = {},
): AccessToken {
  return {
    __typename: 'AccessToken',
    id,
    name,
    lastFour: 'Dm0X',
    createdAt: at(-10),
    expiresAt: at(80),
    lastUsedAt: at(-1),
    revokedAt: null,
    household: {
      __typename: 'AccessTokenHousehold',
      id: 'hh-story',
      name: 'the Lin home',
    },
    hasAccess: true,
    ...overrides,
  }
}

const TOKENS: AccessToken[] = [
  token('t1', 'Claude Code on my laptop'),
  token('t2', 'Shopping agent', { lastFour: 'b2Zk', expiresAt: null }),
  token('t3', 'Old agent', { lastFour: 'r3vK', revokedAt: at(-2) }),
  token('t4', 'Trial', { lastFour: 'eXp1', expiresAt: at(-3) }),
]

// The households answer of the shared mocks, and this page's tokens
const mocks: NonNullable<MockedProviderProps['mocks']> = [
  {
    request: { query: MyAccessTokensDocument },
    maxUsageCount: Number.POSITIVE_INFINITY,
    result: { data: { myAccessTokens: TOKENS } },
  },
  ...accessTokenStoryMocks.slice(1),
]

/** The Active tab, which opens first: the two tokens that still work. */
export const ActiveTab: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/access-tokens"
      householdRole="owner"
      mocks={mocks}
    />
  ),
}

/** The Revoked tab: the revoked and the expired token. */
export const RevokedTab: Story = {
  beforeEach: cloudRoleStorySetup,
  render: () => (
    <CloudRolePage
      path="/settings/access-tokens/revoked"
      householdRole="owner"
      mocks={mocks}
    />
  ),
}
