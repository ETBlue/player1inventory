// The data of the "Missing names" page and of its sidebar count (catalog
// templates design 8; plan PR T3, task T3.2). Both modes.
//
// Reads: the six catalog read hooks, the same ones the Settings lists use, so
// the list follows every write and every live update without a query of
// its own. The rule is `missingNames` (`lib/missingNames.ts`).
//
// Writes (`useApproveMissingNames`):
// - local: one existing update hook per row (phase 1, design 8). Each sends
//   the stored map with the ONE new language added, through `newNames`, so
//   the existing language is never changed.
// - cloud: ONE `applyNames` mutation for every line (phase 2, design 9.4;
//   plan PR M2), template proposals included. The server fills EMPTY
//   languages only, and answers the fills it skipped because someone else
//   filled the language in the meantime.
import { useCallback, useMemo } from 'react'
import { useDataMode } from '@/hooks/useDataMode'
import { useItems, useUpdateItem } from '@/hooks/useItems'
import { useRecipes, useUpdateRecipe } from '@/hooks/useRecipes'
import { useShelvesQuery, useUpdateShelfMutation } from '@/hooks/useShelves'
import {
  useTags,
  useTagTypes,
  useUpdateTag,
  useUpdateTagType,
} from '@/hooks/useTags'
import { useUpdateVendor, useVendors } from '@/hooks/useVendors'
import {
  catalogKindOfLine,
  type MissingName,
  type MissingNameTemplate,
  missingNames,
} from '@/lib/missingNames'
import { type LocalizedNames, normaliseNames } from '@/types'
import { NAME_WRITE_LIMIT, useNameSuggestionWrites } from './useNameSuggestions'

/**
 * Cloud: at most this many rows per "Approve all shown": the most one
 * `applyNames` call takes (design 9.4). It was 50 update mutations in
 * phase 1.
 */
export const CLOUD_BULK_LIMIT = NAME_WRITE_LIMIT

/**
 * The lines one "Approve all shown" saves: all of them in local mode; in
 * cloud the first `CLOUD_BULK_LIMIT`, the limit of one `applyNames` call.
 */
export function approveBatch<T>(
  lines: readonly T[],
  mode: 'local' | 'cloud',
): T[] {
  return mode === 'cloud' ? lines.slice(0, CLOUD_BULK_LIMIT) : [...lines]
}

/**
 * The missing names of the household catalog. Pass the template to get its
 * proposals; the sidebar count passes none, so it never loads the template.
 */
export function useMissingNames(template?: MissingNameTemplate): {
  data: MissingName[] | undefined
  isLoading: boolean
  /** A list failed with nothing to show: the page says so. */
  isError: boolean
} {
  const items = useItems()
  const tags = useTags()
  const tagTypes = useTagTypes()
  const vendors = useVendors()
  const recipes = useRecipes()
  const shelves = useShelvesQuery()

  const data = useMemo(() => {
    if (
      !items.data ||
      !tags.data ||
      !tagTypes.data ||
      !vendors.data ||
      !recipes.data ||
      !shelves.data
    ) {
      return undefined
    }
    return missingNames(
      {
        items: items.data,
        tags: tags.data,
        tagTypes: tagTypes.data,
        vendors: vendors.data,
        recipes: recipes.data,
        shelves: shelves.data,
      },
      template,
    )
  }, [
    items.data,
    tags.data,
    tagTypes.data,
    vendors.data,
    recipes.data,
    shelves.data,
    template,
  ])

  const isError = [items, tags, tagTypes, vendors, recipes, shelves].some(
    (list) => list.isError,
  )
  return { data, isLoading: data === undefined && !isError, isError }
}

/**
 * Writes one missing name. `text` fills the line's EMPTY language; the map
 * keeps every language it had. Rejects on a failed write.
 */
export function useApproveMissingName(): (
  line: MissingName,
  text: string,
) => Promise<void> {
  const updateItem = useUpdateItem()
  const updateTag = useUpdateTag()
  const updateTagType = useUpdateTagType()
  const updateVendor = useUpdateVendor()
  const updateRecipe = useUpdateRecipe()
  const updateShelf = useUpdateShelfMutation()

  return useCallback(
    async (line: MissingName, text: string) => {
      const value = text.trim()
      if (value === '') return
      // Only the empty language is added. `normaliseNames` keeps the key
      // order of the map and drops nothing that was set.
      const names: LocalizedNames = normaliseNames({
        ...line.names,
        [line.missing]: value,
      })
      const id = line.rowId
      switch (line.kind) {
        case 'item':
          await updateItem.mutateAsync({ id, updates: {}, newNames: { names } })
          return
        case 'unit':
          await updateItem.mutateAsync({
            id,
            updates: {},
            newNames: { [line.field]: names },
          })
          return
        case 'tag':
          await updateTag.mutateAsync({ id, updates: {}, newNames: names })
          return
        case 'tagType':
          await updateTagType.mutateAsync({ id, updates: {}, newNames: names })
          return
        case 'vendor':
          await updateVendor.mutateAsync({ id, updates: {}, newNames: names })
          return
        case 'recipe':
          await updateRecipe.mutateAsync({ id, updates: {}, newNames: names })
          return
        case 'shelf':
          await updateShelf.mutateAsync({ id, data: {}, newNames: names })
          return
      }
    },
    [
      updateItem,
      updateTag,
      updateTagType,
      updateVendor,
      updateRecipe,
      updateShelf,
    ],
  )
}

/** One line to approve, with the text the person chose or typed. */
export interface Approval {
  line: MissingName
  text: string
}

export interface ApproveResult {
  /** How many names were written. */
  saved: number
  /** Cloud: how many were filled by someone else in the meantime. */
  skipped: number
  /** The first failure, if any. The writes before it stay. */
  error?: unknown
}

/**
 * Approves lines in both modes (design 9.4, 9.6). A blank text is left
 * out. Never rejects: a failure is in `error`.
 *
 * - local: one write per line, in order; stops at the first failure.
 * - cloud: ONE `applyNames` call for every line, template proposals too. A
 *   line with a stored suggestion sends its `suggestionId`, so `skipped`
 *   names the suggestion. The server deletes the suggestion of each target,
 *   field and language it fills or skips.
 */
export function useApproveMissingNames(): (
  approvals: readonly Approval[],
) => Promise<ApproveResult> {
  const { mode } = useDataMode()
  const approveLocal = useApproveMissingName()
  const { apply } = useNameSuggestionWrites()

  return useCallback(
    async (approvals: readonly Approval[]) => {
      const ready = approvals
        .map(({ line, text }) => ({ line, text: text.trim() }))
        .filter(({ text }) => text !== '')
      if (mode === 'cloud') {
        try {
          const { filled, skipped } = await apply(
            ready.map(({ line, text }) => ({
              kind: catalogKindOfLine(line),
              targetId: line.rowId,
              field: line.field,
              lang: line.missing,
              text,
              ...(line.suggestion ? { suggestionId: line.suggestion.id } : {}),
            })),
          )
          return { saved: filled, skipped: skipped.length }
        } catch (error) {
          return { saved: 0, skipped: 0, error }
        }
      }
      let saved = 0
      try {
        for (const { line, text } of ready) {
          await approveLocal(line, text)
          saved += 1
        }
      } catch (error) {
        return { saved, skipped: 0, error }
      }
      return { saved, skipped: 0 }
    },
    [mode, approveLocal, apply],
  )
}
