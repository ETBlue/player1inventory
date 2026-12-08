// The one name field and the two unit fields of the item Info tab, in the
// app language (catalog names, plan task D.5; design *The form*, D5).
//
// Local mode, so the saved maps are read back from Dexie. Each test runs in
// a TW app. A form that edits the mirror instead of the TW name, or that
// sends only `{ tw: … }`, loses the EN name and fails.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import {
  createMemoryHistory,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { db } from '@/db'
import { createItem, getItem } from '@/db/operations'
import i18n from '@/i18n'
import { routeTree } from '@/routeTree.gen'
import { APP_LOAD_WAIT, APP_TEST_TIMEOUT } from '@/test/appLoad'
import { DEFAULT_LOCATION_ID } from '@/types'

const SAVE = /存檔/

function renderPage(path: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/', path] }),
  })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

function field(id: string): HTMLInputElement {
  const element = document.getElementById(id)
  if (!(element instanceof HTMLInputElement)) {
    throw new Error(`no input #${id}`)
  }
  return element
}

describe(
  'the item Info tab name and unit fields in a TW app (D.5)',
  APP_TEST_TIMEOUT,
  () => {
    beforeEach(async () => {
      await db.items.clear()
      await db.itemStocks.clear()
      await db.recipes.clear()
      await db.locations.where('id').notEqual(DEFAULT_LOCATION_ID).delete()
      sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
      await i18n.changeLanguage('tw')
    })

    afterEach(async () => {
      await i18n.changeLanguage('en')
    })

    it('user edits the TW name and keeps the EN name', async () => {
      const user = userEvent.setup()
      // Given an item with both names. The mirror is EN.
      const item = await createItem({
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)

      // Then the field shows the TW name, not the mirror
      const name = await screen.findByRole(
        'combobox',
        { name: /^名稱$/ },
        APP_LOAD_WAIT,
      )
      expect(name).toHaveValue('牛奶')

      // When the user changes it and saves
      await user.clear(name)
      // A Latin name in the TW field: with `name` only, the local write rule
      // would take it for EN and replace "Milk"
      await user.type(name, 'Oat milk')
      await user.click(screen.getByRole('button', { name: SAVE }))

      // Then the TW name changed and the EN name stayed
      await waitFor(async () => {
        expect((await getItem(item.id))?.names).toEqual({
          en: 'Milk',
          tw: 'Oat milk',
        })
      })
    })

    it('user sees an empty field with the EN name as placeholder, and saving another change sends no TW name', async () => {
      const user = userEvent.setup()
      // Given an item with an EN name only
      const item = await createItem({
        name: 'Milk',
        names: { en: 'Milk' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)

      // Then the field is empty, with "Milk" as its placeholder
      const name = await screen.findByRole(
        'combobox',
        { name: /^名稱$/ },
        APP_LOAD_WAIT,
      )
      expect(name).toHaveValue('')
      expect(name).toHaveAttribute('placeholder', 'Milk')
      // And the empty field is not an error: the item has a name (D5)
      expect(screen.queryByText('名稱為必填。')).not.toBeInTheDocument()
      // And the placeholder is not a change: Save is off
      expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()

      // When the user changes only the note and saves
      await user.type(screen.getByRole('textbox', { name: '備註' }), 'Low fat')
      await user.click(screen.getByRole('button', { name: SAVE }))

      // Then the note is saved and the name map has no TW name
      await waitFor(async () => {
        expect((await getItem(item.id))?.description).toBe('Low fat')
      })
      expect((await getItem(item.id))?.names).toEqual({ en: 'Milk' })
    })

    it('user empties the TW name and the item keeps its EN name', async () => {
      const user = userEvent.setup()
      const item = await createItem({
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)
      const name = await screen.findByRole(
        'combobox',
        { name: /^名稱$/ },
        APP_LOAD_WAIT,
      )

      // When the user clears the TW name
      await user.clear(name)

      // Then the field shows the EN name as placeholder and Save is on
      expect(name).toHaveAttribute('placeholder', 'Milk')
      await user.click(screen.getByRole('button', { name: SAVE }))

      // Then only the TW name is removed
      await waitFor(async () => {
        expect((await getItem(item.id))?.names).toEqual({ en: 'Milk' })
      })
    })

    it('user cannot save an item with no name in any language', async () => {
      const user = userEvent.setup()
      const item = await createItem({
        name: '牛奶',
        names: { tw: '牛奶' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)
      const name = await screen.findByRole(
        'combobox',
        { name: /^名稱$/ },
        APP_LOAD_WAIT,
      )
      await user.clear(name)
      expect(screen.getByText('名稱為必填。')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: SAVE })).toBeDisabled()
    })

    it('user edits the TW package unit and keeps the EN unit', async () => {
      const user = userEvent.setup()
      const item = await createItem({
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnit: 'bottle',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)
      await screen.findByRole('combobox', { name: /^名稱$/ }, APP_LOAD_WAIT)

      // Then the unit field shows the TW unit
      const unit = field('packageUnit')
      expect(unit).toHaveValue('瓶')

      // When the user changes it and saves
      await user.clear(unit)
      await user.type(unit, 'can')
      await user.click(screen.getByRole('button', { name: SAVE }))

      // Then the TW unit changed and the EN unit stayed
      await waitFor(async () => {
        expect((await getItem(item.id))?.packageUnitNames).toEqual({
          en: 'bottle',
          tw: 'can',
        })
      })
    })

    it('user sees an empty TW unit field with the EN unit as placeholder', async () => {
      const item = await createItem({
        name: 'Milk',
        names: { en: 'Milk', tw: '牛奶' },
        packageUnit: 'bottle',
        packageUnitNames: { en: 'bottle' },
        measurementUnit: 'ml',
        measurementUnitNames: { en: 'ml' },
        targetUnit: 'package',
        consumeAmount: 1,
        tagIds: [],
      })
      renderPage(`/items/${item.id}`)
      await screen.findByRole('combobox', { name: /^名稱$/ }, APP_LOAD_WAIT)
      expect(field('packageUnit')).toHaveValue('')
      expect(field('packageUnit')).toHaveAttribute('placeholder', 'bottle')
      expect(field('measurementUnit')).toHaveValue('')
      expect(field('measurementUnit')).toHaveAttribute('placeholder', 'ml')
    })
  },
)
