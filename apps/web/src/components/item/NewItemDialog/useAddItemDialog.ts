import { useState } from 'react'

// The open state of Add Item for a search Create (search Create design,
// docs/features/items/2026-12-04-search-create-add-item-design.md). The
// toolbar's Create calls `openWith(query)`; spread `dialogProps` on
// `NewItemDialog`. The dialog is open while a name is held, and closing it
// forgets the name.
export function useAddItemDialog() {
  const [name, setName] = useState<string | null>(null)
  return {
    openWith: (query: string) => setName(query.trim()),
    dialogProps: {
      open: name !== null,
      onOpenChange: (open: boolean) => {
        if (!open) setName(null)
      },
      initialName: name ?? '',
    },
  }
}
