// The built-in table of common units (design
// docs/features/items/2026-11-28-catalog-name-i18n-design.md, decision D20 and
// Appendix A). One table serves both unit fields of an item: the package unit
// and the measurement unit.
//
// - Where English has a real word, the row keeps it (瓶 bottle, 片 slice).
// - Every other TW measure word maps to EN "piece" (19 rows), 串 and 把 both
//   map to EN "bunch", 雙 and 副 to "pair", 組 and 套 to "set", 捲 and 卷 to
//   "roll". So 28 rows share an EN name with another row.
//   Their keys tell them apart: the pinyin of the TW word (`piece-ke` is 顆).
//   支 and 隻 are both zhī, so their keys add `stick` and `animal`.
// - The one-time fill never fills a TW unit name from a shared EN name,
//   because there is no single right answer. 32 rows have an EN name of their
//   own. units.test.ts pins both counts. (Until 2026-12-19: 44 rows, 16 and
//   28; the one-time fill keeps that list, `FILL_UNITS`.)
// - Two TW names have two rows each: 把 (bunch, piece) and 罐 (can, jar).
//   Their keys are the EN words. The Missing names page proposes both EN
//   names for such a TW unit, and the person picks one.
// - "catty (600 g)" and "tael (37.5 g)" keep the size in the EN name, so an
//   EN user knows how much it is.
// - `pack` / 包 is the unit shown when an item has none (DEFAULT_PACKAGE_UNIT).

import type { LocalizedNames } from '@/types'

export type UnitGroup =
  | 'container'
  | 'group'
  | 'weight'
  | 'volume'
  | 'length'
  | 'measure'
  | 'piece'

export interface TemplateUnit {
  key: string
  group: UnitGroup
  // Every row has both names (decision D9).
  names: Required<LocalizedNames>
  /**
   * Other EN words for the same unit. The unit suggestions find a row by
   * them, and the Missing names page proposes the row's TW name for them.
   * The row's own EN name stays the one the app writes. No row uses it
   * now: "jar", the only alias (owner answer on #693, 2026-12-19), became a
   * row of its own on 2026-12-31. The feature stays for a later alias
   * (owner decision, 2026-12-31).
   */
  aliases?: { en?: readonly string[] }
}

export const templateUnits = [
  { key: 'pack', group: 'container', names: { en: 'pack', tw: '包' } },
  { key: 'bag', group: 'container', names: { en: 'bag', tw: '袋' } },
  { key: 'bottle', group: 'container', names: { en: 'bottle', tw: '瓶' } },
  { key: 'can', group: 'container', names: { en: 'can', tw: '罐' } },
  // Owner request of 2026-12-31: "jar" is a unit of its own. Until then it
  // was an EN alias of the can row (owner answer on #693, 2026-12-19). 罐 is
  // now the TW name of two rows: the Missing names page proposes both EN
  // names for a household unit 罐, and the person picks one. The one-time
  // fill does not know this row: it keeps its frozen copy (`FILL_UNITS`).
  { key: 'jar', group: 'container', names: { en: 'jar', tw: '罐' } },
  { key: 'box', group: 'container', names: { en: 'box', tw: '盒' } },
  { key: 'case', group: 'container', names: { en: 'case', tw: '箱' } },
  { key: 'tub', group: 'container', names: { en: 'tub', tw: '桶' } },
  { key: 'cup', group: 'container', names: { en: 'cup', tw: '杯' } },
  { key: 'bowl', group: 'container', names: { en: 'bowl', tw: '碗' } },
  { key: 'tray', group: 'container', names: { en: 'tray', tw: '盤' } },
  { key: 'basket', group: 'container', names: { en: 'basket', tw: '籃' } },
  { key: 'bunch-chuan', group: 'group', names: { en: 'bunch', tw: '串' } },
  { key: 'bunch-ba', group: 'group', names: { en: 'bunch', tw: '把' } },
  { key: 'set', group: 'group', names: { en: 'set', tw: '組' } },
  { key: 'dozen', group: 'group', names: { en: 'dozen', tw: '打' } },
  { key: 'roll', group: 'group', names: { en: 'roll', tw: '捲' } },
  { key: 'g', group: 'weight', names: { en: 'g', tw: '公克' } },
  { key: 'kg', group: 'weight', names: { en: 'kg', tw: '公斤' } },
  { key: 'catty', group: 'weight', names: { en: 'catty (600 g)', tw: '台斤' } },
  { key: 'tael', group: 'weight', names: { en: 'tael (37.5 g)', tw: '兩' } },
  { key: 'ml', group: 'volume', names: { en: 'mL', tw: '毫升' } },
  { key: 'l', group: 'volume', names: { en: 'L', tw: '公升' } },
  { key: 'tsp', group: 'volume', names: { en: 'tsp', tw: '茶匙' } },
  { key: 'tbsp', group: 'volume', names: { en: 'tbsp', tw: '湯匙' } },
  { key: 'slice', group: 'measure', names: { en: 'slice', tw: '片' } },
  { key: 'sheet', group: 'measure', names: { en: 'sheet', tw: '張' } },
  { key: 'tablet', group: 'measure', names: { en: 'tablet', tw: '錠' } },
  { key: 'capsule', group: 'measure', names: { en: 'capsule', tw: '膠囊' } },
  { key: 'clove', group: 'measure', names: { en: 'clove', tw: '瓣' } },
  { key: 'serving', group: 'measure', names: { en: 'serving', tw: '份' } },
  { key: 'piece-ge', group: 'piece', names: { en: 'piece', tw: '個' } },
  { key: 'piece-ke', group: 'piece', names: { en: 'piece', tw: '顆' } },
  { key: 'piece-li', group: 'piece', names: { en: 'piece', tw: '粒' } },
  { key: 'piece-gen', group: 'piece', names: { en: 'piece', tw: '根' } },
  { key: 'piece-zhi-stick', group: 'piece', names: { en: 'piece', tw: '支' } },
  { key: 'piece-tiao', group: 'piece', names: { en: 'piece', tw: '條' } },
  { key: 'piece-kuai', group: 'piece', names: { en: 'piece', tw: '塊' } },
  { key: 'piece-zhi-animal', group: 'piece', names: { en: 'piece', tw: '隻' } },
  { key: 'piece-wei', group: 'piece', names: { en: 'piece', tw: '尾' } },
  { key: 'piece-duo', group: 'piece', names: { en: 'piece', tw: '朵' } },
  { key: 'piece-qiu', group: 'piece', names: { en: 'piece', tw: '球' } },
  { key: 'piece-mei', group: 'piece', names: { en: 'piece', tw: '枚' } },
  { key: 'piece-duan', group: 'piece', names: { en: 'piece', tw: '段' } },
  { key: 'piece-sou', group: 'piece', names: { en: 'piece', tw: '艘' } },

  // Added 2026-12-19 (catalog templates plan PR T1b, emergency batch; owner
  // request: "add as many units as possible"). The one-time fill does not use
  // these: it keeps its frozen copy of the 44 rows above (`FILL_UNITS`).
  { key: 'pair-shuang', group: 'group', names: { en: 'pair', tw: '雙' } },
  { key: 'pair-fu', group: 'group', names: { en: 'pair', tw: '副' } },
  { key: 'set-tao', group: 'group', names: { en: 'set', tw: '套' } },
  { key: 'roll-juan', group: 'group', names: { en: 'roll', tw: '卷' } },
  { key: 'lb', group: 'weight', names: { en: 'lb', tw: '磅' } },
  { key: 'oz', group: 'weight', names: { en: 'oz', tw: '盎司' } },
  { key: 'cm', group: 'length', names: { en: 'cm', tw: '公分' } },
  { key: 'm', group: 'length', names: { en: 'm', tw: '公尺' } },
  { key: 'drop', group: 'measure', names: { en: 'drop', tw: '滴' } },
  { key: 'piece-jian', group: 'piece', names: { en: 'piece', tw: '件' } },
  { key: 'piece-tai', group: 'piece', names: { en: 'piece', tw: '台' } },
  { key: 'piece-ding', group: 'piece', names: { en: 'piece', tw: '頂' } },
  { key: 'piece-ben', group: 'piece', names: { en: 'piece', tw: '本' } },
  { key: 'piece-zhan', group: 'piece', names: { en: 'piece', tw: '盞' } },
  // A tool with a handle: 菜刀, 剪刀 (owner review of #701, 2026-12-23). The
  // TW word is the same as `bunch-ba` (一把菠菜), so the Missing names page
  // proposes both "bunch" and "piece" for a household unit 把 (since
  // 2026-12-31; before, it proposed none).
  { key: 'piece-ba', group: 'piece', names: { en: 'piece', tw: '把' } },
] as const satisfies readonly TemplateUnit[]

// The union of the keys, so a typo in a template item's unit fails `tsc`.
export type UnitKey = (typeof templateUnits)[number]['key']
