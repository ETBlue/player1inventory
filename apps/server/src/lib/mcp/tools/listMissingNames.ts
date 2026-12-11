import { type LocalizedNames, NAME_LANGUAGES, type NameLanguage, parseRef } from '@p1i/types'
import { CATALOG_NAMES } from '../documents.js'
import { type NamePair, namesMap, type QueryRunner, ToolError } from '../shared.js'

// The `list_missing_names` tool (catalog templates plan PR M1, task M1.6;
// design 9.5). The catalog rows with an EMPTY language, per kind and field,
// with the names they have, and whether a suggestion is already pending. At
// most MAX_MISSING_NAMES per call, with a cursor.
//
// It reads through `runQuery` (one document, `CATALOG_NAMES`) and computes
// the list here, so it needs no new query field. A field whose map is empty
// in BOTH languages (an item with no unit) is not missing a name: it has no
// value at all, and is left out. Built-in nutrients and effects have both
// names in code: only the household's OWN rows are listed.
//
// The cursor is the position in a fixed order (kind, then the order the
// query gives, then field, then language). A write between two calls can
// move rows; the agent reads the list again when in doubt.

export const MAX_MISSING_NAMES = 200

const KINDS = ['item', 'tagType', 'tag', 'vendor', 'recipe', 'shelf', 'nutrient', 'effect'] as const
type Kind = (typeof KINDS)[number]
type Field = 'names' | 'packageUnitNames' | 'measurementUnitNames'

export interface MissingName {
  kind: Kind
  targetId: string
  field: Field
  /** The empty language to fill. */
  lang: NameLanguage
  /** The names the field has now. */
  names: LocalizedNames
  /** True when a suggestion for this target, field and language waits for review. */
  pending: boolean
}

export interface ListMissingNamesAnswer {
  missing: MissingName[]
  /** Pass it back as `cursor` for the next page; null on the last page. */
  nextCursor: string | null
  /** All missing names that match the filters, on every page. */
  total: number
}

export interface ListMissingNamesInput {
  kind?: Kind
  lang?: NameLanguage
  cursor?: string
  limit?: number
}

interface Row {
  id?: string
  ref?: string
  origin?: string
  names: NamePair[]
  packageUnitNames?: NamePair[]
  measurementUnitNames?: NamePair[]
}

export interface CatalogNamesData {
  items: Row[]
  tagTypes: Row[]
  tags: Row[]
  vendors: Row[]
  recipes: Row[]
  shelves: Row[]
  nutrients: Row[]
  effects: Row[]
  nameSuggestions: { kind: string; targetId: string; field: string; lang: string }[]
}

const LIST_OF: Record<Kind, keyof Omit<CatalogNamesData, 'nameSuggestions'>> = {
  item: 'items',
  tagType: 'tagTypes',
  tag: 'tags',
  vendor: 'vendors',
  recipe: 'recipes',
  shelf: 'shelves',
  nutrient: 'nutrients',
  effect: 'effects',
}

/** The id of a row; an own nutrient or effect gives its `h:<id>` ref's id, a built-in one none. */
function idOf(kind: Kind, row: Row): string | null {
  if (kind !== 'nutrient' && kind !== 'effect') return row.id ?? null
  if (row.origin !== 'own' || !row.ref) return null
  const parsed = parseRef(row.ref)
  return parsed?.origin === 'own' ? parsed.id : null
}

/** Every missing name, in the fixed order. Pure. */
export function missingNames(data: CatalogNamesData, input: Pick<ListMissingNamesInput, 'kind' | 'lang'> = {}): MissingName[] {
  const pending = new Set(data.nameSuggestions.map((s) => `${s.kind}:${s.targetId}:${s.field}:${s.lang}`))
  const out: MissingName[] = []
  for (const kind of KINDS) {
    if (input.kind && input.kind !== kind) continue
    for (const row of data[LIST_OF[kind]]) {
      const id = idOf(kind, row)
      if (id === null) continue
      const fields: Field[] = kind === 'item' ? ['names', 'packageUnitNames', 'measurementUnitNames'] : ['names']
      for (const field of fields) {
        const names = namesMap(row[field])
        if (Object.keys(names).length === 0) continue
        for (const lang of NAME_LANGUAGES) {
          if (names[lang] || (input.lang && input.lang !== lang)) continue
          out.push({ kind, targetId: id, field, lang, names, pending: pending.has(`${kind}:${id}:${field}:${lang}`) })
        }
      }
    }
  }
  return out
}

/** One page of the list. Throws a `ToolError` for a cursor it did not give. Pure. */
export function pageOf(all: readonly MissingName[], input: ListMissingNamesInput): ListMissingNamesAnswer {
  const start = input.cursor === undefined ? 0 : Number(input.cursor)
  if (!Number.isInteger(start) || start < 0 || start > all.length) throw new ToolError('This cursor is not valid.')
  const limit = Math.min(input.limit ?? MAX_MISSING_NAMES, MAX_MISSING_NAMES)
  const end = start + limit
  return { missing: all.slice(start, end), nextCursor: end < all.length ? String(end) : null, total: all.length }
}

export async function listMissingNames(query: QueryRunner, input: ListMissingNamesInput): Promise<ListMissingNamesAnswer> {
  const data = await query<CatalogNamesData>(CATALOG_NAMES)
  return pageOf(missingNames(data, input), input)
}
