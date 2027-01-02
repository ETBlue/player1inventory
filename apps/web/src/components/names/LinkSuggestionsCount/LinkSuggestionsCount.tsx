import { badgeVariants } from '@/components/ui/badge'
import { useLinkSuggestions } from '@/hooks/useLinkSuggestions'
import { cn } from '@/lib/utils'

/**
 * The number of WAITING link suggestions, after the "Suggested links" link
 * in the household sidebar and on the mobile `/settings` card (vendor links
 * design 4.7; plan PR V2b). Nothing while it loads, and nothing at 0. The
 * page is cloud only, so local mode never renders this.
 *
 * Like `MissingNamesCount`, a space comes first, so the link's name reads
 * "Suggested links 3" and holds its visible text (WCAG 2.5.3).
 */
export function LinkSuggestionsCount({ className }: { className?: string }) {
  const { data } = useLinkSuggestions('pending')
  const count = data?.length ?? 0
  if (count === 0) return null
  return (
    <>
      {' '}
      <span
        data-link-suggestions-count
        className={cn(
          badgeVariants({ variant: 'neutral-outline' }),
          'normal-case',
          className,
        )}
      >
        {count}
      </span>
    </>
  )
}
