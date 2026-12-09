import { useState } from 'react'
import { descriptionTooLong } from '@/components/shared/DescriptionField'
import { normalizeText } from '@/types'

/**
 * The description of a catalog Info form (notes plan PR 6, task 6.2; design
 * 2026-12-07, D6). The form keeps the text the person types (`value`) and
 * the saved text (`saved`, the baseline of its dirty check), like it keeps
 * the name map.
 *
 * - `changed`: the text differs from the saved one. The form adds it to its
 *   `isDirty`, so the unsaved-changes dialog covers it.
 * - `tooLong`: over 1000 characters. The form turns Save off.
 * - `beginSave()`: what the save sends, `{ description }` only when it
 *   changed (so a rename alone keeps the stored text), and a `revert` for a
 *   failed save. It moves the baseline at once to the CLEANED text (the
 *   text the server and Dexie store), so the form is clean after Save.
 *
 * **It follows the stored text while the draft is clean** (review of #569,
 * finding 2). The row can change after the form mounted: the first load (a
 * page whose row arrives after the first render, like the shelf Info tab), a
 * live `CATALOG` event, or the network answer after a stale cache row. While
 * the person has no unsaved edit, the field and its baseline take the new
 * text, so a later small edit does not overwrite someone else's newer text.
 * While the draft is dirty, the person's text is kept (known gap: they are
 * not told the stored text changed, and their Save wins).
 */
export function useDescriptionDraft(stored: string | undefined) {
  const [value, setValue] = useState(stored ?? '')
  const [saved, setSaved] = useState(stored ?? '')
  // The stored text this draft last saw, to notice a change
  const [seen, setSeen] = useState(stored ?? '')
  const changed = value !== saved

  const storedText = stored ?? ''
  if (storedText !== seen) {
    // Adjusting state during render: React renders again at once, before
    // the screen shows the old text
    setSeen(storedText)
    if (!changed) {
      setValue(storedText)
      setSaved(storedText)
    }
  }

  const beginSave = (): {
    patch: { description?: string }
    revert: () => void
  } => {
    if (!changed) return { patch: {}, revert: () => {} }
    const previous = saved
    const cleaned = normalizeText(value) ?? ''
    const patch = { description: value }
    setValue(cleaned)
    setSaved(cleaned)
    return { patch, revert: () => setSaved(previous) }
  }

  return {
    value,
    setValue,
    changed,
    tooLong: descriptionTooLong(value),
    beginSave,
  }
}
