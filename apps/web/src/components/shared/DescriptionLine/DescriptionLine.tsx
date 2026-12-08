import { cn } from '@/lib/utils'

interface DescriptionLineProps {
  /** The row's description; nothing renders when it is empty or missing. */
  text: string | null | undefined
  className?: string
}

/**
 * The muted second line of a Settings list row (notes design 2026-12-07, D7
 * and 10.5): `text-sm text-foreground-muted truncate`, ONE line. Line
 * breaks show as spaces, and a long text is cut with "…"; the full text is
 * on the row's detail page. Plain text, never `capitalize` (the Name
 * Display Convention is for names only).
 *
 * A row with no description renders nothing, so it gets no empty line.
 * Used by `LocationList`, `VendorCard`, `RecipeCard`, the Settings shelf
 * rows, `TagTypeSection` (the tag type's line) and `ItemCard` with
 * `showDescription`.
 */
export function DescriptionLine({ text, className }: DescriptionLineProps) {
  const oneLine = text?.replace(/\s*\n\s*/g, ' ').trim()
  if (!oneLine) return null
  return (
    <p
      data-description-line=""
      className={cn(
        'min-w-0 truncate text-sm font-normal normal-case text-foreground-muted',
        className,
      )}
    >
      {oneLine}
    </p>
  )
}
