// The unit suggestions on the item Info tab (catalog names, plan task F.3).
// A pick sets the unit in BOTH languages, the form becomes dirty, and Save
// stores both. Local mode, through the real route and Dexie.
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
import { APP_TEST_TIMEOUT } from '@/test/appLoad'

function renderInfoTab(itemId: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  const history = createMemoryHistory({ initialEntries: [`/items/${itemId}`] })
  const router = createRouter({ routeTree, history })
  render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  )
}

async function createPlainItem() {
  return createItem({
    names: { en: 'Milk', tw: '牛奶' },
    targetUnit: 'package',
    targetQuantity: 2,
    refillThreshold: 1,
    packedQuantity: 1,
    unpackedQuantity: 0,
    consumeAmount: 1,
    tagIds: [],
  })
}

describe('unit suggestions on the item Info tab', APP_TEST_TIMEOUT, () => {
  beforeEach(async () => {
    await db.items.clear()
    await db.itemStocks.clear()
    sessionStorage.clear()
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  it('user picks a package unit and Save stores both languages', async () => {
    // Given an EN app and an item with no package unit
    const user = userEvent.setup()
    const item = await createPlainItem()
    renderInfoTab(item.id)
    const field = await screen.findByRole('combobox', {
      name: /^package unit$/i,
    })
    const save = await screen.findByRole('button', { name: /^save$/i })
    expect(save).toBeDisabled()

    // When the user types "piece" and picks "piece · 顆"
    await user.type(field, 'piece')
    await user.click(screen.getByRole('option', { name: 'piece · 顆' }))

    // Then Save is on (the form is dirty), and Save stores both languages
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    await waitFor(async () => {
      const stored = await getItem(item.id)
      expect(stored?.packageUnitNames).toEqual({ en: 'piece', tw: '顆' })
    })
  })

  it('user picks a measurement unit with the keyboard in a TW app, and Save stores both languages', async () => {
    // Given a TW app and an item tracked in packages
    await i18n.changeLanguage('tw')
    const user = userEvent.setup()
    const item = await createPlainItem()
    renderInfoTab(item.id)
    const save = await screen.findByRole('button', {
      name: i18n.t('common.save'),
    })

    // When the user turns on tracking in a measurement unit, types 毫升,
    // picks the row with the keyboard, and gives an amount per package
    await user.click(
      await screen.findByRole('switch', {
        name: new RegExp(i18n.t('items.form.trackInMeasurement.label')),
      }),
    )
    const field = screen.getByRole('combobox', {
      name: new RegExp(`^${i18n.t('items.form.measurementUnit.label')}$`),
    })
    await user.type(field, '毫升')
    await user.keyboard('{ArrowDown}{Enter}')
    await user.type(
      screen.getByLabelText(
        new RegExp(i18n.t('items.form.amountPerPackage.label')),
      ),
      '1000',
    )

    // Then the field shows 毫升, and Save stores both languages
    expect(field).toHaveValue('毫升')
    await waitFor(() => expect(save).toBeEnabled())
    await user.click(save)
    // The unit switch asks to convert the stock numbers first
    await user.click(
      await screen.findByRole('button', {
        name: i18n.t('items.detail.recipeAdjustDialog.updateButton'),
      }),
    )
    await waitFor(async () => {
      const stored = await getItem(item.id)
      expect(stored?.measurementUnitNames).toEqual({ en: 'mL', tw: '毫升' })
    })
  })
})
