import type { Meta, StoryObj } from '@storybook/react-vite'
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { NoteDraftGuard } from './NoteDraftGuard'

// `NoteDraftGuard` calls `useBlocker`, so it needs a router. Each story
// renders it as the only page of a small memory router. Demo data only.
function InRouter({ children }: { children: ReactNode }) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <>
          <p>A page with a note editor</p>
          {children}
        </>
      ),
    }),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  })
  return <RouterProvider router={router} />
}

const meta = {
  title: 'Components/Notes/NoteDraftGuard',
  component: NoteDraftGuard,
  render: (args) => (
    <InRouter>
      <NoteDraftGuard {...args} />
    </InRouter>
  ),
} satisfies Meta<typeof NoteDraftGuard>

export default meta
type Story = StoryObj<typeof meta>

/** The notes panel was asked to close with a draft for one location. */
export const OneLocation: Story = {
  args: { locations: ['My Home'], leaveRequested: true },
}

/** A Notes tab with drafts at two locations. */
export const TwoLocations: Story = {
  args: { locations: ['My Home', 'Cabin'], leaveRequested: true },
}

/** At least one draft is a description, so the dialog speaks of changes. */
export const DescriptionDraft: Story = {
  args: { locations: ['My Home'], kind: 'changes', leaveRequested: true },
}

/** Drafts at two locations, at least one of them a description. */
export const DescriptionDraftsAtTwoLocations: Story = {
  args: {
    locations: ['My Home', 'Cabin'],
    kind: 'changes',
    leaveRequested: true,
  },
}

/** No draft: nothing is shown and nothing is blocked. */
export const NoDraft: Story = {
  args: { locations: [], leaveRequested: true },
}
