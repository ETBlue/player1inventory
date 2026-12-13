import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { db, ensureDefaultLocationRow } from '@/db'
import { createLocation, setLocationNote } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { DEFAULT_LOCATION_ID, type NoteTarget } from '@/types'

// The REAL Notes tab of a vendor, recipe or shelf Settings page (notes
// descriptions plan PR A), in local mode, for the route stories. Shared here
// because a `.stories.tsx` must not export a fixture. Demo data only.
//
// `seed` makes the row and returns its id and the path to open. A note is
// written at Home and at Cabin when `notes` has a text for them.

export interface NotesTabSeed {
  seed: () => Promise<{ id: string; path: string; target: NoteTarget }>
  notes?: { home?: string; cabin?: string }
}

export function NotesTabStory({ seed, notes = {} }: NotesTabSeed) {
  const [queryClient] = useState(
    () => new QueryClient({ defaultOptions: { queries: { retry: false } } }),
  )
  const [path, setPath] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    async function setup() {
      await db.delete()
      await db.open()
      await ensureDefaultLocationRow()
      localStorage.setItem('e2e-skip-onboarding', 'true')
      const cabin = await createLocation('Cabin')
      const { path: p, target } = await seed()
      if (notes.home)
        await setLocationNote(DEFAULT_LOCATION_ID, target, notes.home, null)
      if (notes.cabin)
        await setLocationNote(cabin.id, target, notes.cabin, null)
      if (!cancelled) setPath(p)
    }
    setup()
    return () => {
      cancelled = true
    }
  }, [seed, notes.home, notes.cabin])

  if (!path) return <div>Loading...</div>

  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
    context: { queryClient },
  })

  return (
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>
  )
}
