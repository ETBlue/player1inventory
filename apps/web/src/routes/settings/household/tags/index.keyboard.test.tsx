import { ApolloProvider } from '@apollo/client/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '@/db'
import { createTag, createTagType } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import {
  asHouseholdManager,
  asHouseholdMember,
  resetRole,
} from '@/test/rolePermissions'

// The a11y keyboard sweep (docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md):
// on Settings › Tags a tag opens its page on a mouse click. A keyboard user
// must be able to do the same. Before the fix:
// - a tag a person may drag took the focus, but Enter started a drag;
// - a tag nobody may drag (a household member, or a child tag) took no focus.
vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      // The real hook always runs, so the hook order never changes
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

let queryClient: QueryClient

beforeEach(async () => {
  await Promise.all([db.items.clear(), db.tags.clear(), db.tagTypes.clear()])
  sessionStorage.clear()
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
})

afterEach(() => {
  resetRole()
})

function renderTagsPage() {
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({
      initialEntries: ['/settings/household/tags'],
    }),
    context: { queryClient },
  })
  render(
    <ApolloProvider client={noopApolloClient}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </ApolloProvider>,
  )
  return router
}

/**
 * Press Tab until the focused element's text starts with `name`. Fails when
 * no Tab stop has it, which is the bug: the tag cannot take the focus.
 */
async function tabToTag(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  for (let i = 0; i < 60; i++) {
    await user.tab()
    const text = document.activeElement?.textContent ?? ''
    if (text.startsWith(name)) return document.activeElement as HTMLElement
  }
  throw new Error(`No Tab stop shows the tag "${name}"`)
}

async function seedTags() {
  const storage = await createTagType({ name: 'Storage' })
  const dairy = await createTag({ name: 'Dairy', typeId: storage.id })
  const cheese = await createTag({
    name: 'Cheese',
    typeId: storage.id,
    parentId: dairy.id,
  })
  return { dairy, cheese }
}

const people = [
  { who: 'household manager', as: asHouseholdManager },
  { who: 'household member', as: asHouseholdMember },
] as const

describe.each(people)('$who on Settings › Tags', (person) => {
  it(`${person.who} can open a top-level tag with the keyboard`, async () => {
    // Given a tag type with a tag
    const { dairy } = await seedTags()
    person.as()
    const user = userEvent.setup()
    const router = renderTagsPage()
    const main = await screen.findByRole('main')
    await within(main).findByText(/^Dairy/)

    // When the user tabs to the tag and presses Enter
    await tabToTag(user, 'Dairy')
    await user.keyboard('{Enter}')

    // Then the tag page opens
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/tags/${dairy.id}`,
      ),
    )
  })

  it(`${person.who} can open a child tag with the keyboard`, async () => {
    // Given a child tag, which nobody may drag
    const { cheese } = await seedTags()
    person.as()
    const user = userEvent.setup()
    const router = renderTagsPage()
    const main = await screen.findByRole('main')
    await within(main).findByText(/^Cheese/)

    // When the user tabs to the child tag and presses Enter
    await tabToTag(user, 'Cheese')
    await user.keyboard('{Enter}')

    // Then the child tag's page opens
    await waitFor(() =>
      expect(router.state.location.pathname).toBe(
        `/settings/household/tags/${cheese.id}`,
      ),
    )
  })
})

describe('household manager drags a tag with the keyboard', () => {
  it('household manager picks up a tag with Space and drops it with Enter', async () => {
    // Given a tag the manager may drag
    await seedTags()
    asHouseholdManager()
    const user = userEvent.setup()
    const router = renderTagsPage()
    const main = await screen.findByRole('main')
    await within(main).findByText(/^Dairy/)

    // When the manager tabs to it and presses Space
    const tag = await tabToTag(user, 'Dairy')
    await user.keyboard(' ')

    // Then the tag is picked up for a drag, and no page opens
    await waitFor(() => expect(tag).toHaveAttribute('aria-pressed', 'true'))
    expect(router.state.location.pathname).toBe('/settings/household/tags')

    // When the manager presses Enter during the drag
    await user.keyboard('{Enter}')

    // Then the tag is dropped, and still no page opens: Enter opens the tag
    // page only when no drag runs
    await waitFor(() => expect(tag).not.toHaveAttribute('aria-pressed', 'true'))
    expect(router.state.location.pathname).toBe('/settings/household/tags')
  })
})
