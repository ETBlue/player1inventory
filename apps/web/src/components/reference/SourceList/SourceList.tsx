import { ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LinkList } from '@/components/shared/LinkList'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Link } from '@/types'

/**
 * The sources of a nutrient, an effect, a limit or a nutrient → effect link,
 * folded by default (owner review of PR #664, round 2): a button "3 sources"
 * opens the list, so a long page stays short. The button has
 * `aria-expanded`; the list stays in the page, `hidden` while folded, so
 * `aria-controls` always points at it. Each source is a `LinkList` row with
 * what the source is about (`builtInTitles`) and its page title.
 *
 * The same rule everywhere a source list shows: the nutrient and effect Info
 * tab (read only), the limits, the compare view and the link tabs. An empty
 * list renders nothing; the caller says "No source" where that matters.
 */
export function SourceList({
  links,
  name,
  className,
}: {
  links: readonly Link[]
  /** The nutrient, effect or link the sources belong to: names the list. */
  name: string
  className?: string
}) {
  const { t } = useTranslation()
  const listId = useId()
  const [open, setOpen] = useState(false)
  if (links.length === 0) return null
  return (
    <div className={cn('space-y-1', className)} data-source-list>
      <Button
        type="button"
        variant="neutral-link"
        size="xs"
        className="px-0"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((was) => !was)}
      >
        <ChevronDown
          aria-hidden="true"
          className={cn('size-4 transition-transform', !open && '-rotate-90')}
        />
        {t('reference.sourceCount', { count: links.length })}
      </Button>
      <div id={listId} hidden={!open}>
        <LinkList links={links} name={name} entity="item" builtInTitles />
      </div>
    </div>
  )
}
