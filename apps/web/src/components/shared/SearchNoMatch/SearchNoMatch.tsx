import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/**
 * What a list shows when a search finds nothing (design guide, *Patterns ›
 * Search*, *When nothing matches*). It says the search found nothing, names
 * the query, and offers to clear the search. A filter that finds nothing
 * keeps its own filter message; this is for a search only.
 */
export interface SearchNoMatchProps {
  /** The search text. Shown trimmed, as stored, in quotes. */
  query: string
  /** Clears the search (the page's `setSearch('')` or `?q=` write). */
  onClear: () => void
  /**
   * The accessible name of the search field. After a clear the focus goes
   * back to it, because this message (and its button) goes away.
   */
  searchLabel: string
  /**
   * A second line: what was searched (the items of this vendor). Left out:
   * the general hint, "Check the spelling, or clear the search."
   */
  description?: string
  className?: string
}

export function SearchNoMatch({
  query,
  onClear,
  searchLabel,
  description,
  className,
}: SearchNoMatchProps) {
  const { t } = useTranslation()
  return (
    <div
      className={cn(
        'text-center py-12 text-foreground-muted flex flex-col items-center gap-4',
        className,
      )}
      data-search-no-match
    >
      <div>
        <p className="break-words">
          {t('common.searchNoMatch.title', { query: query.trim() })}
        </p>
        <p className="text-sm mt-1">
          {description ?? t('common.searchNoMatch.description')}
        </p>
      </div>
      <Button
        type="button"
        variant="neutral-outline"
        size="sm"
        onClick={() => {
          onClear()
          // The search field by its name. Read at the click, so the field
          // need not pass a ref through the page.
          const field = Array.from(
            document.querySelectorAll<HTMLInputElement>('input[aria-label]'),
          ).find((input) => input.getAttribute('aria-label') === searchLabel)
          field?.focus()
        }}
      >
        <X />
        {t('common.searchNoMatch.clear')}
      </Button>
    </div>
  )
}
