import { Check, ChevronDown } from 'lucide-react'
import { useId, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import { type LocalizedNames, namesInclude } from '@/types'

/** The kind of entity. It picks the texts (hint, search label, list label). */
export type EntitySwitcherKind = 'shelf' | 'vendor' | 'recipe' | 'tag' | 'cart'

export interface EntitySwitcherEntry {
  id: string
  /** The shown name, from `useDisplayName()` (or a fixed text, for example "Unsorted"). */
  label: string
  /**
   * Every name of the row, in every language. Search matches any of them
   * (the rule of `rowNameIncludes`). Without it, search matches `label`.
   */
  names?: LocalizedNames
  /** A child tag's depth under its parent (0 = top). Indents the row. */
  depth?: number
  /** Overrides the switcher's `nameClassName` for this row (for example a fixed text). */
  nameClassName?: string
}

export interface EntitySwitcherGroup {
  id: string
  /** Only for tags: the tag type's name. */
  heading?: string
  entries: EntitySwitcherEntry[]
}

interface EntitySwitcherProps {
  kind: EntitySwitcherKind
  /** The entry with the check mark. */
  currentId: string
  /** The trigger text: the current entity's name. */
  currentLabel: string
  /** The rows, in the order of the list page Back goes to. */
  groups: EntitySwitcherGroup[]
  /** Called with the picked id. Not called for the current entry. */
  onSelect: (id: string) => void
  /**
   * The Name Display Convention: `capitalize` for shelf, recipe and tag
   * names, `normal-case` for vendor names (they may use their own casing).
   */
  nameClassName?: string
  className?: string
}

/** The search text matches an entry: any of its names, ignoring case. */
export function entryMatches(entry: EntitySwitcherEntry, query: string) {
  const q = query.trim()
  if (q === '') return true
  if (entry.names) return namesInclude(entry.names, q)
  return entry.label.toLowerCase().includes(q.toLowerCase())
}

/**
 * The entity name in a top bar, as a switcher to the other entities of the
 * same kind (design
 * `docs/global/navigation/2026-12-05-entity-switcher-design.md`).
 *
 * Render it INSIDE the page `<h1>`. The heading's text and the button's name
 * are both the entity name (WCAG 2.5.3 Label in Name). The hint ("Switch to
 * another shelf") is a `hidden` span named by `aria-describedby`, rendered in
 * a portal to the body: read as the button's description, and not part of
 * the heading's text or name.
 *
 * The popover is a `cmdk` list with a search box at the top. Filtering is
 * ours (`shouldFilter={false}`), so the rows keep the order they were given
 * in: the order of the list page. The caller navigates with `replace: true`.
 */
export function EntitySwitcher({
  kind,
  currentId,
  currentLabel,
  groups,
  onSelect,
  nameClassName,
  className,
}: EntitySwitcherProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const hintId = useId()

  const shown = groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => entryMatches(entry, query)),
    }))
    .filter((group) => group.entries.length > 0)

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    // A new opening starts with an empty search
    if (!next) setQuery('')
  }

  const pick = (id: string) => {
    handleOpenChange(false)
    if (id !== currentId) onSelect(id)
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {/* The hint lives OUTSIDE the h1 (a portal to the body), so the
          heading's text is the entity name only. Inside it, a `hidden` span
          was still part of the h1's textContent ("Fruit ShelfSwitch to
          another shelf"), which E2E `toHaveText` reads. */}
      {createPortal(
        <span id={hintId} hidden>
          {t(`entitySwitcher.${kind}.hint`)}
        </span>,
        document.body,
      )}
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-describedby={hintId}
          className={cn(
            `inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm
            -mx-1 px-1 py-0.5 text-left font-[inherit] text-[length:inherit]
            hover:bg-background-base
            focus-visible:outline-2 focus-visible:-outline-offset-2`,
            className,
          )}
        >
          <span className={cn('truncate', nameClassName)}>{currentLabel}</span>
          <ChevronDown
            aria-hidden="true"
            className="size-4 shrink-0 opacity-70"
          />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t(`entitySwitcher.${kind}.list`)}
        // At most the room Radix measures under (or over) the trigger, so
        // the list never runs off a short screen
        className="flex w-[min(20rem,calc(100vw-2rem))] max-h-[var(--radix-popover-content-available-height)] flex-col p-0"
      >
        <Command
          className="min-h-0"
          shouldFilter={false}
          loop
          label={t(`entitySwitcher.${kind}.search`)}
          defaultValue={currentId}
        >
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={t(`entitySwitcher.${kind}.search`)}
          />
          <CommandList className="min-h-0 p-1">
            <CommandEmpty>{t('entitySwitcher.empty')}</CommandEmpty>
            {shown.map((group) => (
              <CommandGroup
                key={group.id}
                {...(group.heading !== undefined
                  ? { heading: group.heading }
                  : {})}
              >
                {group.entries.map((entry) => {
                  const isCurrent = entry.id === currentId
                  return (
                    <CommandItem
                      key={entry.id}
                      value={entry.id}
                      onSelect={() => pick(entry.id)}
                      data-current={isCurrent ? 'true' : undefined}
                      className={isCurrent ? 'bg-background-elevated' : ''}
                      style={
                        entry.depth
                          ? { paddingLeft: `${0.5 + entry.depth * 1}rem` }
                          : undefined
                      }
                    >
                      <Check
                        aria-hidden="true"
                        className={isCurrent ? 'opacity-100' : 'opacity-0'}
                      />
                      <span
                        className={cn(
                          'min-w-0 truncate',
                          entry.nameClassName ?? nameClassName,
                        )}
                      >
                        {entry.label}
                      </span>
                      {isCurrent && (
                        <span className="sr-only">
                          {' '}
                          {t('entitySwitcher.current')}
                        </span>
                      )}
                    </CommandItem>
                  )
                })}
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}
