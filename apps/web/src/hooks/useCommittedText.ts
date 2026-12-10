import { type CompositionEvent, useState } from 'react'

export interface CommittedText {
  /**
   * The text to filter on: `text`, except while an input method (IME)
   * composes. Then it stays the text from before the composition, until
   * the person picks the characters (`compositionend`).
   */
  committed: string
  /** Spread these on the input whose text is `text`. */
  compositionProps: {
    onCompositionStart: (e: CompositionEvent<HTMLInputElement>) => void
    onCompositionEnd: (e: CompositionEvent<HTMLInputElement>) => void
  }
}

/**
 * The text of a controlled field as a list should read it (design guide,
 * *Patterns › Search*: the list waits for the picked characters). The field
 * itself still shows every key, ㄋㄧㄡ included; only the list waits.
 *
 * For a field that is not a `SearchInput` (which keeps its own draft): the
 * Add Item name, the template name suggestions and the unit suggestions.
 * React fires `onChange` for each composition update, so without this the
 * list filters on half-composed symbols and empties out while the person
 * types.
 */
export function useCommittedText(text: string): CommittedText {
  // The text when the composition started, or `null` when none runs
  const [frozen, setFrozen] = useState<string | null>(null)
  return {
    committed: frozen ?? text,
    compositionProps: {
      onCompositionStart: (e) => setFrozen(e.currentTarget.value),
      // After this the list reads `text` again: the picked characters
      onCompositionEnd: () => setFrozen(null),
    },
  }
}
