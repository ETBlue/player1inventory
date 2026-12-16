import { createFileRoute } from '@tanstack/react-router'
import { ReferenceDetailLayout } from '@/components/reference/ReferenceDetailLayout'

export const Route = createFileRoute('/settings/household/effects/$ref')({
  component: Layout,
})

function Layout() {
  const { ref } = Route.useParams()
  return <ReferenceDetailLayout kind="effect" refId={ref} />
}
