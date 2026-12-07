import { createLink } from '@tanstack/react-router'
import type { LucideIcon } from 'lucide-react'
import type { AnchorHTMLAttributes, ReactNode, Ref } from 'react'
import { cn } from '@/lib/utils'

// Row 2 of a detail page: the page's tabs (design guide, *Patterns ›
// Detail Page Top Bar*). Row 1 is `LayoutInnerPages`' toolbar: back, the
// title and the actions (Save, a settings link). Pass this as
// `LayoutInnerPages`' `tabs` prop. The item page, and the tag, vendor,
// recipe and shelf pages of Settings use it.
//
// Each tab fills an equal share of the row. Below `sm` only the icon shows;
// the name stays as visually hidden text, so it is the link's accessible
// name at every width. The open tab has a darker line: TanStack Router puts
// `data-status="active"` (and `aria-current="page"`) on the active link.

interface DetailTabsProps {
  /** The accessible name of the `<nav>`, for example "Item sections". */
  label: string
  children: ReactNode
}

export function DetailTabs({ label, children }: DetailTabsProps) {
  return (
    <nav
      aria-label={label}
      className="flex w-[100cqw] border-b-2 border-accessory-default bg-background-surface"
    >
      {children}
    </nav>
  )
}

interface DetailTabAnchorProps
  extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'children'> {
  icon: LucideIcon
  /** The tab's name: visible from `sm` up, the accessible name always. */
  label: string
  ref?: Ref<HTMLAnchorElement>
}

function DetailTabAnchor({
  icon: Icon,
  label,
  className,
  ref,
  ...props
}: DetailTabAnchorProps) {
  return (
    <a
      ref={ref}
      {...props}
      className={cn(
        'flex-1 flex items-center justify-center gap-2 px-2 py-3 -mb-[2px] border-b-2 border-accessory-default text-sm hover:bg-background-base transition-colors data-[status=active]:border-foreground-muted',
        className,
      )}
    >
      <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span className="sr-only sm:not-sr-only">{label}</span>
    </a>
  )
}

/**
 * One tab of `DetailTabs`: a TanStack Router `Link` (typed `to` and
 * `params`, `activeOptions`, `onClick` for an unsaved-changes guard) with
 * an `icon` and a `label`.
 */
export const DetailTab = createLink(DetailTabAnchor)
