import type { ReactNode } from 'react'
import { cn } from '@/lib/utils'

interface ToolbarProps {
  children: ReactNode
  className?: string
  /**
   * `row1` (default): the top bar look, a surface background and a 2px line
   * under it. `row2`: row 2 of `ListHeaderRows`, no background and no line
   * (design guide, *Patterns › List Toolbars*). `ItemListToolbar` and the
   * Settings › Locations sort row use it. The row is also in the DOM as
   * `data-toolbar-row`, so a test can tell the two rows apart.
   */
  variant?: 'row1' | 'row2'
}

export function Toolbar({
  children,
  className,
  variant = 'row1',
}: ToolbarProps) {
  return (
    <div
      data-toolbar-row={variant}
      className={cn(
        'flex items-center gap-2 px-3 py-2',
        variant === 'row1' &&
          'border-b-2 border-accessory-default bg-background-surface',
        className,
      )}
    >
      {children}
    </div>
  )
}
