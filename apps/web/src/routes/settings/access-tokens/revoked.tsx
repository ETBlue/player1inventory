import { createFileRoute } from '@tanstack/react-router'
import { ConnectedAccessTokenList } from '@/components/account/AccessTokens'

export const Route = createFileRoute('/settings/access-tokens/revoked')({
  component: () => <ConnectedAccessTokenList view="revoked" />,
})
