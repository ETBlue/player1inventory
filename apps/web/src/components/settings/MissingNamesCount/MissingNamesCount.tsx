import { badgeVariants } from '@/components/ui/badge'
import { useMissingNames } from '@/hooks/useMissingNames'
import { cn } from '@/lib/utils'

/**
 * The number of missing names, after the "Missing names" link in the
 * household sidebar and on the mobile `/settings` card (catalog templates
 * design 8; plan PR T3). Nothing while the catalog loads, and nothing at 0.
 *
 * It reads the catalog only, never the template: the count needs no
 * proposal, so the sidebar does not load the template chunk.
 *
 * A space comes before the number, so the link's name reads
 * "Missing names 12" and holds its visible text (WCAG 2.5.3).
 */
export function MissingNamesCount({ className }: { className?: string }) {
  const { data } = useMissingNames()
  const count = data?.length ?? 0
  if (count === 0) return null
  return (
    <>
      {' '}
      <span
        data-missing-names-count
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
