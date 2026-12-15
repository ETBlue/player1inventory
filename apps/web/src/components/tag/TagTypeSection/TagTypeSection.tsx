import { Plus, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { useFormLocked } from '@/components/shared/FormLock'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { type NamedRow, useDisplayName } from '@/hooks/useDisplayName'
import { useTagsWithDepth } from '@/hooks/useTags'
import { pressOnEnterOrSpace } from '@/lib/pressKeys'
import type { LocalizedNames, TagColor } from '@/types'

// The tag badges of one tag type: a heading, then one toggle badge per tag,
// indented by depth, then "New Tag" (template fill form, plan task F.3).
// Moved from the item Tags tab (`routes/items/$id/tags.tsx`), which draws
// exactly what it drew before.
//
// Two exports:
// - `TagTypeBadges` draws the rows it is given. It reads no data, so Add
//   Item can draw a tag type that does not exist yet (a NEW type has no id
//   to read tags with).
// - `TagTypeSection` reads the type's stored tags (`useTagsWithDepth`),
//   adds the planned rows (`mergePlannedRows`), and draws `TagTypeBadges`.
//
// A row or a heading with `isNew` shows the visible text
// `common.templateFill.newTag` ("new") inside it, so a badge's name is
// "Vegetarian new" (design section 9). The Tags tab never passes planned
// rows, so it shows no mark.

/** One badge row */
export interface TagBadgeRow extends NamedRow {
  id: string
  /** 0 for a top-level tag, 1 for its child, and so on */
  depth: number
  /** A tag the household does not have yet: shows "new" */
  isNew?: boolean | undefined
}

/** A tag that Add Item will create: a "new" badge under an existing type */
export interface PlannedTagRow {
  /** `template:<key>` (design section 5) */
  id: string
  names: LocalizedNames
  /** A stored tag, or another planned row. Left out: a top-level tag */
  parentId?: string | undefined
}

/**
 * The stored rows with the planned rows added. Each planned row goes right
 * after its parent's subtree, one level deeper than the parent. A planned
 * row whose parent is planned too goes after that planned row. A planned
 * row with no parent, or with a parent that is in neither list, goes at
 * the end, at the top level. Every planned row gets `isNew: true`.
 */
export function mergePlannedRows(
  rows: readonly TagBadgeRow[],
  planned: readonly PlannedTagRow[],
): TagBadgeRow[] {
  const result: TagBadgeRow[] = [...rows]
  const plannedIds = new Set(planned.map((row) => row.id))
  let waiting = [...planned]
  // A child may be listed before its planned parent, so place rows in
  // rounds until a round places nothing
  while (waiting.length > 0) {
    const next: PlannedTagRow[] = []
    for (const row of waiting) {
      const parentAt = row.parentId
        ? result.findIndex((r) => r.id === row.parentId)
        : -1
      if (parentAt === -1 && row.parentId && plannedIds.has(row.parentId)) {
        next.push(row) // its planned parent is not placed yet
        continue
      }
      const newRow: TagBadgeRow = {
        id: row.id,
        names: row.names,
        depth: 0,
        isNew: true,
      }
      const parent = result[parentAt]
      if (parent === undefined) {
        result.push(newRow)
        continue
      }
      // After the parent's whole subtree: skip every deeper row below it
      let at = parentAt + 1
      while ((result[at]?.depth ?? -1) > parent.depth) at++
      result.splice(at, 0, { ...newRow, depth: parent.depth + 1 })
    }
    if (next.length === waiting.length) {
      // The planned parents form a loop: put the rest at the top level
      for (const row of next) {
        result.push({ id: row.id, names: row.names, depth: 0, isNew: true })
      }
      break
    }
    waiting = next
  }
  return result
}

export interface TagTypeBadgesProps {
  /** The tag type: its names, its color, and whether it is new */
  heading: NamedRow & { color: TagColor; isNew?: boolean | undefined }
  /** 2 on the item Tags tab (the default); 3 in Add Item, under its title */
  headingLevel?: 2 | 3
  /**
   * A line above the heading (`SectionHeading`). `true` by default; the
   * first tag type of a page passes `false`
   */
  lineAbove?: boolean | undefined
  rows: readonly TagBadgeRow[]
  /** The tags shown as selected */
  shownIds: readonly string[]
  onToggle: (tagId: string) => void
  /** Left out (a household member, Add Item): no "New Tag" button */
  onAddTag?: (() => void) | undefined
  /** A household member cannot toggle: the badges are aria-disabled */
  readOnly?: boolean | undefined
  /**
   * A Save is running. The badges are aria-disabled and a press does
   * nothing, so the list sent is the list on screen (owner answer 9A).
   * Inside a `FormLockProvider` the form lock does the same by itself.
   */
  saving?: boolean | undefined
  /** The id of the note that a "new" badge names in `aria-describedby` */
  describedBy?: string | undefined
}

export function TagTypeBadges({
  heading,
  headingLevel = 2,
  lineAbove = true,
  rows,
  shownIds,
  onToggle,
  onAddTag,
  readOnly = false,
  saving = false,
  describedBy,
}: TagTypeBadgesProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  // The form around the badges saves (design guide, *Patterns › Forms*,
  // *While a save runs*): no press, like `saving`
  const formLocked = useFormLocked()
  const off = saving || formLocked
  const press = (tagId: string) => {
    if (!off) onToggle(tagId)
  }
  const newMark = (
    <>
      {' '}
      <span className="normal-case">{t('common.templateFill.newTag')}</span>
    </>
  )

  return (
    <div>
      <SectionHeading
        as={headingLevel === 3 ? 'h3' : 'h2'}
        lineAbove={lineAbove}
        className="mb-2"
      >
        {/* A tag type name shows in title case; the heading itself does not */}
        <span className="capitalize">{displayName(heading)}</span>
        {heading.isNew && newMark}
      </SectionHeading>

      <div className="space-y-1">
        {rows.map((tag) => {
          const isSelected = shownIds.includes(tag.id)
          const depth = tag.depth
          return (
            <div
              key={tag.id}
              className="relative"
              style={depth > 0 ? { marginLeft: depth * 16 } : undefined}
            >
              {Array.from({ length: depth }, (_, i) => i * 16 + 8).map(
                (leftPx) => (
                  <div
                    key={`connector-at-${leftPx}px`}
                    className="border-r border-accessory-emphasized absolute"
                    style={{
                      right: 'auto',
                      top: '-14px',
                      bottom: '10px',
                      left: `-${leftPx}px`,
                    }}
                  />
                ),
              )}
              {depth > 0 && (
                <div className="absolute w-2 h-px bg-accessory-emphasized -left-2 top-3" />
              )}
              <Badge
                role="button"
                aria-pressed={isSelected}
                aria-disabled={readOnly || off || undefined}
                aria-describedby={tag.isNew ? describedBy : undefined}
                // Reached by Tab and pressed with Enter or Space (owner
                // answer 8A). A read-only badge is not in the Tab order.
                tabIndex={readOnly ? undefined : 0}
                variant={
                  isSelected ? heading.color : `${heading.color}-inverse`
                }
                className={`${readOnly ? 'cursor-default' : 'cursor-pointer'} z-10 relative`}
                onClick={() => press(tag.id)}
                onKeyDown={
                  readOnly
                    ? undefined
                    : pressOnEnterOrSpace(() => press(tag.id))
                }
              >
                {displayName(tag)}
                {tag.isNew && newMark}
                {isSelected && <X className="ml-1 h-3 w-3" />}
              </Badge>
            </div>
          )
        })}
        {onAddTag && (
          <Button
            variant="neutral-ghost"
            size="sm"
            // `-mb-1`, not `-my-1` (the Vendors and Recipes tabs): here the
            // button sits BELOW the last tag badge, and a top margin of -4px
            // left no gap. The badge is 20px high, so it needs 4px of clear
            // space to meet axe's target-size rule (24px). The badges are
            // focusable since owner answer 8A, so the rule checks them.
            className="px-0 py-0 gap-1 text-xs -mb-1"
            onClick={onAddTag}
          >
            <Plus />
            {t('items.tags.newTag.button')}
          </Button>
        )}
      </div>
    </div>
  )
}

export interface TagTypeSectionProps
  extends Omit<TagTypeBadgesProps, 'heading' | 'rows' | 'onAddTag'> {
  /** A stored tag type */
  tagType: NamedRow & { id: string; color: TagColor }
  /** The "new" badges under this type (Add Item). The Tags tab passes none */
  plannedRows?: readonly PlannedTagRow[] | undefined
  /** Left out for a household member: no "New Tag" button */
  onAddTag?: ((typeId: string) => void) | undefined
}

/**
 * The rows of one stored tag type: its tags in tree order
 * (`useTagsWithDepth`), with the planned rows added (`mergePlannedRows`).
 * Shared by `TagTypeSection` (badges) and `StoredTagTypeMenu` (Add Item's
 * menu, design B14), so both draw the same rows.
 */
export function useTagTypeRows(
  tagTypeId: string,
  plannedRows: readonly PlannedTagRow[] = [],
): TagBadgeRow[] {
  const { data: tagsWithDepth = [] } = useTagsWithDepth(tagTypeId)
  // The whole tag goes to `displayName`, as before the move
  const stored: TagBadgeRow[] = tagsWithDepth.map((tag) => ({
    ...tag,
    depth: tag.depth ?? 0,
  }))
  return mergePlannedRows(stored, plannedRows)
}

export function TagTypeSection({
  tagType,
  plannedRows = [],
  onAddTag,
  ...rest
}: TagTypeSectionProps) {
  const rows = useTagTypeRows(tagType.id, plannedRows)

  return (
    <TagTypeBadges
      {...rest}
      heading={tagType}
      rows={rows}
      onAddTag={onAddTag ? () => onAddTag(tagType.id) : undefined}
    />
  )
}
