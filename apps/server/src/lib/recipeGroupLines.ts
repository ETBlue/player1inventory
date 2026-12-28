import { GraphQLError } from 'graphql'

// Recipe group lines (interchangeable groups plan PR G1b, task G1b.1): a
// recipe line that names an interchangeable group ("葉菜, 1 份").

/** `extensions.reason` when a line amount is 0 or below. */
export const AMOUNT_NOT_POSITIVE = 'AMOUNT_NOT_POSITIVE'
/** `extensions.reason` when one list names a group twice. */
export const ITEM_GROUP_REPEATED = 'ITEM_GROUP_REPEATED'

export interface RecipeGroupLineIn {
  groupId: string
  defaultAmount: number
}

export interface RecipeGroupLineRow {
  groupId: string
  defaultAmount: number
  order: number
}

/**
 * Checks a list a person sent and gives each line its `order` (the list
 * position). Refuses, before any write: an amount of 0 or below, and a group
 * named twice (the key is recipe + group). The caller checks the group ids
 * with `requireCatalogIds`.
 */
export function recipeGroupLinesForWrite(lines: readonly RecipeGroupLineIn[]): RecipeGroupLineRow[] {
  const seen = new Set<string>()
  return lines.map((line, order) => {
    if (!(line.defaultAmount > 0)) {
      throw new GraphQLError(`A group line amount must be above 0; got ${line.defaultAmount}`, {
        extensions: { code: 'BAD_USER_INPUT', reason: AMOUNT_NOT_POSITIVE, groupId: line.groupId },
      })
    }
    if (seen.has(line.groupId)) {
      throw new GraphQLError(`A recipe names the group ${line.groupId} twice`, {
        extensions: { code: 'BAD_USER_INPUT', reason: ITEM_GROUP_REPEATED, groupId: line.groupId },
      })
    }
    seen.add(line.groupId)
    return { groupId: line.groupId, defaultAmount: line.defaultAmount, order }
  })
}

/** The answer of `Recipe.groupLines`: by `order`, then by group id. */
export function sortedGroupLines(rows: readonly RecipeGroupLineRow[]): RecipeGroupLineRow[] {
  return rows
    .map((r) => ({ groupId: r.groupId, defaultAmount: r.defaultAmount, order: r.order }))
    .sort((a, b) => a.order - b.order || (a.groupId < b.groupId ? -1 : a.groupId > b.groupId ? 1 : 0))
}
