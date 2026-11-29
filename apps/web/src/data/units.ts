// The built-in table of common units (design
// docs/features/items/2026-11-28-catalog-name-i18n-design.md, decision D20 and
// Appendix A). One table serves both unit fields of an item: the package unit
// and the measurement unit.
//
// - Where English has a real word, the row keeps it (瓶 bottle, 片 slice).
// - Every other TW measure word maps to EN "piece" (14 rows), and 串 and 把
//   both map to EN "bunch". So 16 rows share an EN name with another row.
//   Their keys tell them apart: the pinyin of the TW word (`piece-ke` is 顆).
//   支 and 隻 are both zhī, so their keys add `stick` and `animal`.
// - The one-time fill never fills a TW unit name from a shared EN name,
//   because there is no single right answer. 28 rows have an EN name of their
//   own. units.test.ts pins both counts.
// - "catty (600 g)" and "tael (37.5 g)" keep the size in the EN name, so an
//   EN user knows how much it is.
// - `pack` / 包 is the unit shown when an item has none (DEFAULT_PACKAGE_UNIT).

import type { LocalizedNames } from '@/types'

export type UnitGroup =
  | 'container'
  | 'group'
  | 'weight'
  | 'volume'
  | 'measure'
  | 'piece'

export interface TemplateUnit {
  key: string
  group: UnitGroup
  // Every row has both names (decision D9).
  names: Required<LocalizedNames>
}

export const templateUnits = [
  { key: 'pack', group: 'container', names: { en: 'pack', tw: '包' } },
  { key: 'bag', group: 'container', names: { en: 'bag', tw: '袋' } },
  { key: 'bottle', group: 'container', names: { en: 'bottle', tw: '瓶' } },
  { key: 'can', group: 'container', names: { en: 'can', tw: '罐' } },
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
] as const satisfies readonly TemplateUnit[]

// The union of the keys, so a typo in a template item's unit fails `tsc`.
export type UnitKey = (typeof templateUnits)[number]['key']
