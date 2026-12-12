// The pure part of `rename-template-vendors.ts` (catalog templates plan PR
// T1a, owner decision 2026-12-12, option B): which vendor rows of ONE
// household get the official store names, and what an undo restores.
//
// The rule:
// - A row's candidates are its stored names (each language) and its mirror
//   `name`. Each is compared after trim and lower-case (`renameKey`).
// - A row matches a store when ANY candidate is one of that store's
//   spellings. The spellings include the official names themselves.
// - No store matches: the row is skipped ("no-match").
// - Two or more stores match (for example EN "Poya", TW "康是美"): the row
//   is skipped ("two-stores"). Nobody can tell which one was meant.
// - One store matches: each language whose value is one of that store's
//   spellings, or is empty, gets the official name. A language holding
//   anything else is NEVER changed (the person wrote it on purpose).
// - The mirror `name` is written with the names: `mirrorName` (EN first,
//   else TW), the same rule every server writer uses.
// - A row already exactly official is skipped ("already-official").
//
// No database here: the script reads and writes, this file decides.
import {
  type LocalizedNames,
  mirrorName,
  NAME_LANGUAGES,
  normaliseNames,
} from '@p1i/types'

export interface OfficialStore {
  /** The template store key (`apps/web/src/data/template/vendors.ts`) */
  key: string
  names: { en: string; tw: string }
  /** Old or hand-typed spellings, besides the official names */
  spellings: readonly string[]
}

// The map the owner reviewed in PR #619 (2026-12-12), plus 統一超商 and 小七
// for 7-ELEVEN (owner answer), plus the combined "EN TW" spellings the
// owner's first production run skipped as no-match (2026-12-12): one field
// holds both names, for example "Poya 寶雅". That added three stores (MUJI,
// DAISO, Uni-PROSPERiTY) that only have a combined spelling here. Stores
// v2 dropped (家樂福, 大潤發, Watsons, city'super, Jasons) are not here:
// 家樂福 became two stores, so there is no one official name to rename to.
// A combined name with a branch note, such as "Family Mart 全家（天和鮮物）",
// is not here either (the owner renamed that row by hand).
export const VENDOR_RENAME_MAP: readonly OfficialStore[] = [
  {
    key: 'px-mart',
    names: { en: 'PX Mart', tw: '全聯福利中心' },
    spellings: ['px mart', 'pxmart', '全聯', '全聯福利中心', 'px mart 全聯'],
  },
  {
    key: 'costco',
    names: { en: 'Costco', tw: '好市多' },
    spellings: ['costco', '好市多', 'costco 好市多'],
  },
  {
    key: 'simple-mart',
    names: { en: 'Simple Mart', tw: '美廉社' },
    spellings: ['simple mart', 'simplemart', '美廉社', 'simple mart 美廉社'],
  },
  {
    key: 'i-mei',
    names: { en: 'I-Mei', tw: '義美' },
    spellings: [
      'i-mei',
      'i-mei food',
      'imei',
      '義美',
      '義美食品',
      'i-mei food 義美食品',
    ],
  },
  {
    key: 'lopia',
    names: { en: 'LOPIA', tw: 'LOPIA' },
    spellings: ['lopia'],
  },
  {
    key: 'uni-prosperity',
    names: { en: 'Uni-PROSPERiTY', tw: '樂家康' },
    spellings: ['uni-prosperity 樂家康'],
  },
  {
    key: 'mia-cbon',
    names: { en: "Mia C'bon", tw: "Mia C'bon" },
    spellings: ["mia c'bon", 'mia c’bon', 'miacbon'],
  },
  {
    key: 'poya',
    names: { en: 'POYA', tw: '寶雅' },
    spellings: ['poya', '寶雅', 'poya 寶雅'],
  },
  {
    key: 'nitori',
    names: { en: 'NITORI', tw: '宜得利家居' },
    spellings: ['nitori', '宜得利', '宜得利家居', 'nitori 宜得利家居'],
  },
  {
    key: 'ikea',
    names: { en: 'IKEA', tw: 'IKEA宜家家居' },
    spellings: ['ikea', '宜家', '宜家家居', 'ikea宜家家居', 'ikea 宜家家居'],
  },
  {
    key: 'muji',
    names: { en: 'MUJI', tw: '無印良品' },
    spellings: ['muji 無印良品'],
  },
  {
    key: 'daiso',
    names: { en: 'DAISO', tw: '大創百貨' },
    spellings: ['daiso 大創'],
  },
  {
    // Owner answer on #623: the production row holds it in names.en
    key: 'mr-mark',
    names: { en: 'Mr. Mark', tw: '馬可先生' },
    spellings: ['馬可先生烘焙坊'],
  },
  {
    key: 'cosmed',
    names: { en: 'COSMED', tw: '康是美' },
    spellings: ['cosmed', '康是美', 'cosmed 康是美'],
  },
  {
    key: 'family-mart',
    names: { en: 'FamilyMart', tw: '全家便利商店' },
    spellings: ['familymart', 'family mart', '全家', '全家便利商店'],
  },
  {
    key: '7-eleven',
    names: { en: '7-ELEVEN', tw: '統一超商 7-ELEVEN' },
    spellings: [
      '7-eleven',
      '7-11',
      '7 eleven',
      '統一超商 7-eleven',
      '統一超商',
      '小七',
    ],
  },
  {
    key: 'momo',
    names: { en: 'momo', tw: 'momo購物網' },
    spellings: ['momo', 'momo 商城', 'momo購物', 'momo購物網'],
  },
  {
    key: 'pchome',
    names: { en: 'PChome 24h', tw: 'PChome 24h購物' },
    spellings: [
      'pchome',
      'pchome 24h',
      'pchome24h',
      'pchome 線上購物',
      'pchome 24h購物',
    ],
  },
  {
    key: 'fengkang',
    names: { en: 'Funcom Supermarket', tw: '楓康超市' },
    spellings: ['楓康', '楓康超市', 'funcom', 'funcom supermarket'],
  },
]

/** The compare key of one name: trimmed, lower-case. */
export function renameKey(text: string): string {
  return text.trim().toLowerCase()
}

function spellingsOf(store: OfficialStore): Set<string> {
  return new Set(
    [store.names.en, store.names.tw, ...store.spellings].map(renameKey),
  )
}

/** One vendor row as the database holds it */
export interface VendorRow {
  id: string
  name: string
  names: unknown
}

export interface NameState {
  name: string
  names: LocalizedNames
}

export type RenamePlan =
  | {
      kind: 'rename'
      id: string
      store: string
      old: NameState
      new: NameState
    }
  | {
      kind: 'skip'
      id: string
      reason: 'no-match' | 'two-stores' | 'already-official'
      current: NameState
      stores?: string[]
    }

function namesOf(value: unknown): LocalizedNames {
  return value !== null && typeof value === 'object'
    ? normaliseNames(value as Record<string, unknown>)
    : {}
}

function sameNames(a: LocalizedNames, b: LocalizedNames): boolean {
  return NAME_LANGUAGES.every((lang) => a[lang] === b[lang])
}

/** What happens to one row (see the rule at the top of this file). */
export function planVendorRename(
  row: VendorRow,
  map: readonly OfficialStore[] = VENDOR_RENAME_MAP,
): RenamePlan {
  const names = namesOf(row.names)
  const current: NameState = { name: row.name, names }
  const candidates = [
    ...NAME_LANGUAGES.map((lang) => names[lang]),
    row.name,
  ].filter((value): value is string => !!value && value.trim() !== '')
  const keys = new Set(candidates.map(renameKey))
  const stores = map.filter((store) =>
    [...spellingsOf(store)].some((spelling) => keys.has(spelling)),
  )
  if (stores.length === 0) {
    return { kind: 'skip', id: row.id, reason: 'no-match', current }
  }
  if (stores.length > 1) {
    return {
      kind: 'skip',
      id: row.id,
      reason: 'two-stores',
      current,
      stores: stores.map((store) => store.key),
    }
  }
  const [store] = stores as [OfficialStore]
  const spellings = spellingsOf(store)
  const next: LocalizedNames = {}
  for (const lang of NAME_LANGUAGES) {
    const value = names[lang]
    next[lang] =
      value === undefined || spellings.has(renameKey(value))
        ? store.names[lang]
        : value
  }
  const nextName = mirrorName(next)
  if (sameNames(next, names) && nextName === row.name) {
    return { kind: 'skip', id: row.id, reason: 'already-official', current }
  }
  return {
    kind: 'rename',
    id: row.id,
    store: store.key,
    old: current,
    new: { name: nextName, names: next },
  }
}

/** One line of the undo file: what the script wrote, and what was there */
export interface UndoEntry {
  id: string
  old: NameState
  new: NameState
}

/**
 * Whether an undo may restore one row: only while the row still holds
 * exactly what the script wrote. A row someone renamed since is left alone.
 */
export function planUndo(
  entry: UndoEntry,
  row: VendorRow | undefined,
): 'restore' | 'gone' | 'changed-since' {
  if (!row) return 'gone'
  const names = namesOf(row.names)
  return sameNames(names, entry.new.names) && row.name === entry.new.name
    ? 'restore'
    : 'changed-since'
}

export type Command =
  | { mode: 'dry-run' | 'apply'; householdId: string }
  | { mode: 'undo'; householdId: string; file: string }

export const USAGE = [
  'Usage:',
  '  pnpm --filter server rename:vendors <householdId>             # dry run: print the plan, write nothing',
  '  pnpm --filter server rename:vendors <householdId> --apply     # write the plan in one transaction',
  '  pnpm --filter server rename:vendors <householdId> --undo <file>',
  'The database URL comes from VENDOR_RENAME_DATABASE_URL (never from .env).',
].join('\n')

/** The command line. Anything unexpected throws the usage. */
export function parseCommand(args: readonly string[]): Command {
  const [householdId, ...rest] = args
  if (!householdId || householdId.startsWith('-')) throw new Error(USAGE)
  if (rest.length === 0) return { mode: 'dry-run', householdId }
  if (rest.length === 1 && rest[0] === '--apply') {
    return { mode: 'apply', householdId }
  }
  if (rest.length === 2 && rest[0] === '--undo' && rest[1]) {
    return { mode: 'undo', householdId, file: rest[1] }
  }
  throw new Error(USAGE)
}
