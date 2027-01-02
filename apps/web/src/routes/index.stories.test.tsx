import { composeStories } from '@storybook/react'
import { render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { setupOfflineStory } from '@/test/offlineStoryHelpers'
import * as stories from './index.stories'

const {
  Default,
  WithItems,
  Offline,
  WithSearchTail,
  ShelfGroupView,
  VendorGroupView,
  RecipeGroupView,
  ShelfDetailView,
  ShelfDetailViewPhone,
  ShelfDetailViewSearchTail,
  VendorDetailView,
  VendorDetailViewSearchTail,
  VendorDetailViewSearchNoMatch,
  RecipeDetailView,
  RecipeDetailViewSearchTail,
  RecipeDetailViewSearchNoMatch,
} = composeStories(stories)

// These stories mount the whole routeTree, so the desktop Sidebar's
// full-variant LocationSwitcher sits in the DOM next to the page toolbar's
// `lg:hidden` copy — jsdom loads no CSS, so both are present and an unscoped
// query matches two elements. Scope to <main> to assert on the toolbar copy,
// which is what these tests are about.
async function expectToolbarSwitcher() {
  const main = await screen.findByRole('main')
  await waitFor(() =>
    expect(
      within(main).getByRole('button', { name: /switch location/i }),
    ).toBeInTheDocument(),
  )
}

// The offline banner is a status region, and so is `LoadingSpinner` while
// the pantry loads (since 2026-12-03), so find the one that says "Offline".
const findOfflineBanner = () =>
  waitFor(() => {
    const banner = screen
      .getAllByRole('status')
      .find((el) => /offline/i.test(el.textContent ?? ''))
    if (!banner) throw new Error('No status region says "Offline"')
    return banner
  })

describe('Pantry index stories smoke tests', () => {
  it('Default renders without error', async () => {
    render(<Default />)
    expect(
      (await screen.findAllByRole('button', { name: /add item/i })).length,
    ).toBeGreaterThan(0)
  })

  it('Default shows the Add item CTA button in empty state', async () => {
    render(<Default />)
    // Two buttons: the row 1 Add (icon, aria-label) and the empty state's
    // button (text); both open the same empty Add Item dialog
    await screen.findByText(/your pantry is empty/i)
    expect(screen.getAllByRole('button', { name: /^add item$/i })).toHaveLength(
      2,
    )
  })

  it('WithItems renders seeded items', async () => {
    render(<WithItems />)
    expect(await screen.findByText(/milk/i)).toBeInTheDocument()
  })

  it('ShelfDetailViewPhone shows the title row above the sort row', async () => {
    render(<ShelfDetailViewPhone />)
    // Scoped to <main>: the sidebar has its own h1 in jsdom (no CSS)
    const main = await screen.findByRole('main')
    const heading = await within(main).findByRole('heading', {
      level: 1,
      name: 'Fridge',
    })
    const sort = within(main).getByRole('button', { name: /sort by/i })
    expect(heading.parentElement).not.toContainElement(sort)
    expect(
      heading.compareDocumentPosition(sort) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy()
  })

  it('WithItems shows the Select button of Select mode', async () => {
    render(<WithItems />)
    const main = await screen.findByRole('main')
    expect(
      await within(main).findByRole('button', { name: 'Select' }),
    ).toBeInTheDocument()
  })

  describe('Offline', () => {
    // Storybook runs this story's own `beforeEach` field when the story is
    // opened for real, but `composeStories` + `render()` here does not — so
    // the setup/cleanup is repeated directly, the same way
    // PostLoginMigrationDialog's smoke test repeats its story's `beforeEach`.
    let cleanup: () => void

    beforeEach(() => {
      cleanup = setupOfflineStory()
    })

    afterEach(() => {
      cleanup()
    })

    it('shows the OfflineBanner with the seeded sync time', async () => {
      render(<Offline />)
      const banner = await findOfflineBanner()
      // `waitFor`, not a bare `expect`. OfflineBanner starts with
      // `storedSyncedAt` null and fills it from
      // `void getLastSyncedAt().then(setStoredSyncedAt)` in a `useEffect`
      // (components/app-shell/OfflineBanner/OfflineBanner.tsx). `findByRole`
      // resolves as soon as the banner EXISTS, which is one or more ticks
      // before that promise settles, so a synchronous assertion here raced
      // the read and lost under load. Measured 2026-10-08: it failed in 2 of
      // 4 `pnpm test` runs at load average 9-21 and passed every time the
      // file ran alone. The assertion is unchanged — it still fails if the
      // time never renders.
      await waitFor(() => expect(banner).toHaveTextContent(/hours ago/i))
    })

    it('does not open PostLoginMigrationDialog on top of the page', async () => {
      render(<Offline />)
      await findOfflineBanner()
      // Local Dexie has seeded items and cloud mode is on, which is exactly
      // what makes PostLoginMigrationDialog decide there is data to migrate
      // — MIGRATION_PROMPTED_KEY (set by setupOfflineStory) is meant to stop
      // it opening on top of the page. This used to say a mutation check
      // proved it. Re-run on 2026-11-19: with that key removed from the
      // helper this test stays GREEN, with or without the household wait
      // added that day
      // (docs/global/bugs/2026-11-19-bug-manual-import-names-no-household.md).
      // So it is a negative control: it shows no dialog, but does not prove
      // which check keeps it shut.
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    })
  })

  it('WithSearchTail shows the not-stocked-here section for a search match', async () => {
    render(<WithSearchTail />)
    expect(
      await screen.findByText('1 not stocked at My Home'),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
  })

  it('ShelfGroupView renders the manage shelves link', async () => {
    render(<ShelfGroupView />)
    expect(
      await screen.findByRole('link', { name: /manage shelves/i }),
    ).toBeInTheDocument()
  })

  it('ShelfGroupView mounts the LocationSwitcher', async () => {
    render(<ShelfGroupView />)
    await expectToolbarSwitcher()
  })

  it('VendorGroupView renders with a vendor card', async () => {
    render(<VendorGroupView />)
    expect(await screen.findByText(/costco/i)).toBeInTheDocument()
  })

  it('VendorGroupView renders the manage vendors link', async () => {
    render(<VendorGroupView />)
    expect(
      await screen.findByRole('link', { name: /manage vendors/i }),
    ).toBeInTheDocument()
  })

  it('VendorGroupView mounts the LocationSwitcher', async () => {
    render(<VendorGroupView />)
    await expectToolbarSwitcher()
  })

  it('RecipeGroupView renders with a recipe card', async () => {
    render(<RecipeGroupView />)
    expect(await screen.findByText(/pasta carbonara/i)).toBeInTheDocument()
  })

  it('RecipeGroupView renders the manage recipes link', async () => {
    render(<RecipeGroupView />)
    expect(
      await screen.findByRole('link', { name: /manage recipes/i }),
    ).toBeInTheDocument()
  })

  it('RecipeGroupView mounts the LocationSwitcher', async () => {
    render(<RecipeGroupView />)
    await expectToolbarSwitcher()
  })

  it('ShelfDetailView renders the seeded item', async () => {
    render(<ShelfDetailView />)
    expect(await screen.findByText(/milk/i)).toBeInTheDocument()
  })

  it('ShelfDetailView mounts the LocationSwitcher', async () => {
    render(<ShelfDetailView />)
    await expectToolbarSwitcher()
  })

  it('ShelfDetailViewSearchTail shows both tail sections for a selection shelf', async () => {
    render(<ShelfDetailViewSearchTail />)
    expect(await screen.findByText('1 not in this list')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to shelf: Milk' }),
    ).toBeInTheDocument()
    expect(screen.getByText('1 not stocked at My Home')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
  })

  it('VendorDetailView renders the seeded item', async () => {
    render(<VendorDetailView />)
    expect(await screen.findByText(/eggs/i)).toBeInTheDocument()
  })

  it('VendorDetailView mounts the LocationSwitcher', async () => {
    render(<VendorDetailView />)
    await expectToolbarSwitcher()
  })

  it('VendorDetailViewSearchTail shows both tail sections with the vendor action', async () => {
    render(<VendorDetailViewSearchTail />)
    // Bucket 2 — stocked at My Home but carrying no vendor.
    expect(await screen.findByText('1 not in this list')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Apply Costco: Milk' }),
    ).toBeInTheDocument()
    // Bucket 3 — stocked ONLY at the Office. Its only action stocks it here;
    // applying the vendor is a separate second press, so no "Apply Costco"
    // button exists for it.
    expect(screen.getByText('1 not stocked at My Home')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Apply Costco: Milk Powder' }),
    ).not.toBeInTheDocument()
  })

  it('VendorDetailViewSearchNoMatch shows the no-match message, not the empty-group one', async () => {
    render(<VendorDetailViewSearchNoMatch />)
    expect(await screen.findByText(/^Nothing matches “/)).toBeInTheDocument()
    expect(
      screen.getByText(
        'No item matching your search is assigned to this vendor',
      ),
    ).toBeInTheDocument()
    // The empty-group message would be a false statement here — Milk
    // Chocolate IS assigned to Costco.
    expect(screen.queryByText('No items')).not.toBeInTheDocument()
    expect(
      screen.queryByText('No items are assigned to this vendor'),
    ).not.toBeInTheDocument()
    // And the toolbar offers to create the searched item (bug 2026-12-18)
    expect(
      screen.getByRole('button', { name: 'Create item' }),
    ).toBeInTheDocument()
  })

  it('RecipeDetailViewSearchNoMatch shows the no-match message and Create', async () => {
    render(<RecipeDetailViewSearchNoMatch />)
    expect(await screen.findByText(/^Nothing matches “/)).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Create item' }),
    ).toBeInTheDocument()
  })

  it('RecipeDetailView renders the seeded item', async () => {
    render(<RecipeDetailView />)
    const matches = await screen.findAllByText(/pasta/i)
    expect(matches.length).toBeGreaterThan(0)
  })

  it('RecipeDetailView mounts the LocationSwitcher', async () => {
    render(<RecipeDetailView />)
    await expectToolbarSwitcher()
  })

  it('RecipeDetailViewSearchTail shows both tail sections with the recipe action', async () => {
    render(<RecipeDetailViewSearchTail />)
    // Bucket 2 — stocked at My Home but not an ingredient yet.
    expect(await screen.findByText('1 not in this list')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to recipe: Milk' }),
    ).toBeInTheDocument()
    // Bucket 3 — stocked ONLY at the Office. Its only action stocks it here;
    // adding it to the recipe is a separate second press.
    expect(screen.getByText('1 not stocked at My Home')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: 'Add to My Home: Milk Powder' }),
    ).toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Add to recipe: Milk Powder' }),
    ).not.toBeInTheDocument()
  })
})
