import { useCallback, useState } from 'react'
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
 * - `reset(text)`: sets the text and the baseline, for a page whose row
 *   loads after the first render (the shelf Info tab).
 */
export function useDescriptionDraft(stored: string | undefined) {
  const [value, setValue] = useState(stored ?? '')
  const [saved, setSaved] = useState(stored ?? '')
  const changed = value !== saved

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

  // Stable, so a page can list it in an effect's dependencies
  const reset = useCallback((text: string | undefined) => {
    setValue(text ?? '')
    setSaved(text ?? '')
  }, [])

  return {
    value,
    reset,
    setValue,
    changed,
    tooLong: descriptionTooLong(value),
    beginSave,
  }
}
