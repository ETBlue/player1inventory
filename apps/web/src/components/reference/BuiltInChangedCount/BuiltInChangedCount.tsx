import { badgeVariants } from '@/components/ui/badge'
import { useEffects, useNutrients } from '@/hooks/useNutrients'
import { builtInChangedCount } from '@/lib/referencePages'
import { cn } from '@/lib/utils'

/**
 * The number of household versions whose built-in value changed, after
 * the Nutrients or Effects link in the household sidebar and on the mobile
 * `/settings` card (catalog templates design 10.2.4). Nothing at 0. Like
 * `MissingNamesCount`, a space comes first, so the link's name reads
 * "Nutrients 1".
 */
export function BuiltInChangedCount({
  kind,
  className,
}: {
  kind: 'nutrient' | 'effect'
  className?: string
}) {
  const nutrients = useNutrients()
  const effects = useEffects()
  const count = builtInChangedCount(
    kind === 'nutrient' ? nutrients.data : effects.data,
  )
  if (count === 0) return null
  return (
    <>
      {' '}
      <span
        data-built-in-changed-count
        className={cn(
          badgeVariants({ variant: 'warning-inverse' }),
          'normal-case',
          className,
        )}
      >
        {count}
      </span>
    </>
  )
}
