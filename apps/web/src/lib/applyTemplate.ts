// The apply dialog's rule (catalog names, plan task P.3; design *The apply
// dialog*, decisions D15 and D26). Pure: no React, no database.
//
// A person picked a template entry from a name field's suggestion list. The
// dialog shows what would change, row by row, and the person chooses. This
// module decides:
//
// - `templateRows`: every row and its status ("empty", "different" or
//   "same"; a tag can also be "missing"),
// - `defaultChoices`: which rows start checked,
// - `withUnitsChoice` / `withConsumeChoice`: a checkbox press, with the link
//   between the consume row and the unit group (D26),
// - `applyChoices`: the new values for the form,
// - `chosenMissingTags`: the chosen tags the household does not have yet
//   (task P.4 creates them; `lib/templateTagCreate.ts`).
//
// The rule for every row is the same: checked when the field is empty,
// unchecked when it already has a different value. A row whose value
// already equals the template value is "already set" and changes nothing.
//
// The template fill form (plan task F.4, design section 6) replaces the
// dialog with a direct fill. Its rule is at the end of this file:
// `templateFill` (what a pick sets), `rememberFill` (the old value of each
// filled field), `wasText` (the "Was: …" line) and `isCreateDefault`. The
// dialog functions above stay until task F.11 deletes the dialogs.
import {
  type TemplateTagKey,
  templateTags,
  templateTagTypes,
} from '@/data/template'
import { templateUnits, type UnitKey } from '@/data/units'
import {
  type LocalizedNames,
  NAME_LANGUAGES,
  type NameLanguage,
  namesEqual,
  normaliseNames,
  type Tag,
  type TagType,
} from '@/types'
import { rowNames } from './catalogNameRows'
import { suggestionText, type TemplateSuggestion } from './templateSuggestions'

export type RowStatus = 'empty' | 'different' | 'same'

/** The stock settings of an item that a template can set (items only) */
export interface ItemSettings {
  packageUnitNames: LocalizedNames
  measurementUnitNames: LocalizedNames
  /** `undefined` when the item has none */
  amountPerPackage: number | undefined
  consumeAmount: number
  targetUnit: 'package' | 'measurement'
  /**
   * `false` for an item that is not used up (cups): it counts whole
   * pieces, so the dialog offers no consume row. Left out: consumable.
   */
  consumable?: boolean
}

/** What the form holds now */
export interface ApplyCurrent {
  names: LocalizedNames
  /**
   * Items only: the settings the dialog may change. Left out: no unit
   * group and no consume row (a tag, tag type or vendor, or a form with no
   * such fields).
   */
  settings?: ItemSettings
  /**
   * Items only: the item's tags. Left out: the tags are never changed
   * (the form has no tags).
   */
  tagIds?: readonly string[]
}

/** One template tag, with the household tag it matches (if any) */
export interface TemplateTagMatch {
  key: string
  names: Required<LocalizedNames>
  /** The household tag that matches, or `undefined` when none does */
  tagId: string | undefined
}

export interface NameRow {
  lang: NameLanguage
  /** The name in the form, `''` when empty */
  current: string
  template: string
  status: RowStatus
  /**
   * `true` when the name here equals the template name of the OTHER
   * language (`en: '牛奶'`, or `tw: 'Milk'`): a name typed into the wrong
   * field. Its row starts checked (owner answer 2026-12-02).
   */
  otherLanguage: boolean
}

export type TagRowStatus = 'new' | 'same' | 'missing'

export interface TagRow extends TemplateTagMatch {
  /**
   * `new`: the item does not have it, it can be applied. `same`: already
   * added. `missing`: no household tag matches it.
   */
  status: TagRowStatus
}

export type UnitField = 'packageUnit' | 'measurementUnit' | 'amountPerPackage'

/** One line of the unit group */
export interface UnitLine {
  field: UnitField
  /** `empty` also covers a unit that holds only part of the template names */
  status: RowStatus
  /** The current unit map (unit fields) */
  currentNames?: LocalizedNames
  /** The template unit's names (unit fields) */
  templateNames?: Required<LocalizedNames>
  /** The current and template amount (`amountPerPackage`) */
  currentAmount?: number | undefined
  templateAmount?: number
}

export interface UnitGroup {
  /** `same` when every line is; `different` when any line is; else `empty` */
  status: RowStatus
  lines: UnitLine[]
}

export interface ConsumeRow {
  status: RowStatus
  /**
   * `true` when the consume row can be checked only together with the
   * unit group (D26): the template consumes in its measurement unit, and
   * the item lacks that unit, or has no amount per package.
   */
  linked: boolean
  current: { amount: number; targetUnit: 'package' | 'measurement' }
  template: { amount: number; targetUnit: 'package' | 'measurement' }
}

export interface TemplateRows {
  names: NameRow[]
  tags: TagRow[]
  units: UnitGroup | undefined
  consume: ConsumeRow | undefined
}

export interface ApplyChoices {
  names: Partial<Record<NameLanguage, boolean>>
  /** By template tag key */
  tags: Partial<Record<string, boolean>>
  units: boolean
  consume: boolean
}

// The create defaults count as an empty consume amount (D26)
const DEFAULT_CONSUME_AMOUNT = 1
const DEFAULT_TARGET_UNIT = 'package'

/** Both names of a unit of the built-in table, by its key */
export function unitNames(key: UnitKey): Required<LocalizedNames> {
  const row = templateUnits.find((unit) => unit.key === key)
  // `UnitKey` is the union of the table's keys, so a row always exists
  if (!row) throw new Error(`Unknown unit key: ${key}`)
  return { ...row.names }
}

const hasNames = (names: LocalizedNames | undefined) =>
  Object.keys(normaliseNames(names)).length > 0

const sameText = (a: string, b: string) =>
  a.trim().toLowerCase() === b.trim().toLowerCase()

/**
 * A unit field compared with a template unit. `same`: every language
 * equal. `empty`: no name, or only names that equal the template's (the
 * template adds the missing language). `different`: any name differs.
 */
function unitStatus(
  current: LocalizedNames,
  template: Required<LocalizedNames>,
): RowStatus {
  const clean = normaliseNames(current)
  const langs = NAME_LANGUAGES.filter((lang) => clean[lang] !== undefined)
  if (langs.some((lang) => !sameText(clean[lang] ?? '', template[lang]))) {
    return 'different'
  }
  return langs.length === NAME_LANGUAGES.length ? 'same' : 'empty'
}

function amountStatus(
  current: number | undefined,
  template: number,
): RowStatus {
  if (current === undefined || !(current > 0)) return 'empty'
  return current === template ? 'same' : 'different'
}

function nameRows(
  current: LocalizedNames,
  entry: TemplateSuggestion,
): NameRow[] {
  const clean = normaliseNames(current)
  return NAME_LANGUAGES.map((lang) => {
    const value = clean[lang] ?? ''
    const template = entry.names[lang]
    const status: RowStatus =
      value === '' ? 'empty' : sameText(value, template) ? 'same' : 'different'
    // The same case and space rule as `namesEqual`
    const otherLanguage =
      status === 'different' &&
      NAME_LANGUAGES.some(
        (other) => other !== lang && sameText(value, entry.names[other]),
      )
    return { lang, current: value, template, status, otherLanguage }
  })
}

function unitGroup(
  settings: ItemSettings,
  entry: TemplateSuggestion<'item'>,
): UnitGroup | undefined {
  const { packageUnit, measurementUnit, amountPerPackage } = entry.template
  const lines: UnitLine[] = []
  if (packageUnit !== undefined) {
    const templateNames = unitNames(packageUnit)
    lines.push({
      field: 'packageUnit',
      status: unitStatus(settings.packageUnitNames, templateNames),
      currentNames: normaliseNames(settings.packageUnitNames),
      templateNames,
    })
  }
  if (measurementUnit !== undefined) {
    const templateNames = unitNames(measurementUnit)
    lines.push({
      field: 'measurementUnit',
      status: unitStatus(settings.measurementUnitNames, templateNames),
      currentNames: normaliseNames(settings.measurementUnitNames),
      templateNames,
    })
  }
  if (amountPerPackage !== undefined) {
    lines.push({
      field: 'amountPerPackage',
      status: amountStatus(settings.amountPerPackage, amountPerPackage),
      currentAmount: settings.amountPerPackage,
      templateAmount: amountPerPackage,
    })
  }
  if (lines.length === 0) return undefined
  const status: RowStatus = lines.some((line) => line.status === 'different')
    ? 'different'
    : lines.every((line) => line.status === 'same')
      ? 'same'
      : 'empty'
  return { status, lines }
}

function consumeRow(
  settings: ItemSettings,
  entry: TemplateSuggestion<'item'>,
  units: UnitGroup | undefined,
): ConsumeRow {
  const template = {
    amount: entry.template.consumeAmount,
    targetUnit: entry.template.targetUnit,
  }
  const current = {
    amount: settings.consumeAmount,
    targetUnit: settings.targetUnit,
  }
  const status: RowStatus =
    current.amount === template.amount &&
    current.targetUnit === template.targetUnit
      ? 'same'
      : current.amount === DEFAULT_CONSUME_AMOUNT &&
          current.targetUnit === DEFAULT_TARGET_UNIT
        ? 'empty'
        : 'different'
  // D26: "consume 250 mL" needs the template's measurement unit, and the
  // item form also needs an amount per package to track in it. So the row
  // is linked to the unit group when the item lacks the unit (no unit, or
  // another one; a unit in one language only counts as having it), or has
  // no amount per package. Its OWN amount per package (500 mL a bottle)
  // works with "consume 250 mL", so it does not link.
  const line = (field: UnitField) =>
    units?.lines.find((candidate) => candidate.field === field)
  const measurement = line('measurementUnit')
  const lacksUnit =
    !!measurement &&
    (measurement.status === 'different' || !hasNames(measurement.currentNames))
  const lacksAmount = line('amountPerPackage')?.status === 'empty'
  const linked =
    status !== 'same' &&
    template.targetUnit === 'measurement' &&
    (lacksUnit || lacksAmount)
  return { status, linked, current, template }
}

/** Every row of the dialog for this entry and this form */
export function templateRows(
  current: ApplyCurrent,
  entry: TemplateSuggestion,
  tagMatches: readonly TemplateTagMatch[] = [],
): TemplateRows {
  const names = nameRows(current.names, entry)
  if (entry.kind !== 'item') {
    return { names, tags: [], units: undefined, consume: undefined }
  }
  const tags: TagRow[] =
    current.tagIds === undefined
      ? []
      : tagMatches.map((match) => ({
          ...match,
          status:
            match.tagId === undefined
              ? 'missing'
              : current.tagIds?.includes(match.tagId)
                ? 'same'
                : 'new',
        }))
  if (!current.settings) {
    return { names, tags, units: undefined, consume: undefined }
  }
  const units = unitGroup(current.settings, entry)
  const consume =
    current.settings.consumable === false
      ? undefined
      : consumeRow(current.settings, entry, units)
  return { names, tags, units, consume }
}

/** Which rows start checked */
export function defaultChoices(
  current: ApplyCurrent,
  entry: TemplateSuggestion,
  tagMatches: readonly TemplateTagMatch[] = [],
): ApplyChoices {
  const rows = templateRows(current, entry, tagMatches)
  return choicesFrom(rows)
}

function choicesFrom(rows: TemplateRows): ApplyChoices {
  const units = rows.units?.status === 'empty'
  const consumeEmpty = rows.consume?.status === 'empty'
  return {
    names: Object.fromEntries(
      rows.names.map((row) => [
        row.lang,
        row.status === 'empty' || row.otherLanguage,
      ]),
    ),
    tags: Object.fromEntries(
      // A missing tag starts checked too: Apply then asks to create it
      // (plan task P.4, `CreateTemplateTagsDialog`)
      rows.tags.map((row) => [row.key, row.status !== 'same']),
    ),
    units,
    // A linked consume row is checked only together with the unit group
    consume: consumeEmpty && (!rows.consume?.linked || units),
  }
}

/** The unit group's checkbox. Unchecking it unchecks a linked consume row. */
export function withUnitsChoice(
  choices: ApplyChoices,
  rows: TemplateRows,
  checked: boolean,
): ApplyChoices {
  return {
    ...choices,
    units: checked,
    consume: !checked && rows.consume?.linked ? false : choices.consume,
  }
}

/** The consume row's checkbox. Checking a linked row checks the unit group. */
export function withConsumeChoice(
  choices: ApplyChoices,
  rows: TemplateRows,
  checked: boolean,
): ApplyChoices {
  return {
    ...choices,
    consume: checked,
    units: checked && rows.consume?.linked ? true : choices.units,
  }
}

/**
 * The form's new values. Only checked rows that would change something
 * are applied: a row that is "already set" or a "missing" tag never is.
 * A linked consume row is applied only together with the unit group.
 */
export function applyChoices(
  current: ApplyCurrent,
  entry: TemplateSuggestion,
  choices: ApplyChoices,
  tagMatches: readonly TemplateTagMatch[] = [],
): ApplyCurrent {
  const rows = templateRows(current, entry, tagMatches)
  const next: ApplyCurrent = { ...current, names: { ...current.names } }

  for (const row of rows.names) {
    if (row.status !== 'same' && choices.names[row.lang]) {
      next.names[row.lang] = row.template
    }
  }

  if (current.tagIds !== undefined) {
    const added = rows.tags
      .filter((row) => row.status === 'new' && choices.tags[row.key])
      .map((row) => row.tagId as string)
    // Two template tags can match one household tag: add it once
    next.tagIds = [...new Set([...current.tagIds, ...added])]
  }

  if (current.settings && entry.kind === 'item') {
    const settings: ItemSettings = { ...current.settings }
    const applyUnits =
      !!rows.units && rows.units.status !== 'same' && choices.units
    if (applyUnits && rows.units) {
      for (const line of rows.units.lines) {
        if (line.field === 'packageUnit' && line.templateNames) {
          settings.packageUnitNames = { ...line.templateNames }
        } else if (line.field === 'measurementUnit' && line.templateNames) {
          settings.measurementUnitNames = { ...line.templateNames }
        } else if (line.field === 'amountPerPackage') {
          settings.amountPerPackage = line.templateAmount
        }
      }
    }
    const consume = rows.consume
    if (
      consume &&
      consume.status !== 'same' &&
      choices.consume &&
      (!consume.linked || applyUnits)
    ) {
      settings.consumeAmount = consume.template.amount
      settings.targetUnit = consume.template.targetUnit
    }
    next.settings = settings
  }

  return next
}

/**
 * The chosen template tags the household does not have yet (plan task
 * P.4). `applyChoices` leaves them out; the caller asks to create them.
 */
export function chosenMissingTags(
  current: ApplyCurrent,
  entry: TemplateSuggestion,
  choices: ApplyChoices,
  tagMatches: readonly TemplateTagMatch[] = [],
): TagRow[] {
  return templateRows(current, entry, tagMatches).tags.filter(
    (row) => row.status === 'missing' && !!choices.tags[row.key],
  )
}

/**
 * The household tag for each template tag key: a tag whose names
 * `namesEqual` either template name. With several, the one under the
 * template's tag type wins (its type matches the template type by either
 * name); else the first. No match: `tagId` is `undefined` (plan task P.4
 * creates those).
 */
export function matchTemplateTags(
  keys: readonly TemplateTagKey[] | readonly string[],
  tags: readonly Pick<Tag, 'id' | 'name' | 'names' | 'typeId'>[],
  tagTypes: readonly Pick<TagType, 'id' | 'name' | 'names'>[],
): TemplateTagMatch[] {
  return keys.flatMap((key) => {
    const template = templateTags.find((tag) => tag.key === key)
    if (!template) return []
    const matches = tags.filter((tag) =>
      NAME_LANGUAGES.some((lang) =>
        namesEqual(rowNames(tag), template.names[lang]),
      ),
    )
    const typeTemplate = templateTagTypesByKey(template.typeKey)
    const underType = typeTemplate
      ? matches.find((tag) => {
          const type = tagTypes.find((t) => t.id === tag.typeId)
          return (
            !!type &&
            NAME_LANGUAGES.some((lang) =>
              namesEqual(rowNames(type), typeTemplate[lang]),
            )
          )
        })
      : undefined
    const tag = underType ?? matches[0]
    return [{ key, names: { ...template.names }, tagId: tag?.id }]
  })
}

function templateTagTypesByKey(
  key: string,
): Required<LocalizedNames> | undefined {
  return templateTagTypes.find((type) => type.key === key)?.names
}

// ---------------------------------------------------------------------------
// The template fill form (plan task F.4; design decisions T1–T9)

/**
 * What a pick sets (T9). Names always; each unit only when the template
 * has it; the consume amount and `targetUnit` only for a consumable item
 * (a non-consumable item counts whole packages). Never `consumable`.
 */
export interface TemplateFill {
  names: Required<LocalizedNames>
  packageUnitNames?: Required<LocalizedNames>
  measurementUnitNames?: Required<LocalizedNames>
  amountPerPackage?: number
  consumeAmount?: number
  targetUnit?: 'package' | 'measurement'
  /** The template tag keys; `[]` for a tag, tag type or vendor entry */
  tagKeys: string[]
}

export function templateFill(
  entry: TemplateSuggestion,
  opts: { consumable: boolean },
): TemplateFill {
  const fill: TemplateFill = { names: { ...entry.names }, tagKeys: [] }
  if (entry.kind !== 'item') return fill
  // The template holds unit KEYS (`'bottle'`), not names: destructured, so
  // the name read guard (`catalogNameReads.guard.test.ts`) sees no `.unit`
  const {
    tagKeys,
    packageUnit,
    measurementUnit,
    amountPerPackage,
    consumeAmount,
    targetUnit,
  } = entry.template
  fill.tagKeys = [...tagKeys]
  if (packageUnit !== undefined) fill.packageUnitNames = unitNames(packageUnit)
  if (measurementUnit !== undefined) {
    fill.measurementUnitNames = unitNames(measurementUnit)
  }
  if (amountPerPackage !== undefined) fill.amountPerPackage = amountPerPackage
  if (opts.consumable) {
    fill.consumeAmount = consumeAmount
    fill.targetUnit = targetUnit
  }
  return fill
}

/** A form field a pick can set. `consumeAmount` covers `targetUnit` too. */
export type FillField =
  | 'names'
  | 'packageUnitNames'
  | 'measurementUnitNames'
  | 'amountPerPackage'
  | 'consumeAmount'

/**
 * The old value of each field a pick set since the last save (T1, T4, T5).
 * The value shapes: a name map for the three map fields, a number or the
 * typed text for `amountPerPackage`, and `ConsumeValue` for `consumeAmount`.
 */
export type FillMemory = Partial<Record<FillField, unknown>>

/** The consume amount with what it needs to show as "1 pack" (T8) */
export interface ConsumeValue {
  amount: number | string
  targetUnit: 'package' | 'measurement'
  /** The names of the unit `targetUnit` points at */
  unitNames?: LocalizedNames
}

/**
 * Adds the old values of the fields a fill set. A field already in the
 * memory keeps its FIRST old value (T5), so a second pick never shows the
 * first template's value. An old `undefined` is remembered too. Returns a
 * new object.
 */
export function rememberFill(
  memory: FillMemory,
  fields: readonly FillField[],
  oldValues: Partial<Record<FillField, unknown>>,
): FillMemory {
  const next: FillMemory = { ...memory }
  for (const field of fields) {
    if (field in next) continue
    next[field] = oldValues[field]
  }
  return next
}

const isNameField = (field: FillField) =>
  field === 'names' ||
  field === 'packageUnitNames' ||
  field === 'measurementUnitNames'

const asNames = (value: unknown): LocalizedNames =>
  value !== null && typeof value === 'object'
    ? normaliseNames(value as Record<string, unknown>)
    : {}

/** A typed or stored number; `undefined` when blank or not a number */
function asNumber(value: unknown): number | undefined {
  if (typeof value === 'number')
    return Number.isFinite(value) ? value : undefined
  if (typeof value !== 'string' || value.trim() === '') return undefined
  const n = Number(value.trim())
  return Number.isFinite(n) ? n : undefined
}

function asConsume(value: unknown): ConsumeValue | undefined {
  if (value === null || typeof value !== 'object') return undefined
  const v = value as Partial<ConsumeValue>
  if (v.targetUnit !== 'package' && v.targetUnit !== 'measurement') {
    return undefined
  }
  if (v.amount === undefined) return undefined
  return {
    amount: v.amount,
    targetUnit: v.targetUnit,
    ...(v.unitNames !== undefined ? { unitNames: v.unitNames } : {}),
  }
}

/** `true` when the field holds no value (B8) */
function isEmptyValue(field: FillField, value: unknown): boolean {
  if (isNameField(field)) return Object.keys(asNames(value)).length === 0
  if (field === 'amountPerPackage') {
    const n = asNumber(value)
    return n === undefined || n === 0
  }
  const consume = asConsume(value)
  return !consume || asNumber(consume.amount) === undefined
}

function sameValue(field: FillField, a: unknown, b: unknown): boolean {
  if (isNameField(field)) {
    const x = asNames(a)
    const y = asNames(b)
    return NAME_LANGUAGES.every((lang) => x[lang] === y[lang])
  }
  if (field === 'amountPerPackage') return asNumber(a) === asNumber(b)
  const x = asConsume(a)
  const y = asConsume(b)
  if (!x || !y) return x === y
  return (
    asNumber(x.amount) === asNumber(y.amount) &&
    x.targetUnit === y.targetUnit &&
    sameValue('names', x.unitNames, y.unitNames)
  )
}

/**
 * `true` for the value a create form starts with (T3): no name, no unit,
 * no amount per package, and a consume amount of 1 tracked in packages
 * (whatever the package unit is). These count as empty in a create form.
 */
export function isCreateDefault(field: FillField, value: unknown): boolean {
  if (field !== 'consumeAmount') return isEmptyValue(field, value)
  const consume = asConsume(value)
  return (
    !consume ||
    (asNumber(consume.amount) === 1 && consume.targetUnit === 'package')
  )
}

/** A name map in the suggestion row style: "milk · 牛奶" (T7) */
function namesText(names: LocalizedNames, language: NameLanguage): string {
  const clean = normaliseNames(names)
  const first = clean[language] ?? Object.values(clean)[0] ?? ''
  const full = Object.fromEntries(
    NAME_LANGUAGES.map((lang) => [lang, clean[lang] ?? first]),
  ) as Required<LocalizedNames>
  return suggestionText(full, language)
}

/**
 * The text for `{{value}}` of `common.templateFill.was` ("Was: {{value}}"),
 * or `undefined` when no line shows:
 * - the old value is empty (B8), or a create default in a create form (T3);
 * - the old value equals the value now (T4);
 * - the name field of a create form (T2: the text before a pick is a search).
 *
 * Names and units show like a suggestion row, the app language first (T7).
 * Numbers show as typed. The consume amount shows with its unit, "1 pack"
 * (T8); `unitLabel` names the unit, else its app-language name is used.
 */
export function wasText(
  field: FillField,
  old: unknown,
  now: unknown,
  opts: {
    language: NameLanguage
    createForm: boolean
    unitLabel?: (names: LocalizedNames) => string
  },
): string | undefined {
  if (opts.createForm && field === 'names') return undefined
  if (isEmptyValue(field, old)) return undefined
  if (opts.createForm && isCreateDefault(field, old)) return undefined
  if (sameValue(field, old, now)) return undefined
  if (isNameField(field)) return namesText(asNames(old), opts.language)
  if (field === 'amountPerPackage') {
    return typeof old === 'string' ? old.trim() : String(old)
  }
  const consume = asConsume(old) as ConsumeValue
  const amount =
    typeof consume.amount === 'string'
      ? consume.amount.trim()
      : String(consume.amount)
  const unitNames = normaliseNames(consume.unitNames)
  const unit = opts.unitLabel
    ? opts.unitLabel(unitNames)
    : (unitNames[opts.language] ?? Object.values(unitNames)[0] ?? '')
  return unit === '' ? amount : `${amount} ${unit}`
}
