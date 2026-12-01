// The create dialogs store the typed name under the APP language (catalog
// names, plan task F.2; owner decision 2026-12-01). Local mode, so the new
// row is read back from Dexie.
//
// Each test types a name whose script does NOT match the app language: a
// Latin name in a TW app, a Han name in an EN app. Before F.2 a create sent
// `name` only, and the write rule guessed the language from the text
// (`namesFromLegacyName`), so these names landed in the other language. A
// Han name in a TW app would pass with or without F.2, so it proves nothing.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, waitFor } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { NewItemDialog } from '@/components/item/NewItemDialog'
import { NewRecipeDialog } from '@/components/recipe/NewRecipeDialog'
import { AddShelfDialog } from '@/components/shelf/AddShelfDialog'
import { TagTypeInfoForm } from '@/components/tag/TagTypeInfoForm'
import { NewVendorDialog } from '@/components/vendor/NewVendorDialog'
import { db } from '@/db'
import { ActiveLocationProvider } from '@/hooks/useActiveLocation'
import i18n from '@/i18n'
import { callArgs } from '@/test/narrow'

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const original =
    await importOriginal<typeof import('@tanstack/react-router')>()
  return { ...original, useNavigate: () => vi.fn() }
})

function renderDialog(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <ActiveLocationProvider>{ui}</ActiveLocationProvider>
    </QueryClientProvider>,
  )
}

const nameField = () =>
  screen.getByRole('textbox', { name: i18n.t('common.nameLabel') })

describe('create dialogs store the name under the app language (F.2)', () => {
  beforeEach(async () => {
    await Promise.all([
      db.items.clear(),
      db.itemStocks.clear(),
      db.vendors.clear(),
      db.recipes.clear(),
    ])
  })

  afterEach(async () => {
    await i18n.changeLanguage('en')
  })

  describe('NewItemDialog', () => {
    it('user in a TW app creates "Milk" and it is stored as the TW name', async () => {
      await i18n.changeLanguage('tw')
      const user = userEvent.setup()
      renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

      await user.type(
        await screen.findByRole('combobox', {
          name: i18n.t('common.nameLabel'),
        }),
        'Milk',
      )
      await user.type(
        screen.getByLabelText(i18n.t('items.addDialog.packageUnitLabel')),
        'bottle',
      )
      await user.click(
        await screen.findByRole('button', {
          name: i18n.t('items.addDialog.createButton', { name: 'Milk' }),
        }),
      )

      await waitFor(async () => {
        const [item] = await db.items.toArray()
        expect(item?.names).toEqual({ tw: 'Milk' })
        // The package unit typed there follows the same rule
        expect(item?.packageUnitNames).toEqual({ tw: 'bottle' })
      })
    })

    it('user in an EN app creates 牛奶 and it is stored as the EN name', async () => {
      const user = userEvent.setup()
      renderDialog(<NewItemDialog open={true} onOpenChange={vi.fn()} />)

      await user.type(
        await screen.findByRole('combobox', { name: /^name$/i }),
        '牛奶',
      )
      await user.click(await screen.findByRole('button', { name: /create/i }))

      await waitFor(async () => {
        const [item] = await db.items.toArray()
        expect(item?.names).toEqual({ en: '牛奶' })
      })
    })
  })

  describe('NewVendorDialog', () => {
    it('user in a TW app creates "Costco" and it is stored as the TW name', async () => {
      await i18n.changeLanguage('tw')
      const user = userEvent.setup()
      renderDialog(<NewVendorDialog open={true} onOpenChange={vi.fn()} />)

      await user.type(nameField(), 'Costco')
      await user.click(
        screen.getByRole('button', {
          name: i18n.t('settings.vendors.newButton'),
        }),
      )

      await waitFor(async () => {
        const [vendor] = await db.vendors.toArray()
        expect(vendor?.names).toEqual({ tw: 'Costco' })
      })
    })

    it('user in an EN app creates 好市多 and it is stored as the EN name', async () => {
      const user = userEvent.setup()
      renderDialog(<NewVendorDialog open={true} onOpenChange={vi.fn()} />)

      await user.type(nameField(), '好市多')
      await user.keyboard('{Enter}')

      await waitFor(async () => {
        const [vendor] = await db.vendors.toArray()
        expect(vendor?.names).toEqual({ en: '好市多' })
      })
    })
  })

  describe('NewRecipeDialog', () => {
    it('user in a TW app creates "Pancakes" and it is stored as the TW name', async () => {
      await i18n.changeLanguage('tw')
      const user = userEvent.setup()
      renderDialog(<NewRecipeDialog open={true} onOpenChange={vi.fn()} />)

      await user.type(nameField(), 'Pancakes')
      await user.click(
        screen.getByRole('button', {
          name: i18n.t('settings.recipes.newButton'),
        }),
      )

      await waitFor(async () => {
        const [recipe] = await db.recipes.toArray()
        expect(recipe?.names).toEqual({ tw: 'Pancakes' })
      })
    })
  })

  describe('AddShelfDialog', () => {
    it('user in a TW app creates "Breakfast" and the shelf gets it as the TW name', async () => {
      await i18n.changeLanguage('tw')
      const user = userEvent.setup()
      const onSubmit = vi.fn()
      renderDialog(
        <AddShelfDialog
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={onSubmit}
        />,
      )

      // The dialog's text is English in both languages (hardcoded)
      await user.type(
        screen.getByRole('textbox', { name: 'Name' }),
        'Breakfast',
      )
      await user.click(screen.getByRole('button', { name: 'Create Shelf' }))

      await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
      expect(callArgs(onSubmit.mock)[0]).toMatchObject({
        name: 'Breakfast',
        names: { tw: 'Breakfast' },
      })
    })

    it('user sees the required error as soon as the dialog opens, as before', () => {
      renderDialog(
        <AddShelfDialog
          open={true}
          onOpenChange={vi.fn()}
          onSubmit={vi.fn()}
        />,
      )
      expect(screen.getByText('Name is required')).toBeInTheDocument()
    })
  })

  describe('TagTypeInfoForm in create mode', () => {
    it('user in an EN app creates 類別 and the form saves it as the EN name, with no fold', async () => {
      const user = userEvent.setup()
      const onSave = vi.fn()
      renderDialog(<TagTypeInfoForm onSave={onSave} />)

      // A create shows the app-language field only (D3)
      expect(screen.queryByText(/other languages/i)).not.toBeInTheDocument()
      await user.type(nameField(), '類別')
      await user.click(screen.getByRole('button', { name: /^save$/i }))

      expect(callArgs(onSave.mock)[0]).toMatchObject({
        name: '類別',
        names: { en: '類別' },
      })
    })
  })
})
