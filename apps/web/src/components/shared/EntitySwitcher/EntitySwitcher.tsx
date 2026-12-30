import { Check, ChevronDown, ChevronLeft, Search } from 'lucide-react'
import {
  type KeyboardEvent,
  type ReactNode,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { SearchInput } from '@/components/shared/SearchInput'
import { useSuggestionCombobox } from '@/components/shared/SuggestionList'
import { TAG_TREE_INDENT, TagTreeLines } from '@/components/tag/TagTreeLines'
import { Badge } from '@/components/ui/badge'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
  type LocalizedNames,
  namesInclude,
  searchText,
  type TagColor,
} from '@/types'

/**
 * The kind of row. It picks the texts (hint, search label, list label).
 * `location` (the Settings location page) and `settingsPage` (the household
 * settings pages, `HouseholdPageTitle`) since 2026-12-10.
 */
export type EntitySwitcherKind =
  | 'shelf'
  | 'vendor'
  | 'recipe'
  | 'tag'
  | 'cart'
  | 'location'
  | 'settingsPage'
  | 'nutrient'
  | 'effect'

export interface EntitySwitcherEntry {
  id: string
  /** The shown name, from `useDisplayName()` (or a fixed text, for example "Unsorted"). */
  label: string
  /**
   * Every name of the row, in every language. Search matches any of them
   * (the rule of `rowNameIncludes`). Without it, search matches `label`.
   */
  names?: LocalizedNames
  /**
   * A child tag's depth under its parent (0 = top). Indents the row, and
   * draws the tree lines while the search box is empty.
   */
  depth?: number
  /**
   * Only for tags: the tag type's color. The name shows as a pill, the
   * same as in the tag filter dropdown: filled for the current tag,
   * the `-inverse` pill for the others.
   */
  color?: TagColor
  /** Overrides the switcher's `nameClassName` for this row (for example a fixed text). */
  nameClassName?: string
  /**
   * Only for location rows with sub-locations (sub-locations plan PR W1a):
   * the row can be opened and folded. A press on its arrow, or ArrowRight /
   * ArrowLeft on the highlighted row, calls the switcher's `onToggle`.
   */
  fold?: { open: boolean }
  /**
   * Only for location rows: the row is under a folded row. It does not show
   * while the search box is empty; a search still finds it.
   */
  hidden?: boolean
  /**
   * Only for location rows: the names of the rows above it, "House › Go
   * bag". Shown under the name while searching, when the tree is not
   * visible (design 4.1).
   */
  path?: string
  /**
   * Only for location rows: shown after the name. The location warning mark
   * (sub-locations plan PR W3, owner answer N14), the one exception to "names
   * only, no icons" (design guide, *Patterns › Entity Switcher*).
   */
  after?: ReactNode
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
  /** Opens or folds a row with `fold` (location rows). */
  onToggle?: (id: string) => void
}

/** The search text matches an entry: any of its names, as `searchText` compares. */
export function entryMatches(entry: EntitySwitcherEntry, query: string) {
  const q = query.trim()
  if (q === '') return true
  if (entry.names) return namesInclude(entry.names, q)
  return searchText(entry.label).includes(searchText(q))
}

/**
 * The entity name in a top bar, as a switcher to the other entities of the
 * same kind (design
 * `docs/global/navigation/2026-12-05-entity-switcher-design.md`).
 *
 * Render it INSIDE the page `<h1>`. The heading's text and the button's name
 * are both the entity name (WCAG 2.5.3 Label in Name). The hint ("Switch to
 * another shelf") is the button's `title`: its accessible description (and a
 * tooltip), and not part of the heading's text or name.
 *
 * The popover holds a search box and the list, built on the app's one
 * combobox, `useSuggestionCombobox` (`components/shared/SuggestionList`):
 * the focus stays in the search box, `aria-activedescendant` names the
 * highlighted row, arrow keys move, Enter picks, and a key pressed while an
 * IME composes is left to it. `alwaysOpen` shows the list whenever it has
 * rows. The search box is `SearchInput`: Escape with text clears it and the
 * popover stays; Escape with no text closes the popover (Radix), which puts
 * the focus back on the trigger. The rows keep the order they were given in: the order of the list
 * page. The caller navigates with `replace: true`.
 */
export function EntitySwitcher({
  kind,
  currentId,
  currentLabel,
  groups,
  onSelect,
  nameClassName,
  className,
  onToggle,
}: EntitySwitcherProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)

  const pick = (id: string) => {
    setOpen(false)
    if (id !== currentId) onSelect(id)
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          // The hint is the button's description, from `title` (also a
          // tooltip on hover). Not a span: any span in the button, hidden
          // or not, is part of the h1's text (E2E `toHaveText` reads it),
          // and a portal to the body broke the tests' unmount.
          title={t(`entitySwitcher.${kind}.hint`)}
          className={cn(
            `inline-flex max-w-full min-w-0 items-center gap-1 rounded-sm
            -mx-1 px-1 py-0.5 text-left font-[inherit] text-[length:inherit]
            hover:bg-background-base
            focus-visible:outline-2 focus-visible:-outline-offset-2`,
            className,
          )}
        >
          <span className={cn('truncate', nameClassName)}>{currentLabel}</span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label={t(`entitySwitcher.${kind}.list`)}
        // At most the room Radix measures under (or over) the trigger, so
        // the list never runs off a short screen
        className="flex w-[min(20rem,calc(100vw-2rem))] max-h-[var(--radix-popover-content-available-height)] flex-col p-0"
      >
        {/* Mounted only while open, so each opening starts with an empty
            search and the highlight on the current entry */}
        <SwitcherPanel
          kind={kind}
          currentId={currentId}
          groups={groups}
          nameClassName={nameClassName}
          onPick={pick}
          onToggle={onToggle}
        />
      </PopoverContent>
    </Popover>
  )
}

interface SwitcherRow {
  entry: EntitySwitcherEntry
  /** The group heading (the tag type), or none */
  heading: string | undefined
}

function SwitcherPanel({
  kind,
  currentId,
  groups,
  nameClassName,
  onPick,
  onToggle,
}: {
  kind: EntitySwitcherKind
  currentId: string
  groups: EntitySwitcherGroup[]
  nameClassName: string | undefined
  onPick: (id: string) => void
  onToggle: ((id: string) => void) | undefined
}) {
  const { t } = useTranslation()
  const [query, setQuery] = useState('')
  const searchLabel = t(`entitySwitcher.${kind}.search`)
  const searching = query.trim() !== ''
  // The row the person just opened or folded keeps the highlight, so the
  // next arrow key goes on from it, not from the current entry.
  const [toggledId, setToggledId] = useState<string | null>(null)
  // A fold column only when some row can fold (location rows with
  // sub-locations), so every other switcher looks as before.
  const hasFolds = groups.some((group) =>
    group.entries.some((entry) => entry.fold !== undefined),
  )
  const toggle = (id: string) => {
    setToggledId(id)
    onToggle?.(id)
  }
  // The highlighted row, for the key handler (the combobox owns the state)
  const activeIndexRef = useRef(-1)

  // One flat list in list order; a row keeps its group's heading. The same
  // array while the search text is the same: a new array resets the
  // highlight (`useSuggestionCombobox`).
  const rows = useMemo<SwitcherRow[]>(
    () =>
      groups.flatMap((group) =>
        group.entries
          // While the search box is empty, a row under a folded row does
          // not show; a search finds every row (design 4.2)
          .filter((entry) =>
            query.trim() === '' ? !entry.hidden : entryMatches(entry, query),
          )
          .map((entry) => ({ entry, heading: group.heading })),
      ),
    [groups, query],
  )
  // Start on the current entry, so one arrow press goes to its neighbour
  const currentIndex = rows.findIndex((row) => row.entry.id === currentId)
  const toggledIndex =
    toggledId === null
      ? -1
      : rows.findIndex((row) => row.entry.id === toggledId)

  const combobox = useSuggestionCombobox<SwitcherRow>({
    rows,
    enabled: true,
    alwaysOpen: true,
    initialActiveIndex:
      query === '' ? (toggledIndex !== -1 ? toggledIndex : currentIndex) : -1,
    // ArrowRight opens and ArrowLeft folds the highlighted location row,
    // only while the search box is empty (else they move the caret)
    onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      if (searching) return
      if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return
      const row = rows[activeIndexRef.current]
      const fold = row?.entry.fold
      if (!row || !fold) return
      if (fold.open === (event.key === 'ArrowRight')) return
      event.preventDefault()
      toggle(row.entry.id)
    },
    label: t(`entitySwitcher.${kind}.list`),
    listClassName:
      'mt-0 min-h-0 max-h-80 rounded-none border-0 bg-transparent p-1 divide-y-0',
    groupLabel: (row) => row.heading,
    rowKey: (row) => row.entry.id,
    renderRow: (row) => {
      const isCurrent = row.entry.id === currentId
      const depth = row.entry.depth ?? 0
      const { color } = row.entry
      const nameClass = row.entry.nameClassName ?? nameClassName
      return (
        <span
          data-current={isCurrent ? 'true' : undefined}
          className="relative flex items-center gap-2"
          style={
            depth > 0 ? { marginLeft: depth * TAG_TREE_INDENT } : undefined
          }
        >
          {/* While searching, a row's parent may be hidden, so a line would
              point at the wrong row: keep the indent, leave out the lines */}
          {query === '' && !hasFolds && (
            <TagTreeLines depth={depth} inset={8} stubWidth={8} rowGap={8} />
          )}
          {color ? (
            <Badge
              data-testid="entity-switcher-pill"
              variant={isCurrent ? color : `${color}-inverse`}
              // Above the tree lines of the rows below, which start under it
              className={cn('relative z-10 min-w-0 max-w-full', nameClass)}
            >
              <span className="truncate">{row.entry.label}</span>
            </Badge>
          ) : (
            <span className="flex min-w-0 flex-col">
              <span className={cn('min-w-0 truncate', nameClass)}>
                {row.entry.label}
                {row.entry.fold && !searching && (
                  <span className="sr-only">
                    {' '}
                    {t(
                      row.entry.fold.open
                        ? 'locationTree.opened'
                        : 'locationTree.folded',
                    )}
                  </span>
                )}
              </span>
              {/* While searching, the tree is not visible: the path says
                  where the row is (design 4.1) */}
              {searching && row.entry.path && (
                <span className="truncate text-xs text-foreground-muted normal-case">
                  {' '}
                  {row.entry.path}
                </span>
              )}
            </span>
          )}
          {row.entry.after && <> {row.entry.after}</>}
          {isCurrent && (
            <>
              <span className="sr-only"> {t('entitySwitcher.current')}</span>
              <Check
                aria-hidden="true"
                data-testid="entity-switcher-check"
                className="ml-auto size-4 shrink-0"
              />
            </>
          )}
          {/* The fold arrow is at the RIGHT end, after the check, like the
              recipe cards of the Cooking page (owner review of #729): a
              left arrow when folded, a down arrow when open. */}
          {hasFolds &&
            !searching &&
            (row.entry.fold ? (
              // A mouse target only: the keyboard uses ArrowRight and
              // ArrowLeft on the input, and the state is in the row's
              // text below (an option may hold no button)
              // biome-ignore lint/a11y/noStaticElementInteractions: see above
              // biome-ignore lint/a11y/useKeyWithClickEvents: see above
              <span
                aria-hidden="true"
                data-testid="entity-switcher-fold"
                className={cn(
                  '-my-1 flex size-6 shrink-0 items-center justify-center rounded-sm hover:bg-background-base',
                  !isCurrent && 'ml-auto',
                )}
                onClick={(event) => {
                  // Not a pick of the row
                  event.stopPropagation()
                  toggle(row.entry.id)
                }}
              >
                {row.entry.fold.open ? (
                  <ChevronDown className="size-4" />
                ) : (
                  <ChevronLeft className="size-4" />
                )}
              </span>
            ) : (
              <span
                aria-hidden="true"
                className={cn('size-6 shrink-0', !isCurrent && 'ml-auto')}
              />
            ))}
        </span>
      )
    },
    onPick: (row) => onPick(row.entry.id),
  })
  activeIndexRef.current = combobox.activeIndex

  return (
    <>
      <div className="flex items-center gap-2 px-2 border-b border-accessory-default">
        <Search
          aria-hidden="true"
          className="size-4 shrink-0 text-foreground-muted"
        />
        {/* The app's one search field: Escape with text clears it first
            and the popover stays; a second Escape closes the popover. The
            list filters on the picked characters, never mid-composition */}
        <SearchInput
          label={searchLabel}
          value={query}
          onValueChange={setQuery}
          className="h-9 px-0 outline-none"
          inputProps={combobox.inputProps}
        />
      </div>
      {combobox.suggestions ?? (
        <p className="py-4 text-center text-sm text-foreground-muted">
          {t('entitySwitcher.empty')}
        </p>
      )}
    </>
  )
}
