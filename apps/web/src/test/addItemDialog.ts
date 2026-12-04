import { screen, within } from '@testing-library/react'
import type { userEvent } from '@testing-library/user-event'
import { expect } from 'vitest'

// A search Create opens Add Item (search Create design,
// docs/features/items/2026-12-04-search-create-add-item-design.md). This
// waits for the dialog, checks that it holds the typed name, and presses
// its Create button. Returns the dialog.
export async function createInAddItemDialog(
  user: ReturnType<typeof userEvent.setup>,
  name: string,
) {
  const dialog = await screen.findByRole('dialog', { name: 'Add Item' })
  expect(within(dialog).getByRole('combobox', { name: /^name$/i })).toHaveValue(
    name,
  )
  await user.click(
    await within(dialog).findByRole('button', { name: `Create "${name}"` }),
  )
  return dialog
}
