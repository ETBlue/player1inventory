import { createFileRoute } from '@tanstack/react-router'
import { ReferenceLinksTab } from '@/components/reference/ReferenceLinksTab'

export const Route = createFileRoute(
  '/settings/household/effects/$ref/nutrients',
)({
  component: NutrientsTab,
})

function NutrientsTab() {
  const { ref } = Route.useParams()
  return <ReferenceLinksTab kind="effect" refId={ref} />
}
