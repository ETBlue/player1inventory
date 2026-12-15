import { createFileRoute } from '@tanstack/react-router'
import { ReferenceInfoTab } from '@/components/reference/ReferenceInfoTab'

export const Route = createFileRoute('/settings/household/nutrients/$ref/')({
  component: InfoTab,
})

function InfoTab() {
  const { ref } = Route.useParams()
  return <ReferenceInfoTab kind="nutrient" refId={ref} />
}
