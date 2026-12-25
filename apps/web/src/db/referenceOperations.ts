// Nutrients and effects in local mode: the reads and the writes (catalog
// templates plan PR N2, tasks N2.1 and N2.2; design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// 10.2, 10.7, 10.8 and 10.13). The local twins of the server's
// `householdReference` (lib/reference.ts), `reference.resolver.ts` and
// `convertTagsToNutrients` (referenceMerge.resolver.ts).
//
// | Write | Tables, in ONE `rw` transaction | Server twin |
// |---|---|---|
// | `setReferenceOverride` | `referenceOverrides` | `setReferenceOverride` |
// | `keepReferenceOverride` | `referenceOverrides` | `keepReferenceOverride` |
// | `restoreReference` | `referenceOverrides` | `restoreReference` |
// | `createNutrient`, `updateNutrient` | `nutrients` | the same names |
// | `deleteNutrient` | `nutrients`, `nutrientEffects`, `itemNutrients` | `deleteNutrient` (the cascades are Prisma's ON DELETE CASCADE there) |
// | `createEffect`, `updateEffect` | `effects` | the same names |
// | `deleteEffect` | `effects`, `nutrientEffects` | `deleteEffect` |
// | `setNutrientEffect`, `removeNutrientEffect` | `nutrientEffects` (+ the two ends, read) | the same names |
// | `setItemNutrients` | `itemNutrients` (+ `items`, `nutrients`, read) | `setItemNutrients` |
// | `convertTagsToNutrients` | `tags`, `items`, `nutrients`, `referenceOverrides`, `itemNutrients` | `convertTagsToNutrients` |
//
// Every check that reads nothing runs BEFORE the transaction; every check
// that reads runs inside it, before the first write. A throw writes nothing.
// Local mode has one person, so there is no role check and no activity log.
//
// Not here (not in plan PR N2): `mergeNutrients` and `mergeTags`.

import { linksForLocalWrite } from '@/lib/linkWrites'
import {
  builtInRowOf,
  builtInRowOrThrow,
  type EffectWriteInput,
  type ItemNutrientWriteInput,
  MAX_CONVERSION_ROWS,
  MAX_ITEM_NUTRIENTS,
  type NutrientEffectWriteInput,
  type NutrientWriteInput,
  type ReferenceOverrideFields,
  ReferenceWriteError,
  referenceOverrideForLocalWrite,
  refOrThrow,
  requiredReferenceNames,
  type TagConversionResult,
  type TagConversionRowInput,
} from '@/lib/referenceWrites'
import {
  BUILT_IN_REFERENCE,
  cleanText,
  type EffectiveReference,
  effectiveReference,
  type OwnReferenceInput,
  parseRef,
  type ReferenceKind,
  type ReferenceOverrideInput,
  type ReferenceRef,
  refOf,
} from '@/types'
import { db } from './index'
import { deleteNameProposalRejectionsOf } from './nameProposalRejections'
import {
  AMOUNT_BASES,
  AMOUNT_UNITS,
  type ItemNutrientRow,
  type OwnNutrientEffectRow,
  type OwnNutrientRow,
  type ReferenceOverrideRow,
} from './referenceRows'

/** A walk up the own parents stops here: a longer chain is refused as a cycle. */
const MAX_PARENT_DEPTH = 50

/** One end of an own link as the merge reads it: a key OR an id. */
function endColumns(ref: string): { key: string | null; id: string | null } {
  const parsed = parseRef(ref)
  if (!parsed) return { key: null, id: null }
  return parsed.origin === 'builtIn'
    ? { key: parsed.key, id: null }
    : { key: null, id: parsed.id }
}

/** The four household tables, merged with the built-in data by `effectiveReference`. */
export async function getLocalReference(): Promise<EffectiveReference> {
  const [overrides, nutrients, effects, links] = await Promise.all([
    db.referenceOverrides.toArray(),
    db.nutrients.toArray(),
    db.effects.toArray(),
    db.nutrientEffects.toArray(),
  ])
  const overrideInput = overrides.map(
    (o) =>
      ({
        kind: o.kind,
        key: o.key,
        data: o.data ?? {},
        hidden: o.hidden === true,
        baseRev: o.baseRev,
      }) as ReferenceOverrideInput,
  )
  const own: OwnReferenceInput = {
    nutrients: nutrients.map((n) => ({
      id: n.id,
      names: n.names ?? {},
      description: n.description ?? null,
      parentKey: n.parentKey ?? null,
      parentId: n.parentId ?? null,
      limits: n.limits ?? {},
      links: n.links ?? [],
    })),
    effects: effects.map((e) => ({
      id: e.id,
      names: e.names ?? {},
      description: e.description ?? null,
      goodDirection: e.goodDirection ?? null,
      links: e.links ?? [],
    })),
    nutrientEffects: links.map((l) => {
      const n = endColumns(l.nutrientRef)
      const e = endColumns(l.effectRef)
      return {
        id: l.id,
        nutrientKey: n.key,
        nutrientId: n.id,
        effectKey: e.key,
        effectId: e.id,
        direction: l.direction,
        links: l.links ?? [],
        description: l.description ?? null,
      }
    }),
  }
  return effectiveReference(BUILT_IN_REFERENCE, overrideInput, own)
}

/**
 * The nutrients of one item, `declined` rows included, by `nutrientRef`. The
 * index alone would order them by the random row id; the server keeps no
 * order either, so a screen must not rely on the list order.
 */
export async function getItemNutrients(
  itemId: string,
): Promise<ItemNutrientRow[]> {
  const rows = await db.itemNutrients.where('itemId').equals(itemId).toArray()
  return rows.sort((a, b) =>
    a.nutrientRef < b.nutrientRef ? -1 : a.nutrientRef > b.nutrientRef ? 1 : 0,
  )
}

/** Every item nutrient, for the effect filter. */
export async function getAllItemNutrients(): Promise<ItemNutrientRow[]> {
  return db.itemNutrients.toArray()
}

// ── Checks that read ──

/** A built-in key must be known; an own id must be a stored row. */
async function checkRefExists(
  kind: 'nutrient' | 'effect',
  ref: ReferenceRef,
): Promise<void> {
  if (ref.origin === 'builtIn') {
    builtInRowOrThrow(kind, ref.key)
    return
  }
  const row =
    kind === 'nutrient'
      ? await db.nutrients.get(ref.id)
      : await db.effects.get(ref.id)
  if (!row) {
    throw new ReferenceWriteError(
      'REFERENCE_REF_INVALID',
      `No own ${kind} has the id ${ref.id}.`,
    )
  }
}

/** Refuse a parent that is the row itself or one of its own descendants. */
async function refuseParentCycle(
  selfId: string,
  parentId: string,
): Promise<void> {
  let current: string | undefined = parentId
  for (let depth = 0; current !== undefined; depth++) {
    if (current === selfId || depth > MAX_PARENT_DEPTH) {
      throw new ReferenceWriteError(
        'PARENT_CYCLE',
        'A nutrient cannot be its own parent or the parent of its parent.',
        'parentRef',
      )
    }
    const row: OwnNutrientRow | undefined = await db.nutrients.get(current)
    current = row?.parentId
  }
}

/** The parent columns of a write; `undefined` parentRef keeps them. */
async function parentFields(
  parentRef: string | null | undefined,
  selfId?: string,
): Promise<Pick<OwnNutrientRow, 'parentKey' | 'parentId'> | undefined> {
  if (parentRef === undefined) return undefined
  if (parentRef === null) return { parentKey: undefined, parentId: undefined }
  const ref = refOrThrow(parentRef, 'parentRef')
  await checkRefExists('nutrient', ref)
  if (ref.origin === 'builtIn') {
    return { parentKey: ref.key, parentId: undefined }
  }
  if (selfId !== undefined) await refuseParentCycle(selfId, ref.id)
  return { parentKey: undefined, parentId: ref.id }
}

/** `description` of an update: absent keeps (no key), blank clears (`undefined`). */
function descriptionUpdate(description: string | null | undefined): {
  description?: string | undefined
} {
  if (description === undefined) return {}
  return { description: cleanText(description) ?? undefined }
}

// ── Household versions of built-in rows (the twin of task N1c.1) ──

/**
 * Make or edit a household version. The WHOLE version is written each call
 * (a field left out shows the built-in value). A new version gets
 * `baseRev` = the built-in rev; an edit keeps its `baseRev` (design 10.2.3).
 */
export async function setReferenceOverride(
  kind: ReferenceKind,
  key: string,
  fields: ReferenceOverrideFields,
): Promise<void> {
  const builtIn = builtInRowOrThrow(kind, key)
  const write = referenceOverrideForLocalWrite(kind, builtIn, fields)
  await db.transaction('rw', db.referenceOverrides, async () => {
    const stored = await db.referenceOverrides.get({ kind, key })
    const row: ReferenceOverrideRow = {
      id: stored?.id ?? crypto.randomUUID(),
      kind,
      key,
      data: write.data,
      hidden: write.hidden,
      baseRev: stored?.baseRev ?? builtIn.rev,
      updatedAt: new Date(),
    }
    await db.referenceOverrides.put(row)
  })
}

/** "Keep the household version": `baseRev` = the built-in rev now. False when there is none. */
export async function keepReferenceOverride(
  kind: ReferenceKind,
  key: string,
): Promise<boolean> {
  const builtIn = builtInRowOrThrow(kind, key)
  return db.transaction('rw', db.referenceOverrides, async () => {
    const stored = await db.referenceOverrides.get({ kind, key })
    if (!stored) return false
    await db.referenceOverrides.update(stored.id, {
      baseRev: builtIn.rev,
      updatedAt: new Date(),
    })
    return true
  })
}

/** "Use the built-in value": deletes the version. False when there is none. */
export async function restoreReference(
  kind: ReferenceKind,
  key: string,
): Promise<boolean> {
  builtInRowOrThrow(kind, key)
  return db.transaction('rw', db.referenceOverrides, async () => {
    const stored = await db.referenceOverrides.get({ kind, key })
    if (!stored) return false
    await db.referenceOverrides.delete(stored.id)
    return true
  })
}

// ── Own nutrients and effects (the twin of task N1c.2) ──

/** Create an own nutrient. Answers its ref, `h:<id>`. */
export async function createNutrient(
  input: NutrientWriteInput,
): Promise<string> {
  const names = requiredReferenceNames(input.names)
  const description = cleanText(input.description) ?? undefined
  const links = linksForLocalWrite(input.links ?? [], 'nutrient')
  const id = crypto.randomUUID()
  await db.transaction('rw', db.nutrients, async () => {
    const parent = (await parentFields(input.parentRef)) ?? {}
    const now = new Date()
    const row: OwnNutrientRow = {
      id,
      names,
      ...(description !== undefined ? { description } : {}),
      ...(parent.parentKey !== undefined
        ? { parentKey: parent.parentKey }
        : {}),
      ...(parent.parentId !== undefined ? { parentId: parent.parentId } : {}),
      limits: {},
      links,
      createdAt: now,
      updatedAt: now,
    }
    await db.nutrients.add(row)
  })
  return refOf({ origin: 'own', id })
}

/** Update an own nutrient. A field left out keeps the stored value. */
export async function updateNutrient(
  id: string,
  input: NutrientWriteInput,
): Promise<void> {
  const changes: Partial<OwnNutrientRow> = {
    ...(input.names != null
      ? { names: requiredReferenceNames(input.names) }
      : {}),
    ...descriptionUpdate(input.description),
    ...(input.links != null
      ? { links: linksForLocalWrite(input.links, 'nutrient') }
      : {}),
  }
  await db.transaction('rw', db.nutrients, async () => {
    if (!(await db.nutrients.get(id))) throw new Error('Nutrient not found')
    const parent = await parentFields(input.parentRef, id)
    // Dexie's `update` deletes a key set to `undefined`.
    await db.nutrients.update(id, {
      ...changes,
      ...(parent ?? {}),
      updatedAt: new Date(),
    })
  })
}

/** Every own nutrient under `id` (children, their children, ...). */
async function ownDescendants(id: string): Promise<string[]> {
  const out: string[] = []
  let level = [id]
  while (level.length > 0) {
    const children = await db.nutrients.where('parentId').anyOf(level).toArray()
    level = children
      .map((c) => c.id)
      .filter((c) => !out.includes(c) && c !== id)
    out.push(...level)
  }
  return out
}

/**
 * Delete an own nutrient, like `deleteTag`: with `deleteChildren` its own
 * children (and theirs) go too, else they become top-level. Its item links
 * and own effect links go with it (the server's ON DELETE CASCADE). False
 * when there is no such row.
 */
export async function deleteNutrient(
  id: string,
  deleteChildren = false,
): Promise<boolean> {
  return db.transaction(
    'rw',
    [db.nutrients, db.nutrientEffects, db.itemNutrients],
    async () => {
      if (!(await db.nutrients.get(id))) return false
      const ids = deleteChildren ? [id, ...(await ownDescendants(id))] : [id]
      if (!deleteChildren) {
        await db.nutrients
          .where('parentId')
          .equals(id)
          .modify((row: OwnNutrientRow) => {
            delete row.parentId
          })
      }
      const refs = ids.map((i) => refOf({ origin: 'own', id: i }))
      await db.itemNutrients.where('nutrientRef').anyOf(refs).delete()
      await db.nutrientEffects.where('nutrientRef').anyOf(refs).delete()
      await db.nutrients.bulkDelete(ids)
      return true
    },
  )
}

/** Create an own effect. Answers its ref, `h:<id>`. */
export async function createEffect(input: EffectWriteInput): Promise<string> {
  const names = requiredReferenceNames(input.names)
  const description = cleanText(input.description) ?? undefined
  const links = linksForLocalWrite(input.links ?? [], 'effect')
  const id = crypto.randomUUID()
  const now = new Date()
  await db.effects.add({
    id,
    names,
    ...(description !== undefined ? { description } : {}),
    goodDirection: input.goodDirection ?? null,
    links,
    createdAt: now,
    updatedAt: now,
  })
  return refOf({ origin: 'own', id })
}

/** Update an own effect. A field left out keeps the stored value. */
export async function updateEffect(
  id: string,
  input: EffectWriteInput,
): Promise<void> {
  const changes = {
    ...(input.names != null
      ? { names: requiredReferenceNames(input.names) }
      : {}),
    ...descriptionUpdate(input.description),
    ...(input.goodDirection !== undefined
      ? { goodDirection: input.goodDirection }
      : {}),
    ...(input.links != null
      ? { links: linksForLocalWrite(input.links, 'effect') }
      : {}),
  }
  await db.transaction('rw', db.effects, async () => {
    if (!(await db.effects.get(id))) throw new Error('Effect not found')
    await db.effects.update(id, { ...changes, updatedAt: new Date() })
  })
}

/** Delete an own effect and its own links. False when there is no such row. */
export async function deleteEffect(id: string): Promise<boolean> {
  return db.transaction('rw', [db.effects, db.nutrientEffects], async () => {
    if (!(await db.effects.get(id))) return false
    await db.nutrientEffects
      .where('effectRef')
      .equals(refOf({ origin: 'own', id }))
      .delete()
    await db.effects.delete(id)
    return true
  })
}

/**
 * Create or replace the own link between a nutrient and an effect. Two
 * built-in ends that already have a built-in link are refused
 * (`BUILT_IN_LINK_EXISTS`): make a household version of that link instead.
 * Answers the link's ref.
 */
export async function setNutrientEffect(
  input: NutrientEffectWriteInput,
): Promise<string> {
  const nutrient = refOrThrow(input.nutrientRef, 'nutrientRef')
  const effect = refOrThrow(input.effectRef, 'effectRef')
  const description = cleanText(input.description) ?? undefined
  const links =
    input.links != null
      ? linksForLocalWrite(input.links, 'nutrientEffect')
      : undefined
  if (
    nutrient.origin === 'builtIn' &&
    effect.origin === 'builtIn' &&
    BUILT_IN_REFERENCE.nutrientEffects.some(
      (l) => l.nutrientKey === nutrient.key && l.effectKey === effect.key,
    )
  ) {
    throw new ReferenceWriteError(
      'BUILT_IN_LINK_EXISTS',
      'The app already links this nutrient and effect. Make a household version of that link instead.',
    )
  }
  const nutrientRef = refOf(nutrient)
  const effectRef = refOf(effect)
  return db.transaction(
    'rw',
    [db.nutrientEffects, db.nutrients, db.effects],
    async () => {
      await checkRefExists('nutrient', nutrient)
      await checkRefExists('effect', effect)
      const stored = await db.nutrientEffects.get({ nutrientRef, effectRef })
      const row: OwnNutrientEffectRow = {
        id: stored?.id ?? crypto.randomUUID(),
        nutrientRef,
        effectRef,
        direction: input.direction,
        // The server's update keeps a field the input leaves out.
        ...(input.description !== undefined
          ? description !== undefined
            ? { description }
            : {}
          : stored?.description !== undefined
            ? { description: stored.description }
            : {}),
        links: links ?? stored?.links ?? [],
        updatedAt: new Date(),
      }
      await db.nutrientEffects.put(row)
      return refOf({ origin: 'own', id: row.id })
    },
  )
}

/** Delete an own link. False when there is no such row. */
export async function removeNutrientEffect(id: string): Promise<boolean> {
  return db.transaction('rw', db.nutrientEffects, async () => {
    if (!(await db.nutrientEffects.get(id))) return false
    await db.nutrientEffects.delete(id)
    return true
  })
}

// ── The nutrients of an item (the twin of task N1c.3) ──

function amountRefusal(message: string, field: string): ReferenceWriteError {
  return new ReferenceWriteError('NUTRIENT_AMOUNT_INVALID', message, field)
}

/** One stored row from its write input; a bad unit, basis or amount is refused. */
function itemNutrientRowOf(
  itemId: string,
  n: ItemNutrientWriteInput,
  ref: ReferenceRef,
): ItemNutrientRow {
  if (n.unit != null && !(AMOUNT_UNITS as readonly string[]).includes(n.unit)) {
    throw amountRefusal('The unit must be g, mg or µg.', 'unit')
  }
  if (
    n.basis != null &&
    !(AMOUNT_BASES as readonly string[]).includes(n.basis)
  ) {
    throw amountRefusal('The basis must be 100g or 100mL.', 'basis')
  }
  if (n.amount != null && !(Number.isFinite(n.amount) && n.amount >= 0)) {
    throw amountRefusal('The amount must be 0 or more.', 'amount')
  }
  return {
    id: crypto.randomUUID(),
    itemId,
    nutrientRef: refOf(ref),
    level: n.level ?? 'contains',
    ...(n.amount != null ? { amount: n.amount } : {}),
    ...(n.unit != null ? { unit: n.unit as ItemNutrientRow['unit'] } : {}),
    ...(n.basis != null ? { basis: n.basis as ItemNutrientRow['basis'] } : {}),
    links: linksForLocalWrite(n.links ?? [], 'itemNutrient'),
  }
}

/**
 * Replace the item's whole list, `declined` rows included. At most 100
 * nutrients; a nutrient in the list twice, a bad unit, basis or amount, or
 * a ref that does not resolve is refused, and nothing is written.
 */
export async function setItemNutrients(
  itemId: string,
  nutrients: readonly ItemNutrientWriteInput[],
): Promise<void> {
  if (nutrients.length > MAX_ITEM_NUTRIENTS) {
    throw new ReferenceWriteError(
      'TOO_MANY_NUTRIENTS',
      `At most ${MAX_ITEM_NUTRIENTS} nutrients per item.`,
      'nutrients',
    )
  }
  const refs = nutrients.map((n) => refOrThrow(n.nutrientRef, 'nutrientRef'))
  const seen = new Set<string>()
  for (const ref of refs) {
    const text = refOf(ref)
    if (seen.has(text)) {
      throw new ReferenceWriteError(
        'DUPLICATE_NUTRIENT',
        'A nutrient is in the list twice.',
        'nutrients',
      )
    }
    seen.add(text)
  }
  const rows = nutrients.map((n, i) =>
    itemNutrientRowOf(itemId, n, refs[i] as ReferenceRef),
  )
  await db.transaction(
    'rw',
    [db.itemNutrients, db.items, db.nutrients],
    async () => {
      if (!(await db.items.get(itemId))) throw new Error('Item not found')
      for (const ref of refs) await checkRefExists('nutrient', ref)
      // The whole list is replaced: a row not in the new list goes.
      await db.itemNutrients.where('itemId').equals(itemId).delete()
      await db.itemNutrients.bulkAdd(rows)
    },
  )
}

/**
 * Replace the whole nutrient list of several items in ONE `rw` transaction:
 * each listed item's stored rows go, its new rows come. The template writes
 * item nutrients this way (owner change 2026-12-17, `lib/templateNutrients.ts`).
 */
export async function replaceItemNutrients(
  entries: readonly {
    itemId: string
    rows: readonly ItemNutrientWriteInput[]
  }[],
): Promise<void> {
  if (entries.length === 0) return
  const built = entries.map(({ itemId, rows }) =>
    rows.map((row) => {
      const ref = refOrThrow(row.nutrientRef, 'nutrientRef')
      return { ref, row: itemNutrientRowOf(itemId, row, ref) }
    }),
  )
  await db.transaction(
    'rw',
    [db.itemNutrients, db.items, db.nutrients],
    async () => {
      for (const [i, entry] of entries.entries()) {
        if (!(await db.items.get(entry.itemId))) {
          throw new Error('Item not found')
        }
        await db.itemNutrients.where('itemId').equals(entry.itemId).delete()
        for (const { ref, row } of built[i] ?? []) {
          await checkRefExists('nutrient', ref)
          await db.itemNutrients.add(row)
        }
      }
    },
  )
}

// ── The tag conversion (design 10.8; the twin of `convertTagsToNutrients`) ──

function invalidRow(message: string): ReferenceWriteError {
  return new ReferenceWriteError('CONVERSION_ROW_INVALID', message, 'rows')
}

/**
 * Turn composition tags into nutrients, in ONE `rw` transaction (design
 * 10.8 step 5). Per row: `convert` links every item of the tag to the
 * nutrient (no source link) and deletes the tag; "Keep my name" (`names` on
 * a built-in nutrient) writes a household version with only the names;
 * `own` makes an own nutrient first; `delete` deletes a tag with no items
 * (a tag with items is skipped); `keep` changes nothing. A tag no row holds
 * any more is skipped. Run it again and it finds only the work that is left.
 */
export async function convertTagsToNutrients(
  rows: readonly TagConversionRowInput[],
): Promise<TagConversionResult> {
  if (rows.length > MAX_CONVERSION_ROWS) {
    throw new ReferenceWriteError(
      'TOO_MANY_IDS',
      `At most ${MAX_CONVERSION_ROWS} ids in one call.`,
    )
  }
  if (new Set(rows.map((row) => row.tagId)).size !== rows.length) {
    throw new ReferenceWriteError(
      'DUPLICATE_TAG',
      'A tag is in the list twice.',
      'rows',
    )
  }
  // 1. Every row, checked before any read.
  const plans = rows.map((row) => {
    const hasRef = row.nutrientRef != null
    const hasNames = row.names != null
    if (row.action === 'convert') {
      if (!hasRef) throw invalidRow('A converted tag needs a nutrientRef.')
      const ref = refOrThrow(row.nutrientRef as string, 'nutrientRef')
      if (hasNames && ref.origin !== 'builtIn') {
        throw invalidRow(
          '"Keep my name" is only for a built-in nutrient. Rename the own nutrient instead.',
        )
      }
      if (ref.origin === 'builtIn') builtInRowOrThrow('nutrient', ref.key)
      return {
        row,
        ref,
        names: hasNames ? requiredReferenceNames(row.names) : null,
      }
    }
    if (row.action === 'own') {
      if (hasRef) {
        throw invalidRow('An own nutrient takes names, not a nutrientRef.')
      }
      return { row, ref: null, names: requiredReferenceNames(row.names) }
    }
    if (hasRef || hasNames) {
      throw invalidRow(
        `A tag to ${row.action} takes no nutrientRef and no names.`,
      )
    }
    return { row, ref: null, names: null }
  })
  const work = plans.filter((plan) => plan.row.action !== 'keep')

  return db.transaction(
    'rw',
    [
      db.tags,
      db.items,
      db.nutrients,
      db.referenceOverrides,
      db.itemNutrients,
      db.nameProposalRejections,
    ],
    async () => {
      // 2. An own nutrient must resolve (another check that reads).
      for (const plan of work) {
        if (plan.ref?.origin === 'own') {
          await checkRefExists('nutrient', plan.ref)
        }
      }
      const result: TagConversionResult = {
        converted: 0,
        created: 0,
        deleted: 0,
        skipped: [],
      }
      const now = new Date()
      for (const plan of work) {
        const { tagId } = plan.row
        if (!(await db.tags.get(tagId))) {
          result.skipped.push(tagId)
          continue
        }
        // Read BEFORE the tag is deleted: the delete takes its links.
        const items = await db.items
          .filter((item) => item.tagIds.includes(tagId))
          .toArray()

        if (plan.row.action === 'delete') {
          if (items.length > 0) {
            result.skipped.push(tagId)
            continue
          }
          await deleteTagRow(tagId)
          result.deleted += 1
          continue
        }

        let nutrientRef: string
        if (plan.row.action === 'own') {
          const id = crypto.randomUUID()
          await db.nutrients.add({
            id,
            names: plan.names ?? {},
            limits: {},
            links: [],
            createdAt: now,
            updatedAt: now,
          })
          result.created += 1
          nutrientRef = refOf({ origin: 'own', id })
        } else {
          const ref = plan.ref as ReferenceRef
          nutrientRef = refOf(ref)
          if (plan.names && ref.origin === 'builtIn') {
            await keepTagNames(ref.key, plan.names)
          }
        }
        for (const item of items) {
          // An item that already has the nutrient keeps its row (the
          // server's `skipDuplicates`).
          const stored = await db.itemNutrients.get({
            itemId: item.id,
            nutrientRef,
          })
          if (stored) continue
          // No source link: the household never gave one (design 10.8).
          await db.itemNutrients.add({
            id: crypto.randomUUID(),
            itemId: item.id,
            nutrientRef,
            level: 'contains',
            links: [],
          })
        }
        for (const item of items) {
          await db.items.update(item.id, {
            tagIds: item.tagIds.filter((id) => id !== tagId),
            updatedAt: now,
          })
        }
        await deleteTagRow(tagId)
        result.converted += 1
        result.deleted += 1
      }
      return result
    },
  )
}

/**
 * Delete a tag row; its children become top-level (the server's ON DELETE
 * SET NULL), and its rejected name proposals go (Dexie v27, plan PR M2b;
 * the server's ON DELETE CASCADE).
 */
async function deleteTagRow(tagId: string): Promise<void> {
  await deleteNameProposalRejectionsOf('tag', tagId)
  await db.tags
    .where('parentId')
    .equals(tagId)
    .modify((tag: { parentId?: string }) => {
      delete tag.parentId
    })
  await db.tags.delete(tagId)
}

/**
 * "Keep my name" (design 10.8 step 3): a household version of the built-in
 * nutrient with the tag's names. An existing version keeps its other fields
 * and its `baseRev`.
 */
async function keepTagNames(
  key: string,
  names: NonNullable<TagConversionRowInput['names']>,
): Promise<void> {
  const builtIn = builtInRowOf('nutrient', key)
  if (!builtIn) return
  const stored = await db.referenceOverrides.get({ kind: 'nutrient', key })
  const write = referenceOverrideForLocalWrite('nutrient', builtIn, {
    names,
    description: stored?.data.description ?? null,
    links: stored?.data.links ?? null,
  })
  await db.referenceOverrides.put({
    id: stored?.id ?? crypto.randomUUID(),
    kind: 'nutrient',
    key,
    data: write.data,
    hidden: false,
    baseRev: stored?.baseRev ?? builtIn.rev,
    updatedAt: new Date(),
  })
}
