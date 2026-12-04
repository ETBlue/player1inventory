import { ChevronDown } from 'lucide-react'
import { Fragment } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type PlannedTagRow,
  type TagBadgeRow,
  useTagTypeRows,
} from '@/components/tag/TagTypeSection'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { type NamedRow, useDisplayName } from '@/hooks/useDisplayName'

// One tag type as one row with a dropdown menu, for Add Item (design B14,
// owner decision 2026-12-04: "Use dropdown menus for tags to reduce dialog
// height"). The item Tags tab keeps its badges (`TagTypeSection`).
//
// - The row: the type name, then a button with the chosen tags ("None"
//   when nothing is chosen). A long list is cut on screen; the button's
//   accessible name always holds the whole list.
// - The menu: the type's tags in tree order (`mergePlannedRows`), one
//   checkbox item each. A press toggles the tag and keeps the menu open.
// - A "new" row (a template tag the household lacks) shows the visible
//   mark `common.templateFill.newTag` in the menu, so its name is
//   "Drinks new", and names the Tags note in `aria-describedby`.
//
// This component draws only. The selection and its rules stay in
// `NewItemDialog`.

/** Each menu step indents a child this far past its parent */
const INDENT_PX = 16
/** The item's own left padding (`px-2`) */
const BASE_PADDING_PX = 8

export interface TagTypeMenuProps {
  /** The tag type: its names, and whether it is new */
  heading: NamedRow & { isNew?: boolean | undefined }
  rows: readonly TagBadgeRow[]
  /** The tags shown as chosen */
  shownIds: readonly string[]
  onToggle: (tagId: string) => void
  /** The id of the note that a "new" menu item names in `aria-describedby` */
  describedBy?: string | undefined
  /**
   * Tags the page fixed on (search Create design, D1): shown checked, as a
   * disabled menu item, so they cannot be turned off
   */
  lockedIds?: readonly string[] | undefined
}

export function TagTypeMenu({
  heading,
  rows,
  shownIds,
  onToggle,
  describedBy,
  lockedIds,
}: TagTypeMenuProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const newSuffix = t('items.addDialog.tagMenu.newSuffix', {
    mark: t('common.templateFill.newTag'),
  })
  const separator = t('common.templateFill.nameSeparator')
  const newMark = (
    <>
      {' '}
      <span className="normal-case">{t('common.templateFill.newTag')}</span>
    </>
  )

  // In menu order, not in the order the tags were chosen
  const chosen = rows.filter((row) => shownIds.includes(row.id))
  const label = (row: NamedRow & { isNew?: boolean | undefined }) =>
    `${displayName(row)}${row.isNew ? newSuffix : ''}`
  const summary =
    chosen.length > 0
      ? chosen.map(label).join(separator)
      : t('items.addDialog.tagMenu.none')

  return (
    <div className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)] items-center gap-2">
      <span className="text-sm capitalize break-words">
        {displayName(heading)}
        {heading.isNew && newMark}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="neutral-outline"
            size="sm"
            className="w-full min-w-0 justify-between font-normal"
            aria-label={t('items.addDialog.tagMenu.label', {
              type: label(heading),
              tags: summary,
            })}
          >
            <span className="truncate">
              {chosen.length > 0
                ? chosen.map((row, index) => (
                    <Fragment key={row.id}>
                      {index > 0 && separator}
                      <span className="capitalize">{displayName(row)}</span>
                      {row.isNew && (
                        <span className="normal-case">{newSuffix}</span>
                      )}
                    </Fragment>
                  ))
                : summary}
            </span>
            <ChevronDown aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="start"
          collisionPadding={16}
          className="max-w-[calc(100vw-2rem)]"
        >
          {rows.length === 0 && (
            <p className="px-2 py-1.5 text-sm text-foreground-muted">
              {t('items.addDialog.tagMenu.empty')}
            </p>
          )}
          {rows.map((row) => (
            <DropdownMenuCheckboxItem
              key={row.id}
              checked={shownIds.includes(row.id)}
              disabled={lockedIds?.includes(row.id) ?? false}
              onCheckedChange={() => onToggle(row.id)}
              // Keep the menu open: more than one tag can be chosen
              onSelect={(event) => event.preventDefault()}
              aria-describedby={row.isNew ? describedBy : undefined}
              style={{ paddingLeft: BASE_PADDING_PX + row.depth * INDENT_PX }}
            >
              <span className="capitalize">{displayName(row)}</span>
              {row.isNew && newMark}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

export interface StoredTagTypeMenuProps
  extends Omit<TagTypeMenuProps, 'heading' | 'rows'> {
  /** A stored tag type */
  tagType: NamedRow & { id: string }
  /** The "new" rows under this type */
  plannedRows?: readonly PlannedTagRow[] | undefined
}

/** A stored tag type: reads its tags, adds the planned rows */
export function StoredTagTypeMenu({
  tagType,
  plannedRows,
  ...rest
}: StoredTagTypeMenuProps) {
  const rows = useTagTypeRows(tagType.id, plannedRows)
  return <TagTypeMenu {...rest} heading={tagType} rows={rows} />
}
