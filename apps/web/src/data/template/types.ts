// The template v2 data format (catalog templates design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// section 6.2; emergency supplies addendum, section 4.7).
//
// Types only. This file has no data, so any module may import it: a type
// import is erased from the bundle. The data itself (`items/`, `vendors.ts`,
// `emergencySources.ts`) loads on demand through `loadTemplate()`
// (`lib/templateLoader.ts`). Only the tags (`tags.ts`) are small enough to
// stay in the main bundle.

import type { ExpirationMode, LocalizedNames, TagColor } from '@/types'
import type { UnitKey } from '../units'
import type { TemplateTagIcon } from './tagIcons'
import type { TemplateTagKey } from './tags'

export type { TemplateTagKey } from './tags'

export interface TemplateTagType {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  color: TagColor
}

export interface TemplateTag {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  typeKey: string
  parentKey?: string
  /**
   * A fixed icon for a built-in category (owner answer Q51). Data only for
   * now: no screen shows it yet, and a household tag has no icon field.
   */
  icon?: TemplateTagIcon
}

/** What kind of store a template store is (design 6.6.1, the first column). */
export type StoreKind =
  | 'supermarket'
  | 'hypermarket'
  | 'warehouse'
  | 'convenience'
  | 'drugstore'
  | 'home-goods'
  | 'bakery'
  | 'food-maker'
  | 'online'
  /** Sports and outdoor gear: camping, hiking (added for DECATHLON, 2026-12-19) */
  | 'sports-outdoor'
  /** Pet stores (owner review of #700). The key of the vendor categories design */
  | 'pet'
  /** Baby and mother stores (owner review of #700). The key of the vendor categories design */
  | 'baby'
  /**
   * Pharmacies: a pharmacist sells medicines (指示藥) there (medicine, drinks
   * and kitchen batch, 2026-12-23). The key of the vendor categories design
   */
  | 'pharmacy'
  /**
   * Hardware and DIY stores (stationery and home tools batch, 2026-12-24).
   * The key of the vendor categories design
   */
  | 'hardware'
  /**
   * Bookstores and stationery stores (owner review of #703, round 1). The
   * key of the vendor categories design
   */
  | 'bookstore'

/** The vendor link kinds of `@p1i/types` (`VENDOR_LINK_KINDS`). No template store has a `map` link (a chain has no single address); it is here for type safety (plan PR V2a). */
export type VendorLinkKind = 'website' | 'online-shop' | 'store-list' | 'map'

export interface TemplateVendor {
  key: string
  /** Both names of the row (decision D9). A store name as the brand writes it. */
  names: Required<LocalizedNames>
  kind: StoreKind
  /** Written to `Vendor.links`. Every link has a kind. Official pages only. */
  links: { url: string; kind: VendorLinkKind }[]
}

/**
 * Which kind of store sells an item, for "Pick your stores" (design 6.2):
 * `food` → supermarket, hypermarket, warehouse; `personal-care` → drugstore,
 * pharmacy, supermarket, hypermarket, warehouse;
 * `household` → supermarket, hypermarket, home-goods, drugstore, pharmacy,
 * warehouse; `ready-meal` →
 * convenience; `bread` → bakery, supermarket; `outdoor` (camping and
 * emergency gear) → sports-outdoor, home-goods, hypermarket; `worship` (線香,
 * 金紙) → supermarket, hypermarket; `pet` (pet food, litter, pads) → pet,
 * supermarket, hypermarket, warehouse; `baby` (baby and kids goods) → baby,
 * drugstore, pharmacy, supermarket, hypermarket, warehouse; `medicine`
 * (處方藥, 指示藥 and 甲類成藥: a pharmacist sells them) → pharmacy;
 * `otc-medicine` (乙類成藥 only) → pharmacy, drugstore, supermarket,
 * hypermarket, convenience; `special-food` (口服電解液) → pharmacy, drugstore; `no-store` (桶裝瓦斯) → none;
 * `stationery` (pens, tape, paper, desk tools) → bookstore, supermarket,
 * hypermarket, home-goods, drugstore, warehouse; `hardware` (hand tools and
 * repair supplies) → hardware, home-goods, hypermarket; `electrical` (bulbs,
 * cords, batteries) → the `household` stores plus hardware.
 */
export type ShoppingKind =
  | 'food'
  | 'personal-care'
  | 'household'
  | 'ready-meal'
  | 'bread'
  | 'outdoor'
  /** 線香, 金紙 (owner review of #697, 2026-12-19) */
  | 'worship'
  /** Pet food and pet care goods (baby, kids and pets batch, 2026-12-21) */
  | 'pet'
  /** Baby and kids goods (owner review of #700, 2026-12-22) */
  | 'baby'
  /** Medicines a pharmacist sells (medicine, drinks and kitchen batch, 2026-12-23) */
  | 'medicine'
  /**
   * 乙類成藥 only: medicines that general shops may sell too (owner review
   * of #701, rounds 1 and 2). A 甲類成藥 needs a pharmacist: `medicine`. The
   * key says "otc" but the kind holds 乙類 only
   */
  | 'otc-medicine'
  /**
   * 特殊營養食品 such as 口服電解液: pharmacies and drugstores only (owner
   * review of #701, round 2)
   */
  | 'special-food'
  /** Sold by no store kind of the template, e.g. 桶裝瓦斯 (owner review of #701) */
  | 'no-store'
  /** Pens, tape, paper and desk tools (stationery and home tools batch, 2026-12-24) */
  | 'stationery'
  /** Hand tools and repair supplies (stationery and home tools batch, 2026-12-24) */
  | 'hardware'
  /**
   * Light bulbs, cords and batteries: the `household` stores plus hardware
   * stores (owner review of #703, round 1)
   */
  | 'electrical'

/**
 * One nutrient amount on an item (design 10.3.5): the raw amount AS SOLD and
 * the page that shows it. The app only SUGGESTS a link from it. A content
 * test fails on an entry with no `https` source. Phase 1 code ignores it.
 */
export interface TemplateNutrientAmount {
  /** Per 100 g or 100 mL as sold (`basis`) */
  amount?: number
  unit?: 'g' | 'mg' | 'µg'
  basis?: '100g' | '100mL'
  /** For a rule that is a food category, not a number */
  inCategory?: boolean
  /** The TFDA or FDC page (https) */
  source: string
}

/** The two emergency packs (addendum 4.3). */
export type EmergencyPack = 'go-bag' | 'home-stockpile'

/** Rows that only some households need (addendum 3.9, Q36). */
export type CareGroup = 'baby' | 'older-adult' | 'pet' | 'period'

/** The sources of the emergency list (addendum section 2). */
export type EmergencySourceKey =
  | 'mnd'
  | 'mnd-en'
  | 'nfa'
  | 'nfa-news'
  | 'kuma-news'
  | 'ready-gov'

export interface EmergencyPackAmount {
  /** From a source; absent = the "1 package per person" rule (Q34). */
  perPerson?: number
  perPersonPerDay?: number
  /** The unit of the number: packages, or the measurement unit. */
  in: 'package' | 'measurement'
}

/** An emergency row's pack data (addendum 4.7). */
export interface TemplateEmergency {
  packs: Partial<Record<EmergencyPack, EmergencyPackAmount>>
  care?: CareGroup
  /** At least one. A test fails on an entry with none. */
  sources: EmergencySourceKey[]
}

export interface EmergencySource {
  names: Required<LocalizedNames>
  url: string
  /** The day the source was read */
  read: string
}

export interface TemplateItem {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  /**
   * The item's description, in both languages, plain text (owner decision
   * 2026-12-19, design 6.3.1). A general entry of an official list (罐頭,
   * 處方藥) keeps a description that asks the person to replace it with the
   * real product they buy, with examples. "Add from template" writes the
   * app language's text to the new item's `description`.
   */
  description?: Required<LocalizedNames>
  /** A typo here fails `tsc`: the type is the union of the tag keys. */
  tagKeys: TemplateTagKey[]
  /** A key of the unit table (`units.ts`), not a name. */
  packageUnit?: UnitKey
  measurementUnit?: UnitKey
  /** How many measurement units one package holds, e.g. 936 (mL a bottle). */
  amountPerPackage?: number
  /**
   * The unit the item is counted and consumed in (decision D21). Stored on
   * every item, never guessed: 75% alcohol has a measurement unit and is
   * still consumed by the package.
   */
  targetUnit: 'package' | 'measurement'
  /** How much one "consume" takes, in `targetUnit`. */
  consumeAmount: number
  /** Which kind of store sells it ("Pick your stores", design 6.2). */
  shopping: ShoppingKind
  /** https links under the rules of design 5.2. Written to `Item.links`. */
  links?: { url: string; kind?: string }[]
  /** Store keys that always apply, for example Costco for a bulk pack. */
  fixedVendorKeys?: string[]
  /**
   * Phase 3: per built-in nutrient key, the raw amount and its source
   * (design 10.3.5). A content test checks each key and source.
   */
  nutrients?: Partial<Record<string, TemplateNutrientAmount>>
  /** Absent = consumable (the `isConsumable` rule). Tools are `false`. */
  consumable?: boolean
  expirationMode?: ExpirationMode
  /**
   * Days before the date to warn. Only when the template has a sourced value
   * for that item (owner answers Q35 and Q63: no fixed 90 days).
   */
  expirationThreshold?: number
  /** Only emergency rows (addendum 4.7). */
  emergency?: TemplateEmergency
}
