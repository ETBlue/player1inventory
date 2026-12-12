// Nutrients and effects in a backup file (catalog templates plan PR N2, task
// N2.4; design docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// 10.14). Five keys, one per household model:
//
// | File key | One row | Built-in rows |
// |---|---|---|
// | `referenceOverrides` | `{ id, kind, key, names?, description?, links?, direction?, hidden, baseRev }`: only the REPLACED fields | never: a version names its built-in row by `key` |
// | `nutrients` | `{ id, names, description, parentRef, links }` (own rows) | never |
// | `effects` | `{ id, names, description, links }` (own rows) | never |
// | `nutrientEffects` | `{ id, nutrientRef, effectRef, direction, description, links }` (own links) | never |
// | `itemNutrients` | `{ itemId, nutrientRef, level, amount, unit, basis, links }`; no id: one row per item and nutrient | – |
//
// `names` is a map (`{ en?, tw? }`), like every catalog row of the file. A
// ref is `b:<key>` or `h:<id>`. The file `version` stays 1, and every key is
// optional: an old file without them keeps the stored rows.
//
// The rules of an import, the same in both modes (the server's
// `bulkCreateNutrientData` / `bulkUpsertNutrientData`, plan PR N1c-2):
//
// | Row | What happens |
// |---|---|
// | an own row with no name, or a text over 1000 characters | the whole file is refused, before anything is written (`checkBackupNutrientData`) |
// | a broken link | dropped; the row is written |
// | a built-in key this app does not know (a file from a newer app) | skipped and counted (`countUnknownReferenceKeys`, shown on the import card) |
// | an end, a parent or an item that does not resolve | skipped (a parent: the row is top-level) |
// | a taken id, key or pair | `skip`: skipped; `replace`: replaced |
//
// **Only what the household's items use** (owner rule, review of PR #627,
// 2026-12-12: "For a nutrient not linked to any item in user's household, it
// should be excluded from user's backup, because the backup and restore
// feature is for user's inventory data, not for system built-in data."). Both
// exports run `onlyUsedByItems`:
//
// | Row | Written when |
// |---|---|
// | `itemNutrients` | always: they are item data (a `declined` row too) |
// | a nutrient, own row or household version | an item links to it, or to a nutrient under it (its parent chain is kept: an item counts the links of every nutrient above its own, design 10.11.1, and a child names its parent) |
// | an own `nutrientEffects` row, a household version of a built-in link | its nutrient is kept |
// | an effect, own row or household version | a kept nutrient reaches it through a kept own link or a built-in link |
//
// So an own nutrient or a household version that no item uses yet is NOT in
// the file, and a restore does not bring it back.
//
// A cloud backup is rebuilt from the merged reads (`Nutrients`, `Effects`,
// `AllItemNutrients`): the server sends no version id and no `baseRev`. So a
// household version gets a NEW id on every export (an id is global on the
// server, so a fixed one would refuse another household's import), and a
// `baseRev` of the built-in rev, or one less when the built-in value changed
// since (`builtInChangedSince`), so the mark comes back after a restore.

import { db } from '@/db'
import {
  AMOUNT_BASES,
  AMOUNT_UNITS,
  type ItemNutrientRow,
  NUTRIENT_LEVELS,
  type OwnNutrientEffectRow,
  type OwnNutrientRow,
  type ReferenceOverrideRow,
} from '@/db/referenceRows'
import type {
  AllItemNutrientsQuery,
  EffectsQuery,
  NutrientDataInput,
  NutrientsQuery,
} from '@/generated/graphql'
import {
  BUILT_IN_REFERENCE,
  checkLinks,
  cleanText,
  type EffectDirection,
  fromNamePairs,
  type Link,
  type LinkEntity,
  normaliseNames,
  parseRef,
  REFERENCE_KINDS,
  type ReferenceKind,
  type ReferenceNames,
  refOf,
  storedLinksOf,
  toNamePairs,
} from '@/types'
import { descriptionOfWire } from './referenceView'
import {
  builtInRowOf,
  referenceOverrideForLocalWrite,
  requiredReferenceNames,
} from './referenceWrites'

export interface BackupReferenceOverride {
  id: string
  kind: ReferenceKind
  key: string
  names?: ReferenceNames
  description?: string
  links?: Link[]
  direction?: EffectDirection
  hidden: boolean
  baseRev: number
}
export interface BackupNutrient {
  id: string
  names: ReferenceNames
  description: string | null
  parentRef: string | null
  links: Link[]
}
export interface BackupEffect {
  id: string
  names: ReferenceNames
  description: string | null
  links: Link[]
}
export interface BackupNutrientEffect {
  id: string
  nutrientRef: string
  effectRef: string
  direction: EffectDirection
  description: string | null
  links: Link[]
}
export interface BackupItemNutrient {
  itemId: string
  nutrientRef: string
  level: 'contains' | 'high' | 'declined'
  amount: number | null
  unit: string | null
  basis: string | null
  links: Link[]
}

/** The five keys of the file. */
export interface NutrientBackup {
  referenceOverrides: BackupReferenceOverride[]
  nutrients: BackupNutrient[]
  effects: BackupEffect[]
  nutrientEffects: BackupNutrientEffect[]
  itemNutrients: BackupItemNutrient[]
}

/** The five keys as an import reads them: any of them may be missing. */
export type NutrientPayload = { [K in keyof NutrientBackup]?: unknown[] }

const KNOWN_KEYS: Record<ReferenceKind, ReadonlySet<string>> = {
  nutrient: new Set(BUILT_IN_REFERENCE.nutrients.map((row) => row.key)),
  effect: new Set(BUILT_IN_REFERENCE.effects.map((row) => row.key)),
  nutrientEffect: new Set(
    BUILT_IN_REFERENCE.nutrientEffects.map((row) => row.key),
  ),
}

// ── The export ──

/** The five keys of a LOCAL backup, from Dexie. */
export async function localNutrientBackup(): Promise<NutrientBackup> {
  const [overrides, nutrients, effects, links, itemNutrients] =
    await Promise.all([
      db.referenceOverrides.toArray(),
      db.nutrients.toArray(),
      db.effects.toArray(),
      db.nutrientEffects.toArray(),
      db.itemNutrients.toArray(),
    ])
  return onlyUsedByItems({
    referenceOverrides: overrides.map(
      (o): BackupReferenceOverride => ({
        id: o.id,
        kind: o.kind,
        key: o.key,
        ...(o.data.names ? { names: o.data.names } : {}),
        ...(o.data.description !== undefined
          ? { description: o.data.description }
          : {}),
        ...(o.data.links ? { links: o.data.links } : {}),
        ...(o.data.direction ? { direction: o.data.direction } : {}),
        hidden: o.hidden === true,
        baseRev: o.baseRev,
      }),
    ),
    nutrients: nutrients.map((n) => ({
      id: n.id,
      names: n.names,
      description: n.description ?? null,
      parentRef: n.parentKey
        ? refOf({ origin: 'builtIn', key: n.parentKey })
        : n.parentId
          ? refOf({ origin: 'own', id: n.parentId })
          : null,
      links: n.links,
    })),
    effects: effects.map((e) => ({
      id: e.id,
      names: e.names,
      description: e.description ?? null,
      links: e.links,
    })),
    nutrientEffects: links.map((l) => ({
      id: l.id,
      nutrientRef: l.nutrientRef,
      effectRef: l.effectRef,
      direction: l.direction,
      description: l.description ?? null,
      links: l.links,
    })),
    itemNutrients: itemNutrients.map((r) => ({
      itemId: r.itemId,
      nutrientRef: r.nutrientRef,
      level: r.level,
      amount: r.amount ?? null,
      unit: r.unit ?? null,
      basis: r.basis ?? null,
      links: r.links,
    })),
  })
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b)
const ownIdOf = (ref: string) => (ref.startsWith('h:') ? ref.slice(2) : null)
const keyOf = (ref: string) => (ref.startsWith('b:') ? ref.slice(2) : null)
const plainText = (value: ReturnType<typeof descriptionOfWire>) =>
  typeof value === 'string' ? value : null

type WireVersioned = {
  ref: string
  names: NutrientsQuery['nutrients'][number]['names']
  description: NutrientsQuery['nutrients'][number]['description']
  links: NutrientsQuery['nutrients'][number]['links']
  builtIn?: {
    rev: number
    names: NutrientsQuery['nutrients'][number]['names']
    links: NutrientsQuery['nutrients'][number]['links']
  } | null
  builtInChangedSince: boolean
}

function baseRevOf(builtIn: { rev: number }, changed: boolean): number {
  return changed ? Math.max(0, builtIn.rev - 1) : builtIn.rev
}

function namedVersion(
  kind: 'nutrient' | 'effect',
  row: WireVersioned,
): BackupReferenceOverride | null {
  const key = keyOf(row.ref)
  if (!key || !row.builtIn) return null
  const names = fromNamePairs(row.names)
  const links = storedLinksOf(row.links)
  const description = plainText(descriptionOfWire(row.description))
  return {
    id: crypto.randomUUID(),
    kind,
    key,
    ...(sameJson(names, fromNamePairs(row.builtIn.names)) ? {} : { names }),
    ...(description !== null ? { description } : {}),
    ...(sameJson(links, storedLinksOf(row.builtIn.links)) ? {} : { links }),
    hidden: false,
    baseRev: baseRevOf(row.builtIn, row.builtInChangedSince),
  }
}

/**
 * The five keys of a CLOUD backup, rebuilt from the merged reads. Built-in
 * rows are left out; a household version keeps only what differs from its
 * built-in value.
 */
export function cloudNutrientBackup(
  nutrients: NutrientsQuery['nutrients'],
  effects: EffectsQuery['effects'],
  items: AllItemNutrientsQuery['items'],
): NutrientBackup {
  const backup: NutrientBackup = {
    referenceOverrides: [],
    nutrients: [],
    effects: [],
    nutrientEffects: [],
    itemNutrients: [],
  }
  for (const n of nutrients) {
    if (n.origin === 'household') {
      const version = namedVersion('nutrient', n)
      if (version) backup.referenceOverrides.push(version)
    }
    const id = ownIdOf(n.ref)
    if (n.origin === 'own' && id) {
      backup.nutrients.push({
        id,
        names: fromNamePairs(n.names),
        description: plainText(descriptionOfWire(n.description)),
        parentRef: n.parentRef ?? null,
        links: storedLinksOf(n.links),
      })
    }
  }
  for (const e of effects) {
    if (e.origin === 'household') {
      const version = namedVersion('effect', e)
      if (version) backup.referenceOverrides.push(version)
    }
    const id = ownIdOf(e.ref)
    if (e.origin === 'own' && id) {
      backup.effects.push({
        id,
        names: fromNamePairs(e.names),
        description: plainText(descriptionOfWire(e.description)),
        links: storedLinksOf(e.links),
      })
    }
  }
  // Every link is listed under its nutrient; a ref is kept once.
  const seen = new Set<string>()
  for (const n of nutrients) {
    for (const l of n.effects) {
      if (seen.has(l.ref)) continue
      seen.add(l.ref)
      const description = plainText(descriptionOfWire(l.description))
      const links = storedLinksOf(l.links)
      const key = keyOf(l.ref)
      if (l.origin === 'household' && key && l.builtIn) {
        backup.referenceOverrides.push({
          id: crypto.randomUUID(),
          kind: 'nutrientEffect',
          key,
          ...(description !== null ? { description } : {}),
          ...(sameJson(links, storedLinksOf(l.builtIn.links)) ? {} : { links }),
          ...(l.direction !== l.builtIn.direction
            ? { direction: l.direction }
            : {}),
          hidden: l.hidden,
          baseRev: baseRevOf(l.builtIn, l.builtInChangedSince),
        })
      }
      const id = ownIdOf(l.ref)
      if (l.origin === 'own' && id) {
        backup.nutrientEffects.push({
          id,
          nutrientRef: l.nutrientRef,
          effectRef: l.effectRef,
          direction: l.direction,
          description,
          links,
        })
      }
    }
  }
  for (const item of items) {
    for (const r of item.nutrients) {
      backup.itemNutrients.push({
        itemId: item.id,
        nutrientRef: r.nutrientRef,
        level: r.level,
        amount: r.amount ?? null,
        unit: r.unit ?? null,
        basis: r.basis ?? null,
        links: storedLinksOf(r.links),
      })
    }
  }
  return onlyUsedByItems(backup)
}

/**
 * The backup rows the household's items use (the owner rule in the header).
 * Pure; the same in both modes.
 */
export function onlyUsedByItems(backup: NutrientBackup): NutrientBackup {
  // 1. The nutrients the items link to, and every nutrient above them
  const ownParent = new Map(
    backup.nutrients.map((n) => [
      refOf({ origin: 'own', id: n.id }),
      n.parentRef,
    ]),
  )
  const builtInParent = new Map(
    BUILT_IN_REFERENCE.nutrients.map((n) => [
      refOf({ origin: 'builtIn', key: n.key }),
      n.parentKey ? refOf({ origin: 'builtIn', key: n.parentKey }) : null,
    ]),
  )
  const nutrients = new Set<string>()
  for (const row of backup.itemNutrients) {
    let ref: string | null | undefined = row.nutrientRef
    while (ref && !nutrients.has(ref)) {
      nutrients.add(ref)
      ref = ownParent.has(ref) ? ownParent.get(ref) : builtInParent.get(ref)
    }
  }

  // 2. The links of those nutrients, and the effects they reach
  const nutrientEffects = backup.nutrientEffects.filter((l) =>
    nutrients.has(l.nutrientRef),
  )
  const effects = new Set<string>(nutrientEffects.map((l) => l.effectRef))
  const builtInLinkNutrient = new Map<string, string>()
  for (const l of BUILT_IN_REFERENCE.nutrientEffects) {
    const nutrient = refOf({ origin: 'builtIn', key: l.nutrientKey })
    builtInLinkNutrient.set(l.key, nutrient)
    if (nutrients.has(nutrient)) {
      effects.add(refOf({ origin: 'builtIn', key: l.effectKey }))
    }
  }

  return {
    referenceOverrides: backup.referenceOverrides.filter((o) => {
      if (o.kind === 'effect') {
        return effects.has(refOf({ origin: 'builtIn', key: o.key }))
      }
      if (o.kind === 'nutrientEffect') {
        const nutrient = builtInLinkNutrient.get(o.key)
        return nutrient !== undefined && nutrients.has(nutrient)
      }
      return nutrients.has(refOf({ origin: 'builtIn', key: o.key }))
    }),
    nutrients: backup.nutrients.filter((n) =>
      nutrients.has(refOf({ origin: 'own', id: n.id })),
    ),
    effects: backup.effects.filter((e) =>
      effects.has(refOf({ origin: 'own', id: e.id })),
    ),
    nutrientEffects,
    itemNutrients: backup.itemNutrients,
  }
}

// ── Reading a file row ──

type Row = Record<string, unknown>
const rowsOf = (payload: NutrientPayload, key: keyof NutrientBackup): Row[] =>
  ((payload[key] ?? []) as unknown[]).filter(
    (r): r is Row => r !== null && typeof r === 'object',
  )

const str = (value: unknown): string | null =>
  typeof value === 'string' ? value : null

/** A names map from a file row: a map, or a GraphQL pair list. */
function namesOfRow(value: unknown): ReferenceNames {
  if (Array.isArray(value))
    return fromNamePairs(value as { lang: string; value: string }[])
  if (value && typeof value === 'object')
    return normaliseNames(value as Record<string, unknown>)
  return {}
}

/** The links of a file row, checked; a broken link is dropped. */
function linksOfRow(value: unknown, entity: LinkEntity): Link[] | undefined {
  if (!Array.isArray(value)) return undefined
  return checkLinks(
    value.filter((l) => l !== null && typeof l === 'object'),
    { entity, keepUnknownKinds: true },
  ).links
}

const isDirection = (v: unknown): v is EffectDirection =>
  v === 'lowers' || v === 'raises'
const isKind = (v: unknown): v is ReferenceKind =>
  (REFERENCE_KINDS as readonly unknown[]).includes(v)

/** A built-in end this app does not know. */
function unknownBuiltIn(ref: unknown, kind: 'nutrient' | 'effect'): boolean {
  if (typeof ref !== 'string') return false
  const parsed = parseRef(ref)
  return parsed?.origin === 'builtIn' && !KNOWN_KEYS[kind].has(parsed.key)
}

/**
 * Refuse a file whose own rows have no name, or a text over 1000 characters
 * (the server refuses the whole call for either). Throws
 * `ReferenceWriteError` (`NAME_REQUIRED`) or `TextTooLongError` before
 * anything is written, like `checkBackupDescriptions`.
 */
export function checkBackupNutrientData(payload: NutrientPayload): void {
  for (const key of ['nutrients', 'effects'] as const) {
    for (const row of rowsOf(payload, key)) {
      requiredReferenceNames(namesOfRow(row.names))
      cleanText(str(row.description))
    }
  }
  for (const key of ['referenceOverrides', 'nutrientEffects'] as const) {
    for (const row of rowsOf(payload, key)) cleanText(str(row.description))
  }
}

/** How many rows of the file name a built-in key this app does not know. */
export function countUnknownReferenceKeys(payload: NutrientPayload): number {
  let count = 0
  for (const row of rowsOf(payload, 'referenceOverrides')) {
    if (
      isKind(row.kind) &&
      typeof row.key === 'string' &&
      !KNOWN_KEYS[row.kind].has(row.key)
    ) {
      count += 1
    }
  }
  for (const row of rowsOf(payload, 'nutrientEffects')) {
    if (
      unknownBuiltIn(row.nutrientRef, 'nutrient') ||
      unknownBuiltIn(row.effectRef, 'effect')
    )
      count += 1
  }
  for (const row of rowsOf(payload, 'itemNutrients')) {
    if (unknownBuiltIn(row.nutrientRef, 'nutrient')) count += 1
  }
  return count
}

// ── The cloud import input ──

const linkInputs = (links: Link[]) =>
  links.map((l) => ({
    url: l.url,
    kind: l.kind ?? null,
    title: l.title ?? null,
  }))

/** The `NutrientDataInput` of the file's four row lists (item nutrients apart). */
export function nutrientRowsInput(payload: NutrientPayload): NutrientDataInput {
  const input: NutrientDataInput = {}
  const overrides = rowsOf(payload, 'referenceOverrides').flatMap((row) => {
    if (
      typeof row.id !== 'string' ||
      !isKind(row.kind) ||
      typeof row.key !== 'string'
    )
      return []
    const links = linksOfRow(row.links, row.kind)
    return [
      {
        id: row.id,
        kind: row.kind,
        key: row.key,
        ...(row.names !== undefined && row.kind !== 'nutrientEffect'
          ? { names: toNamePairs(namesOfRow(row.names)) }
          : {}),
        ...(str(row.description) !== null
          ? { description: str(row.description) }
          : {}),
        ...(links !== undefined ? { links: linkInputs(links) } : {}),
        ...(row.kind === 'nutrientEffect' && isDirection(row.direction)
          ? { direction: row.direction }
          : {}),
        ...(row.kind === 'nutrientEffect'
          ? { hidden: row.hidden === true }
          : {}),
        ...(typeof row.baseRev === 'number' ? { baseRev: row.baseRev } : {}),
      },
    ]
  })
  const effects = rowsOf(payload, 'effects').flatMap((row) =>
    typeof row.id === 'string'
      ? [
          {
            id: row.id,
            names: toNamePairs(namesOfRow(row.names)),
            description: str(row.description),
            links: linkInputs(linksOfRow(row.links, 'effect') ?? []),
          },
        ]
      : [],
  )
  const nutrients = rowsOf(payload, 'nutrients').flatMap((row) =>
    typeof row.id === 'string'
      ? [
          {
            id: row.id,
            names: toNamePairs(namesOfRow(row.names)),
            description: str(row.description),
            parentRef: str(row.parentRef),
            links: linkInputs(linksOfRow(row.links, 'nutrient') ?? []),
          },
        ]
      : [],
  )
  const links = rowsOf(payload, 'nutrientEffects').flatMap((row) =>
    typeof row.id === 'string' &&
    typeof row.nutrientRef === 'string' &&
    typeof row.effectRef === 'string' &&
    isDirection(row.direction)
      ? [
          {
            id: row.id,
            nutrientRef: row.nutrientRef,
            effectRef: row.effectRef,
            direction: row.direction,
            description: str(row.description),
            links: linkInputs(linksOfRow(row.links, 'nutrientEffect') ?? []),
          },
        ]
      : [],
  )
  if (overrides.length > 0) input.referenceOverrides = overrides
  if (effects.length > 0) input.effects = effects
  if (nutrients.length > 0) input.nutrients = nutrients
  if (links.length > 0) input.nutrientEffects = links
  return input
}

/** The `itemNutrients` list of a `NutrientDataInput`. */
export function itemNutrientsInput(
  payload: NutrientPayload,
): NonNullable<NutrientDataInput['itemNutrients']> {
  return rowsOf(payload, 'itemNutrients').flatMap((row) =>
    typeof row.itemId === 'string' && typeof row.nutrientRef === 'string'
      ? [
          {
            itemId: row.itemId,
            nutrientRef: row.nutrientRef,
            ...((NUTRIENT_LEVELS as readonly unknown[]).includes(row.level)
              ? { level: row.level as BackupItemNutrient['level'] }
              : {}),
            amount: typeof row.amount === 'number' ? row.amount : null,
            unit: str(row.unit),
            basis: str(row.basis),
            links: linkInputs(linksOfRow(row.links, 'itemNutrient') ?? []),
          },
        ]
      : [],
  )
}

/** Does the file carry any nutrient row? */
export function hasNutrientData(payload: NutrientPayload): boolean {
  return (
    [
      'referenceOverrides',
      'nutrients',
      'effects',
      'nutrientEffects',
      'itemNutrients',
    ] as const
  ).some((key) => rowsOf(payload, key).length > 0)
}

// ── The local import ──

/**
 * Write the file's five lists into Dexie, in ONE `rw` transaction, by the
 * rules in the header (the local twin of the server's nutrient imports).
 * `skip` keeps a stored row; `replace` and `clear` replace it (`clear` has
 * emptied the tables before). Run `checkBackupNutrientData` first.
 */
export async function importLocalNutrientData(
  payload: NutrientPayload,
  strategy: 'skip' | 'replace' | 'clear',
): Promise<void> {
  if (!hasNutrientData(payload)) return
  const replace = strategy !== 'skip'
  await db.transaction(
    'rw',
    [
      db.referenceOverrides,
      db.nutrients,
      db.effects,
      db.nutrientEffects,
      db.itemNutrients,
      db.items,
    ],
    async () => {
      const now = new Date()

      // ── Household versions: one per kind and key ──
      for (const row of rowsOf(payload, 'referenceOverrides')) {
        if (
          typeof row.id !== 'string' ||
          !isKind(row.kind) ||
          typeof row.key !== 'string'
        )
          continue
        const builtIn = builtInRowOf(row.kind, row.key)
        if (!builtIn) continue
        const write = referenceOverrideForLocalWrite(
          row.kind,
          builtIn,
          {
            names:
              row.kind !== 'nutrientEffect' && row.names !== undefined
                ? namesOfRow(row.names)
                : null,
            description: str(row.description),
            links: Array.isArray(row.links) ? (row.links as Link[]) : null,
            direction:
              row.kind === 'nutrientEffect' && isDirection(row.direction)
                ? row.direction
                : null,
            hidden: row.kind === 'nutrientEffect' ? row.hidden === true : null,
          },
          { forImport: true },
        )
        const baseRev =
          typeof row.baseRev === 'number' &&
          Number.isInteger(row.baseRev) &&
          row.baseRev >= 0 &&
          row.baseRev <= builtIn.rev
            ? row.baseRev
            : builtIn.rev
        const stored = await db.referenceOverrides.get({
          kind: row.kind,
          key: row.key,
        })
        if (stored && !replace) continue
        if (!stored && (await db.referenceOverrides.get(row.id))) continue
        const next: ReferenceOverrideRow = {
          id: stored?.id ?? row.id,
          kind: row.kind,
          key: row.key,
          data: write.data,
          hidden: write.hidden,
          baseRev,
          updatedAt: now,
        }
        await db.referenceOverrides.put(next)
      }

      // ── Own effects and own nutrients, by id ──
      for (const row of rowsOf(payload, 'effects')) {
        if (typeof row.id !== 'string') continue
        const stored = await db.effects.get(row.id)
        if (stored && !replace) continue
        const description = cleanText(str(row.description))
        await db.effects.put({
          id: row.id,
          names: requiredReferenceNames(namesOfRow(row.names)),
          ...(description !== null ? { description } : {}),
          links: linksOfRow(row.links, 'effect') ?? [],
          createdAt: stored?.createdAt ?? now,
          updatedAt: now,
        })
      }
      const written: { id: string; parentRef: string | null }[] = []
      for (const row of rowsOf(payload, 'nutrients')) {
        if (typeof row.id !== 'string') continue
        const stored = await db.nutrients.get(row.id)
        if (stored && !replace) continue
        const description = cleanText(str(row.description))
        const next: OwnNutrientRow = {
          id: row.id,
          names: requiredReferenceNames(namesOfRow(row.names)),
          ...(description !== null ? { description } : {}),
          limits: stored?.limits ?? {},
          links: linksOfRow(row.links, 'nutrient') ?? [],
          createdAt: stored?.createdAt ?? now,
          updatedAt: now,
        }
        await db.nutrients.put(next)
        written.push({ id: row.id, parentRef: str(row.parentRef) })
      }
      // The parents, after every row exists: a parent may be later in the
      // file. One that does not resolve, or would make a loop in the file,
      // leaves the row top-level.
      const parentInFile = new Map(
        written.flatMap((w) => {
          const parent = w.parentRef ? parseRef(w.parentRef) : null
          return parent?.origin === 'own' ? [[w.id, parent.id] as const] : []
        }),
      )
      const loops = (id: string) => {
        let current = parentInFile.get(id)
        for (
          let depth = 0;
          current !== undefined && depth <= written.length;
          depth++
        ) {
          if (current === id) return true
          current = parentInFile.get(current)
        }
        return false
      }
      for (const w of written) {
        const parent = w.parentRef ? parseRef(w.parentRef) : null
        let fields: Pick<OwnNutrientRow, 'parentKey' | 'parentId'> = {}
        if (
          parent?.origin === 'builtIn' &&
          KNOWN_KEYS.nutrient.has(parent.key)
        ) {
          fields = { parentKey: parent.key }
        } else if (
          parent?.origin === 'own' &&
          !loops(w.id) &&
          (await db.nutrients.get(parent.id))
        ) {
          fields = { parentId: parent.id }
        }
        await db.nutrients.update(w.id, {
          parentKey: undefined,
          parentId: undefined,
          ...fields,
        })
      }

      // A ref resolves when it is a known built-in key or a stored own row.
      const resolves = async (
        ref: ReturnType<typeof parseRef>,
        kind: 'nutrient' | 'effect',
      ) => {
        if (!ref) return false
        if (ref.origin === 'builtIn') return KNOWN_KEYS[kind].has(ref.key)
        return kind === 'nutrient'
          ? !!(await db.nutrients.get(ref.id))
          : !!(await db.effects.get(ref.id))
      }

      // ── Own links: one per nutrient end and effect end ──
      for (const row of rowsOf(payload, 'nutrientEffects')) {
        if (typeof row.id !== 'string' || !isDirection(row.direction)) continue
        const nutrient =
          typeof row.nutrientRef === 'string' ? parseRef(row.nutrientRef) : null
        const effect =
          typeof row.effectRef === 'string' ? parseRef(row.effectRef) : null
        if (
          !(await resolves(nutrient, 'nutrient')) ||
          !(await resolves(effect, 'effect'))
        )
          continue
        if (
          nutrient?.origin === 'builtIn' &&
          effect?.origin === 'builtIn' &&
          BUILT_IN_REFERENCE.nutrientEffects.some(
            (l) => l.nutrientKey === nutrient.key && l.effectKey === effect.key,
          )
        ) {
          continue
        }
        const nutrientRef = refOf(nutrient as NonNullable<typeof nutrient>)
        const effectRef = refOf(effect as NonNullable<typeof effect>)
        const byEnds = await db.nutrientEffects.get({ nutrientRef, effectRef })
        const byId = await db.nutrientEffects.get(row.id)
        if ((byEnds || byId) && !replace) continue
        // The row the ends hold wins; a row only the id holds moves to the new ends.
        if (byEnds && byId && byEnds.id !== byId.id)
          await db.nutrientEffects.delete(byId.id)
        const description = cleanText(str(row.description))
        const next: OwnNutrientEffectRow = {
          id: byEnds?.id ?? row.id,
          nutrientRef,
          effectRef,
          direction: row.direction,
          ...(description !== null ? { description } : {}),
          links: linksOfRow(row.links, 'nutrientEffect') ?? [],
          updatedAt: now,
        }
        await db.nutrientEffects.put(next)
      }

      // ── Item nutrients: one per item and nutrient ──
      for (const row of rowsOf(payload, 'itemNutrients')) {
        if (
          typeof row.itemId !== 'string' ||
          typeof row.nutrientRef !== 'string'
        )
          continue
        const ref = parseRef(row.nutrientRef)
        if (!(await resolves(ref, 'nutrient'))) continue
        if (!(await db.items.get(row.itemId))) continue
        const nutrientRef = refOf(ref as NonNullable<typeof ref>)
        const stored = await db.itemNutrients.get({
          itemId: row.itemId,
          nutrientRef,
        })
        if (stored && !replace) continue
        const amount =
          typeof row.amount === 'number' &&
          Number.isFinite(row.amount) &&
          row.amount >= 0
            ? row.amount
            : undefined
        const unit = (AMOUNT_UNITS as readonly unknown[]).includes(row.unit)
          ? (row.unit as ItemNutrientRow['unit'])
          : undefined
        const basis = (AMOUNT_BASES as readonly unknown[]).includes(row.basis)
          ? (row.basis as ItemNutrientRow['basis'])
          : undefined
        const next: ItemNutrientRow = {
          id: stored?.id ?? crypto.randomUUID(),
          itemId: row.itemId,
          nutrientRef,
          level: (NUTRIENT_LEVELS as readonly unknown[]).includes(row.level)
            ? (row.level as ItemNutrientRow['level'])
            : 'contains',
          ...(amount !== undefined ? { amount } : {}),
          ...(unit !== undefined ? { unit } : {}),
          ...(basis !== undefined ? { basis } : {}),
          links: linksOfRow(row.links, 'itemNutrient') ?? [],
        }
        await db.itemNutrients.put(next)
      }
    },
  )
}

/** Empty the five tables (a `clear` restore). */
export async function clearLocalNutrientData(): Promise<void> {
  await Promise.all([
    db.referenceOverrides.clear(),
    db.nutrients.clear(),
    db.effects.clear(),
    db.nutrientEffects.clear(),
    db.itemNutrients.clear(),
  ])
}
