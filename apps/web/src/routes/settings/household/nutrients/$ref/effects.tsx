import { createFileRoute } from '@tanstack/react-router'
import { ReferenceLinksTab } from '@/components/reference/ReferenceLinksTab'

export const Route = createFileRoute(
  '/settings/household/nutrients/$ref/effects',
)({
  component: EffectsTab,
})

function EffectsTab() {
  const { ref } = Route.useParams()
  return <ReferenceLinksTab kind="nutrient" refId={ref} />
}
