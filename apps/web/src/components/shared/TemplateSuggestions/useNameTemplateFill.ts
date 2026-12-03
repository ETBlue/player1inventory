// A template pick that fills a NAME field (template fill form, plan tasks
// F.6 and F.7; design decisions T1, T4, T5, T6, T7, T12).
//
// The tag, tag type and vendor forms, and the create dialogs with one name
// field, use it. A pick:
// - sets the whole name map to the template's names (T6);
// - remembers that the name was filled since the last save (T4, T5);
// - opens the "Other languages" fold when the template's other names differ
//   from what the fold held (T12). In a create form the fold is off before a
//   pick; `picked` turns it on.
//
// The "Was: …" line (`description`) names the SAVED map (T1). It shows only
// after a pick, when the saved map is not empty (B8) and differs from the
// map now (T4). A create form never shows it under the name (T2). The memory
// clears when the saved map changes, that is after a Save.
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  type FillMemory,
  rememberFill,
  templateFill,
  wasText,
} from '@/lib/applyTemplate'
import { sameNames } from '@/lib/nameField'
import type { TemplateSuggestion } from '@/lib/templateSuggestions'
import { type LocalizedNames, NAME_LANGUAGES, normaliseNames } from '@/types'

export interface UseNameTemplateFillOptions {
  /** The map the field holds now */
  names: LocalizedNames
  /** Sets the map the field holds */
  setNames: (names: LocalizedNames) => void
  /** The saved map: the old value of the "Was" line (T1). `{}` to create. */
  saved: LocalizedNames
  /** A create form: no "Was" line under the name (T2) */
  createForm: boolean
}

export interface NameTemplateFill {
  /** Pass to `useTemplateSuggestions` as `onPick` */
  onPick: (entry: TemplateSuggestion) => void
  /** The "Was: …" text for `LocalizedNameField`'s `description` */
  description: string | undefined
  /** The controlled fold of `LocalizedNameField` */
  foldOpen: boolean
  onFoldOpenChange: (open: boolean) => void
  /** `true` after the first pick: a create form turns its fold on (T12) */
  picked: boolean
}

export function useNameTemplateFill({
  names,
  setNames,
  saved,
  createForm,
}: UseNameTemplateFillOptions): NameTemplateFill {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const [memory, setMemory] = useState<FillMemory>({})
  const [foldOpen, setFoldOpen] = useState(false)
  const [picked, setPicked] = useState(false)

  // A new saved map (after a Save) ends the fill: the line goes (T4)
  const savedRef = useRef(saved)
  useEffect(() => {
    if (sameNames(savedRef.current, saved)) return
    savedRef.current = saved
    setMemory({})
  }, [saved])

  const onPick = (entry: TemplateSuggestion) => {
    // A name entry has no consume amount, so `consumable` does not matter
    const fill = templateFill(entry, { consumable: false })
    // The old value is the SAVED map, never the search text (T1). A second
    // pick keeps the first old value (T5).
    setMemory((m) => rememberFill(m, ['names'], { names: saved }))
    const held = normaliseNames(names)
    const otherChanged = NAME_LANGUAGES.some(
      (lang) => lang !== language && fill.names[lang] !== held[lang],
    )
    if (otherChanged) setFoldOpen(true)
    setPicked(true)
    setNames(fill.names)
  }

  const was =
    'names' in memory
      ? wasText('names', memory.names, names, { language, createForm })
      : undefined

  return {
    onPick,
    description:
      was === undefined
        ? undefined
        : t('common.templateFill.was', { value: was }),
    foldOpen,
    onFoldOpenChange: setFoldOpen,
    picked,
  }
}
