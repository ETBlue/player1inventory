// The tag conversion (plan PR N4): see the comment below the imports.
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
import { createItem, createTag, createTagType } from '@/db/operations'
import { routeTree } from '@/routeTree.gen'
import { noopApolloClient } from '@/test/apolloStub'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { resetRole } from '@/test/rolePermissions'

vi.mock('@/hooks/usePermissions', async (importOriginal) => {
  const real = await importOriginal<typeof import('@/hooks/usePermissions')>()
  const { roleOverride } = await import('@/test/rolePermissions')
  return {
    ...real,
    usePermissions: () => {
      const live = real.usePermissions()
      const role = roleOverride()
      return role ? real.permissionsFor(role) : live
    },
  }
})

function renderAt(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [path] }),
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

beforeEach(async () => {
  await db.items.clear()
  await db.itemStocks.clear()
  await db.tags.clear()
  await db.tagTypes.clear()
  await db.vendors.clear()
  await db.itemNutrients.clear()
  await db.referenceOverrides.clear()
  await db.nutrients.clear()
  // Something in the catalog, so the onboarding redirect stays away
  localStorage.setItem('onboarding-dismissed', 'true')
})

afterEach(() => {
  resetRole()
  localStorage.clear()
})

// The tag conversion step of Add from template (catalog templates design
// 10.8, plan PR N4). The real route tree, local data (Dexie): one `rw`
// transaction on Confirm, nothing before it.

/** The household: a Composition type with three tags on two items. */
async function seed() {
  const type = await createTagType({ names: { en: 'Composition' } })
  const other = await createTagType({ names: { en: 'Category' } })
  const vitE = await createTag({
    names: { en: 'Tocopherols (Vitamin E)' },
    typeId: type.id,
  })
  const poly = await createTag({
    names: { en: 'polyphenols & Flavonoids' },
    typeId: type.id,
  })
  const wfpc = await createTag({
    names: { en: 'Whole-Food Plant Carbohydrates' },
    typeId: type.id,
  })
  // A tag of another type with a matching name: never touched
  const otherE = await createTag({
    names: { en: 'Vitamin E' },
    typeId: other.id,
  })
  const almonds = await createItem(
    { names: { en: 'Almonds' }, tagIds: [vitE.id, otherE.id] },
    'local',
    { catalogOnly: true },
  )
  const tea = await createItem(
    { names: { en: 'Green Tea' }, tagIds: [poly.id, wfpc.id] },
    'local',
    { catalogOnly: true },
  )
  return { vitE, poly, wfpc, otherE, almonds, tea }
}

/** Every stored tag name, sorted. */
const tagNames = async () =>
  (await db.tags.toArray()).map((tag) => tag.names?.en).sort()

/** Every stored item nutrient as [item name, ref, level], sorted. */
const itemNutrients = async () => {
  const items = new Map(
    (await db.items.toArray()).map((item) => [item.id, item.names?.en]),
  )
  return (await db.itemNutrients.toArray())
    .map((r) => [items.get(r.itemId), r.nutrientRef, r.level])
    .sort((a, b) => String(a).localeCompare(String(b)))
}

/** Opens the Nutrients view from the overview menu */
async function openNutrientsView(user: ReturnType<typeof userEvent.setup>) {
  await user.click(
    await screen.findByRole('button', { name: /^Nutrients/ }, APP_LOAD_WAIT),
  )
}

async function openConversion(user: ReturnType<typeof userEvent.setup>) {
  const section = await screen.findByRole(
    'region',
    { name: 'Nutrients: turn your composition tags into nutrients' },
    APP_LOAD_WAIT,
  )
  await user.click(within(section).getByRole('button', { name: 'Review tags' }))
  await screen.findByRole('heading', { name: 'Composition tags' })
  return section
}

async function pick(
  user: ReturnType<typeof userEvent.setup>,
  combobox: string,
  option: string,
) {
  await user.click(screen.getByRole('combobox', { name: combobox }))
  await user.click(
    within(screen.getByRole('listbox')).getByRole('option', { name: option }),
  )
}

describe('Add from template: the tag conversion', () => {
  it(
    'user converts composition tags into nutrients, one keeps its name; a second run finds only what is left',
    APP_TEST_TIMEOUT,
    async () => {
      // Given the Composition tags on Almonds and Green Tea
      const { otherE } = await seed()
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // The overview row counts the matching tags; the section is in its view
      expect(
        await screen.findByRole(
          'button',
          { name: /^Nutrients/ },
          APP_LOAD_WAIT,
        ),
      ).toHaveTextContent('2 tags match a nutrient')
      await openNutrientsView(user)

      // The section finds the Composition type and two matching tags
      const section = await screen.findByRole(
        'region',
        { name: 'Nutrients: turn your composition tags into nutrients' },
        APP_LOAD_WAIT,
      )
      await within(section).findByText('2 tags match a nutrient.')

      // When the user keeps the name of the vitamin E tag and confirms
      await openConversion(user)
      await pick(user, 'Names for Tocopherols (Vitamin E)', 'Keep my name')
      await user.click(screen.getByRole('button', { name: /Preview/ }))
      await screen.findByRole('heading', {
        name: 'Preview: composition tags',
      })
      await user.click(screen.getByRole('button', { name: 'Confirm' }))

      // Then the two tags are gone, and their items have the nutrients
      await waitFor(async () =>
        expect(await tagNames()).toEqual([
          'Vitamin E',
          'Whole-Food Plant Carbohydrates',
        ]),
      )
      expect(await itemNutrients()).toEqual([
        ['Almonds', 'b:vitamin-e', 'contains'],
        ['Green Tea', 'b:polyphenols', 'contains'],
      ])
      // The other type's tag is still on Almonds
      const almonds = (await db.items.toArray()).find(
        (item) => item.names?.en === 'Almonds',
      )
      expect(almonds?.tagIds).toEqual([otherE.id])
      // "Keep my name": a household version with the tag's EN name, and the
      // built-in TW name for the language the tag does not have
      const versions = await db.referenceOverrides.toArray()
      expect(versions.map((v) => [v.kind, v.key, v.data.names])).toEqual([
        [
          'nutrient',
          'vitamin-e',
          { en: 'Tocopherols (Vitamin E)', tw: '維生素E' },
        ],
      ])

      // When the user runs it again, only the kept tag is left
      const again = await screen.findByRole(
        'region',
        { name: 'Nutrients: turn your composition tags into nutrients' },
        APP_LOAD_WAIT,
      )
      await within(again).findByText(/No tag matches a nutrient/)
      await openConversion(user)
      expect(
        screen.getAllByRole('combobox', { name: /^What .* becomes$/ }),
      ).toHaveLength(1)
      expect(
        screen.getByRole('combobox', {
          name: 'What Whole-Food Plant Carbohydrates becomes',
        }),
      ).toHaveTextContent('Keep as a tag')
      expect(screen.getByRole('button', { name: /Preview/ })).toBeDisabled()
    },
  )

  it(
    'user cancels at the preview, and nothing changes',
    APP_TEST_TIMEOUT,
    async () => {
      // Given the Composition tags
      await seed()
      const before = await tagNames()
      renderAt('/settings/household/template')
      const user = userEvent.setup()

      // When the user opens the preview with a "Keep my name" row
      await openNutrientsView(user)
      await openConversion(user)
      await pick(user, 'Names for Tocopherols (Vitamin E)', 'Keep my name')
      await user.click(screen.getByRole('button', { name: /Preview/ }))
      const preview = await screen.findByTestId(
        `conversion-preview-${(await db.tags.toArray()).find((t) => t.names?.en === 'Tocopherols (Vitamin E)')?.id}`,
      )
      expect(within(preview).getByText('Vitamin E')).toBeInTheDocument()

      // Then nothing is written before Confirm
      await new Promise((resolve) => setTimeout(resolve, 300))
      expect(await tagNames()).toEqual(before)
      expect(await db.itemNutrients.count()).toBe(0)
      expect(await db.referenceOverrides.count()).toBe(0)

      // When the user goes Back twice, to the Nutrients view
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await screen.findByRole('heading', { name: 'Composition tags' })
      await user.click(screen.getByRole('button', { name: 'Back' }))
      await screen.findByRole('region', {
        name: 'Nutrients: turn your composition tags into nutrients',
      })

      // Then the tags are unchanged
      expect(await tagNames()).toEqual(before)
      expect(await db.itemNutrients.count()).toBe(0)
      expect(await db.referenceOverrides.count()).toBe(0)
    },
  )
})
