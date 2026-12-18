import { createFileRoute } from '@tanstack/react-router'
import { ReferenceListPage } from '@/components/reference/ReferenceListPage'

// Settings › Nutrients (catalog templates design 10.9, plan PR N3)
export const Route = createFileRoute('/settings/household/nutrients/')({
  component: () => <ReferenceListPage kind="nutrient" />,
})
