// The template fill form's rule (plan task F.4; design
// docs/features/items/2026-12-04-template-fill-form-design.md, section 6,
// decisions T1–T9). Pure: no React, no database.
//
// A person picked a template entry from a name field's suggestion list. The
// form fills at once (no dialog). This module decides:
//
// - `templateFill`: what a pick sets (T9),
// - `rememberFill`: the old value of each filled field (T1, T5),
// - `wasText`: the text of the "Was: …" line under a field, or none (B8,
//   T2, T3, T4, T7, T8), and `isCreateDefault` (T3),
// - `matchTemplateTags`: the household tag for each template tag key. Add
//   Item runs it on every render (T25); `lib/templateTagCreate.ts` uses it
//   to plan the tags the household does not have yet.
//
// Until template fill form task F.11 this file also held the rule of the
// apply dialog (catalog names PR 6, task P.3: `templateRows`,
// `applyChoices` and the D26 link between the consume row and the units).
// The dialog and that rule are deleted.

// The tags only, never `@/data/template`: the rest of the template loads on
// demand (`lib/templateLoader.ts`)
import {
  type TemplateTagKey,
  templateTags,
  templateTagTypes,
} from '@/data/template/tags'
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

/** One template tag, with the household tag it matches (if any) */
export interface TemplateTagMatch {
  key: string
  names: Required<LocalizedNames>
  /** The household tag that matches, or `undefined` when none does */
  tagId: string | undefined
}

/** Both names of a unit of the built-in table, by its key */
export function unitNames(key: UnitKey): Required<LocalizedNames> {
  const row = templateUnits.find((unit) => unit.key === key)
  // `UnitKey` is the union of the table's keys, so a row always exists
  if (!row) throw new Error(`Unknown unit key: ${key}`)
  return { ...row.names }
}

/**
 * The household tag for each template tag key: a tag whose names
 * `namesEqual` either template name. With several, the one under the
 * template's tag type wins (its type matches the template type by either
 * name); else the first. No match: `tagId` is `undefined` (Add Item
 * creates those, with `lib/templateTagCreate.ts`).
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
 * What a pick sets (T9, T28). Names always. For an item entry:
 * - the package unit, always: `{}` when the template has none;
 * - for a consumable item only: the measurement unit (`{}` when none), the
 *   amount per package (`null` when none), the consume amount and
 *   `targetUnit`.
 *
 * A pick sets the unit group as a whole (T28): a unit or amount the
 * template does not have becomes empty, so a second pick never keeps the
 * first template's mL / 936. A non-consumable item hides its measurement
 * fields, so a pick leaves them alone (T9): Save writes no value the person
 * cannot see. Never `consumable`.
 */
export interface TemplateFill {
  names: Required<LocalizedNames>
  /** `{}` empties the field */
  packageUnitNames?: LocalizedNames
  /** `{}` empties the field */
  measurementUnitNames?: LocalizedNames
  /** `null` empties the field */
  amountPerPackage?: number | null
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
  fill.packageUnitNames =
    packageUnit !== undefined ? unitNames(packageUnit) : {}
  if (opts.consumable) {
    fill.measurementUnitNames =
      measurementUnit !== undefined ? unitNames(measurementUnit) : {}
    fill.amountPerPackage = amountPerPackage ?? null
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
