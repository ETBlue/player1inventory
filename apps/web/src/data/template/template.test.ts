import { icons } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { SHOPPING_STORE_KINDS } from '@/lib/addFromTemplate'
import { templateMatchKey } from '@/lib/templateMatch'
import {
  BUILT_IN_NUTRIENTS,
  checkLinks,
  linkHost,
  NAME_LANGUAGES,
} from '@/types'
import { templateUnits } from '../units'
import {
  emergencySources,
  TEMPLATE_TAG_ICONS,
  templateItems,
  templateTags,
  templateTagTypes,
  templateVendors,
} from '.'
import { stationeryToolItems } from './items/stationeryTools'

// The template data: v1 (design docs/features/items/2026-11-28-catalog-name-i18n-design.md,
// *The template data*, decisions D19 to D27, appendices B to D) and the v2
// content rules (catalog templates design
// docs/global/catalog-templates/2026-12-10-catalog-templates-design.md,
// sections 6.2, 6.3, 6.6 and 10.3; emergency supplies addendum 4.7; plan PR
// T1a, tasks T1a.4 and T1a.7). Since 2026-12-14 the template may change or
// remove any row (design 6.3, the content guideline). The one-time name fill
// keeps its own frozen copy, checked in `lib/catalogNameFill.test.ts`.

const kinds = {
  tagTypes: templateTagTypes,
  tags: templateTags,
  items: templateItems,
  vendors: templateVendors,
} as const

function duplicates(values: readonly string[]): string[] {
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const value of values) {
    if (seen.has(value)) repeated.add(value)
    seen.add(value)
  }
  return [...repeated]
}

describe('template data', () => {
  it('has 2 tag types, 42 tags, 788 items and 59 stores', () => {
    expect(templateTagTypes).toHaveLength(2)
    expect(templateTags).toHaveLength(42)
    expect(templateItems).toHaveLength(788)
    expect(templateVendors).toHaveLength(59)
  })

  it('gives every row both names, not blank', () => {
    const rows = [
      ...Object.values(kinds).flat(),
      ...Object.values(emergencySources),
    ]
    const blank = rows.flatMap((row) =>
      NAME_LANGUAGES.filter((lang) => row.names[lang].trim() === '').map(
        (lang) => `${JSON.stringify(row.names)} ${lang}`,
      ),
    )
    expect(blank).toEqual([])
  })

  for (const [kind, rows] of Object.entries(kinds)) {
    it(`has unique keys among the ${kind}`, () => {
      expect(duplicates(rows.map((row) => row.key))).toEqual([])
    })

    // The one-time fill matches whole names. Two rows of one kind with the same
    // name in one language would make that match ambiguous.
    for (const lang of NAME_LANGUAGES) {
      it(`has no two ${kind} with the same ${lang} name (case-insensitive)`, () => {
        const names = rows.map((row) => row.names[lang].trim().toLowerCase())
        expect(duplicates(names)).toEqual([])
      })
    }
  }

  // Design 6.4: "Add from template" and "Missing names" match a household row
  // to a template row by `templateMatchKey` of ANY name, in ANY language. Two
  // items that share a key in any pair of names (EN of one, TW of the other
  // too) would match one household row to both. Plan PR T1b (義美 names).
  it('has no two items that share a match key in any of their names', () => {
    const owners = new Map<string, string>()
    const shared: string[] = []
    for (const item of templateItems) {
      const keys = new Set(
        NAME_LANGUAGES.map((lang) => templateMatchKey(item.names[lang])),
      )
      for (const key of keys) {
        const owner = owners.get(key)
        if (owner !== undefined) shared.push(`${key}: ${owner}, ${item.key}`)
        else owners.set(key, item.key)
      }
    }
    expect(shared).toEqual([])
  })

  // An item named like a tag, a tag type or a store reads as that row in a
  // list and a search. Plan PR T1b.
  it('gives no item the name of a tag, a tag type or a store', () => {
    const others = new Set(
      [...templateTagTypes, ...templateTags, ...templateVendors].flatMap(
        (row) =>
          NAME_LANGUAGES.map((lang) => templateMatchKey(row.names[lang])),
      ),
    )
    const clashes = templateItems.flatMap((item) =>
      NAME_LANGUAGES.filter((lang) =>
        others.has(templateMatchKey(item.names[lang])),
      ).map((lang) => `${item.key} ${lang}`),
    )
    expect(clashes).toEqual([])
  })

  it('names a real tag in every tagKeys entry', () => {
    const tagKeys = new Set(templateTags.map((tag) => tag.key))
    const missing = templateItems.flatMap((item) =>
      item.tagKeys
        .filter((key) => !tagKeys.has(key))
        .map((key) => `${item.key} → ${key}`),
    )
    expect(missing).toEqual([])
  })

  // Types cannot check parentKey: it points into the same array it is typed from.
  it('names a real tag in every parentKey and a real tag type in every typeKey', () => {
    const tagKeys = new Set(templateTags.map((tag) => tag.key))
    const typeKeys = new Set(templateTagTypes.map((type) => type.key))
    const missing = templateTags.flatMap((tag) => [
      ...(typeKeys.has(tag.typeKey)
        ? []
        : [`${tag.key} typeKey ${tag.typeKey}`]),
      ...(tag.parentKey !== undefined && !tagKeys.has(tag.parentKey)
        ? [`${tag.key} parentKey ${tag.parentKey}`]
        : []),
    ])
    expect(missing).toEqual([])
  })

  it('names a unit of the unit table in every unit field', () => {
    const unitKeys = new Set<string>(templateUnits.map((unit) => unit.key))
    const missing = templateItems.flatMap((item) =>
      [item.packageUnit, item.measurementUnit]
        .filter((key): key is NonNullable<typeof key> => key !== undefined)
        .filter((key) => !unitKeys.has(key))
        .map((key) => `${item.key} → ${key}`),
    )
    expect(missing).toEqual([])
  })

  // The rule ItemForm enforces (ItemForm.tsx:422-424): an amount per package and
  // a target in the measurement unit both need a measurement unit.
  it('gives a measurement unit to every item with an amount per package or a measurement target', () => {
    const broken = templateItems
      .filter(
        (item) =>
          (item.amountPerPackage !== undefined ||
            item.targetUnit === 'measurement') &&
          item.measurementUnit === undefined,
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // Onboarding sets a measurement item's target to one package, which is
  // `amountPerPackage` in the measurement unit (decision D25). Without an
  // amount there is no size of one package to use. An amount of 0 is as bad
  // as none: ItemForm treats both as missing (`!amountPerPackage`), and
  // onboarding's `?? 1` does not catch 0, so the target would be 0.
  it('gives an amount per package above 0 to every item counted in the measurement unit', () => {
    const broken = templateItems
      .filter(
        (item) =>
          item.targetUnit === 'measurement' &&
          !((item.amountPerPackage ?? 0) > 0),
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  it('gives a consume amount above 0 to every item', () => {
    const broken = templateItems
      .filter((item) => !(item.consumeAmount > 0))
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // Decision D21: 75% alcohol has 500 mL a bottle and is consumed 0.25 bottle
  // at a time. No other item with a measurement unit is consumed by the package.
  it('consumes alcohol-75 by the package, the only such item with a measurement unit', () => {
    const byPackage = templateItems
      .filter(
        (item) =>
          item.measurementUnit !== undefined && item.targetUnit === 'package',
      )
      .map((item) => item.key)
    expect(byPackage).toEqual(['alcohol-75'])
  })
})

// Design 6.6.2 and the owner's rule (design 6.1, Q4, Q17, Q24): stores left
// out. A name (either language, any case) or a link host that matches one of
// these fails. A household may still add such a store itself.
const LEFT_OUT_STORES = [
  { names: ['shopee', '蝦皮'], hosts: ['shopee.tw', 'shopee.com'] },
  { names: ['rt-mart', '大潤發'], hosts: ['rt-mart.com.tw'] },
  { names: ['carrefour', '家樂福'], hosts: ['carrefour.com.tw'] },
  { names: ['wellcome', '頂好'], hosts: [] },
  { names: ['jasons'], hosts: [] },
  { names: ['watsons', '屈臣氏'], hosts: ['watsons.com.tw'] },
  {
    names: ["city'super", 'city super', 'citysuper'],
    hosts: ['citysuper.com.tw'],
  },
  { names: ['croissants de france', '可頌坊'], hosts: [] },
  { names: ['原麥山丘'], hosts: [] },
  { names: ['不二家'], hosts: [] },
  { names: ['胖達人'], hosts: [] },
] as const

// The 14 stores kept from template v1 use the brand's own writing (design
// 6.6.1; owner decision 2026-12-12). This list changed ON PURPOSE from the v1
// names (Poya, Nitori, Cosmed, 7-Eleven, Momo, PChome, Lopia, I-Mei Food
// 義美食品, IKEA): a change here is a decision, not a fix.
const KEPT_STORE_NAMES: Record<string, { en: string; tw: string }> = {
  costco: { en: 'Costco', tw: '好市多' },
  'px-mart': { en: 'PX Mart', tw: '全聯福利中心' },
  'simple-mart': { en: 'Simple Mart', tw: '美廉社' },
  'i-mei': { en: 'I-Mei', tw: '義美' },
  lopia: { en: 'LOPIA', tw: 'LOPIA' },
  'mia-cbon': { en: "Mia C'bon", tw: "Mia C'bon" },
  poya: { en: 'POYA', tw: '寶雅' },
  nitori: { en: 'NITORI', tw: '宜得利家居' },
  ikea: { en: 'IKEA', tw: 'IKEA宜家家居' },
  cosmed: { en: 'COSMED', tw: '康是美' },
  'family-mart': { en: 'FamilyMart', tw: '全家便利商店' },
  '7-eleven': { en: '7-ELEVEN', tw: '統一超商 7-ELEVEN' },
  momo: { en: 'momo', tw: 'momo購物網' },
  pchome: { en: 'PChome 24h', tw: 'PChome 24h購物' },
}

describe('template v2 content rules (T1a.4)', () => {
  // Design guide, Copy Guidelines, *Item names*: the variant goes last, in
  // brackets: full-width in TW (瓶裝水（小）), ASCII with a space in EN
  // (Bottled Water (Small)).
  it('writes the brackets of a variant the right way in each language', () => {
    const broken = templateItems.flatMap((item) => [
      ...(/[()]/.test(item.names.tw) ? [`${item.key} tw: ASCII bracket`] : []),
      ...(/[（）]/.test(item.names.en) ? [`${item.key} en: full-width`] : []),
      ...(/\S\(/.test(item.names.en) ? [`${item.key} en: no space`] : []),
    ])
    expect(broken).toEqual([])
  })

  // Owner review of #693 (2026-12-19): in TW an item usually has its own
  // name, and a general category is never an item. Wet wipes only clean.
  it('uses the names people use, and no category as an item', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of ['營養口糧', '草莓果醬', '保久乳', '老花眼鏡', '麵條']) {
      expect(tw.has(name), name).toBe(true)
    }
    // 防災食品 is many foods: the batch has the real ones
    expect(tw.has('防災食品')).toBe(false)
    for (const name of ['餅乾', '罐頭', '即食飯', '米餅', '調理包']) {
      expect(tw.has(name), name).toBe(true)
    }
    const disinfects = templateItems.filter(
      (item) => /消毒/.test(item.names.tw) && /濕紙巾/.test(item.names.tw),
    )
    expect(disinfects).toEqual([])
  })

  // Owner review of #697 (2026-12-19): 衛生紙 is two items, told apart
  // by their form, and both keep the emergency entry of the older row
  it('has 衛生紙 in two forms, both in the emergency packs', () => {
    const byTw = (tw: string) =>
      templateItems.find((item) => item.names.tw === tw)
    expect(byTw('衛生紙')).toBeUndefined()
    for (const tw of ['衛生紙（抽取式）', '衛生紙（捲筒式）']) {
      expect(byTw(tw)?.emergency?.sources, tw).toEqual(['mnd'])
      // Owner answer 2026-12-19: Household Supplies, not Kitchen Supplies
      expect(byTw(tw)?.tagKeys, tw).toContain('household-supplies')
      expect(byTw(tw)?.tagKeys, tw).not.toContain('kitchen-supplies')
    }
  })

  // Owner answer 2026-12-19 on #697: these print an expiry date worth
  // tracking. No warning days (owner answers Q35 and Q63).
  it('tracks the date of 75% alcohol, batteries and pest control goods', () => {
    for (const key of [
      'alcohol-75',
      'aa-batteries',
      'aaa-batteries',
      'coin-batteries',
      'd-batteries',
      '9v-batteries',
      'insecticide-spray',
      'mosquito-coils',
      'liquid-mosquito-repellent',
      'cockroach-bait',
    ]) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.expirationMode, key).toBe('date')
      expect(item?.expirationThreshold, key).toBeUndefined()
    }
  })

  // The food batch of 2026-12-21: only fresh dairy, eggs, wrappers, yeast
  // and a fresh drink track a printed date. Frozen meat, dry goods and
  // seasonings do not. No warning days (owner answers Q35 and Q63). Owner
  // review of #699: the older fresh food rows track their date too.
  it('tracks the date of fresh food rows only', () => {
    const tracked = [
      'milk',
      'eggs',
      'tofu',
      'dried-tofu',
      'soy-milk',
      'plain-yogurt',
      'herbal-jelly-tea',
      'sweet-rice-cake',
      'yeast',
      'butter',
      'whipping-cream',
      'century-eggs',
      'salted-eggs',
      'tea-eggs',
      'tofu-skin',
      'cheese-slices',
      'shredded-cheese',
      'greek-yogurt',
      'dumpling-wrappers',
      'wonton-wrappers',
      'spring-roll-wrappers',
      'turnip-cake',
      'sour-plum-drink',
      // The baby, kids and pets batch (2026-12-21): baby food, a plain
      // yoghurt drink, and pet food and treats
      'growing-up-milk',
      'rice-cereal',
      'fruit-puree',
      'baby-rice-crackers',
      'drinkable-yogurt-plain',
      'dry-dog-food',
      'dry-cat-food',
      'canned-dog-food',
      'canned-cat-food',
      'cat-food-pouches',
      'lickable-cat-treats',
      'dental-chews',
      // The medicine, drinks and kitchen batch (2026-12-23): fresh milks
      // and 米漿
      'milk-low-fat',
      'soy-milk-unsweetened',
      'goat-milk',
      'rice-peanut-milk',
    ]
    for (const key of tracked) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.expirationMode, key).toBe('date')
      expect(item?.expirationThreshold, key).toBeUndefined()
    }
    for (const key of [
      'ground-pork',
      'peeled-shrimp',
      'chicken-breast',
      'soy-sauce',
      'pasta',
      'uht-milk',
      'dried-mango',
      'cat-litter-tofu',
      'diaper-pants',
      'oat-milk',
      'ground-coffee',
    ]) {
      const item = templateItems.find((row) => row.key === key)
      expect(item, key).toBeDefined()
      expect(item?.expirationMode ?? 'disabled', key).toBe('disabled')
    }
  })

  // Owner review of #699 (2026-12-21): a Baking Supplies tag holds the
  // flours, starches, yeast and baking powder; butter and cream keep
  // Produce too
  it('puts the baking rows under Baking Supplies', () => {
    const baking = templateItems
      .filter((item) => item.tagKeys.includes('baking-supplies'))
      .map((item) => item.key)
    expect([...baking].sort()).toEqual(
      [
        'all-purpose-flour',
        'bread-flour',
        'cake-flour',
        'potato-starch',
        'sweet-potato-starch',
        'cornstarch',
        'yeast',
        'baking-powder',
        'butter',
        'whipping-cream',
      ].sort(),
    )
    const tag = templateTags.find((row) => row.key === 'baking-supplies')
    expect(tag?.parentKey).toBe('food-and-dining')
    expect(tag?.names).toEqual({ en: 'Baking Supplies', tw: '烘焙材料' })
  })

  // Owner answer 2026-12-19 on #697: worship goods are their own item kind,
  // and 小北百貨 sells them
  it('gives incense and joss paper the worship kind and 小北百貨', () => {
    const worship = templateItems
      .filter((item) => item.shopping === 'worship')
      .map((item) => [item.key, item.fixedVendorKeys])
    expect(worship).toEqual([
      ['incense-sticks', ['showba']],
      ['joss-paper', ['showba']],
    ])
  })

  // The baby, kids and pets batch (2026-12-21): pet goods have their own
  // item kind and a Pet Supplies tag, and the two always go together, so a
  // pet row is never offered to drugstores or home-goods stores
  it('gives every pet row the pet kind and the Pet Supplies tag', () => {
    const byKind = templateItems
      .filter((item) => item.shopping === 'pet')
      .map((item) => item.key)
    const byTag = templateItems
      .filter((item) => item.tagKeys.includes('pet-supplies'))
      .map((item) => item.key)
    expect(byKind).toEqual(byTag)
    expect(byKind).toHaveLength(20)
    for (const key of ['pet-food', 'pet-toilet', 'cat-litter-tofu']) {
      expect(byKind, key).toContain(key)
    }
    // Owner review of #700: the older pet rows lost Household Supplies
    const household = templateItems
      .filter((item) => item.shopping === 'pet')
      .filter((item) => item.tagKeys.includes('household-supplies'))
    expect(household).toEqual([])
    const tag = templateTags.find((row) => row.key === 'pet-supplies')
    expect(tag?.parentKey).toBeUndefined()
    expect(tag?.names).toEqual({ en: 'Pet Supplies', tw: '寵物用品' })
  })

  // The baby, kids and pets batch (2026-12-21): a top-level Baby & Kids tag
  // on the new baby rows and on the older baby and kids rows. Owner review
  // of #700: they have the baby item kind too, so baby stores sell them
  it('puts the baby and kids rows under Baby & Kids, with the baby kind', () => {
    const baby = templateItems
      .filter((item) => item.tagKeys.includes('baby-and-kids'))
      .map((item) => item.key)
    const byKind = templateItems
      .filter((item) => item.shopping === 'baby')
      .map((item) => item.key)
    expect(byKind).toEqual(baby)
    expect(baby).toHaveLength(25)
    for (const key of [
      'infant-formula',
      'diapers',
      'kids-toothpaste',
      'diaper-pants',
      'rice-cereal',
    ]) {
      expect(baby, key).toContain(key)
    }
    const tag = templateTags.find((row) => row.key === 'baby-and-kids')
    expect(tag?.parentKey).toBeUndefined()
    expect(tag?.names).toEqual({ en: 'Baby & Kids', tw: '嬰幼兒用品' })
  })

  // Owner (2026-12-21): snacks are nuts and natural or healthy items
  // (design 6.3.1 rule 2). These were left out on purpose: fried, salted
  // or sugary snacks, and processed meat. Owner review of #700: the
  // unsweetened and unseasoned forms are in, in brackets, and 杏仁小魚 too;
  // the plain names (usually sugared or seasoned) stay out.
  it('leaves out sugary, salted and fried snacks', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of [
      '洋芋片',
      '爆米花',
      '蔓越莓乾',
      '藍莓乾',
      '香蕉乾',
      '葵瓜子',
      // Owner review of #700, round 3: no sunflower seeds at all
      '葵瓜子（無調味）',
      // the older row is now 南瓜子（無調味）
      '南瓜子',
      '牛肉乾',
      '蜜餞',
    ]) {
      expect(tw.has(name), name).toBe(false)
    }
    for (const name of [
      '芒果乾',
      '無花果乾',
      '蔓越莓乾（無加糖）',
      '藍莓乾（無加糖）',
      '香蕉乾（無加糖）',
      '南瓜子（無調味）',
      '杏仁小魚',
    ]) {
      expect(tw.has(name), name).toBe(true)
    }
    // the older pumpkin-seeds row keeps its key and gets the new name
    expect(
      templateItems.filter((item) => item.names.tw === '南瓜子（無調味）'),
    ).toEqual([expect.objectContaining({ key: 'pumpkin-seeds' })])
  })

  // Owner review of #700 (2026-12-22): leave out items that are mostly
  // made in China, because of its food safety record
  it('leaves out food that is mostly made in China', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of [
      '甘栗仁',
      '松子',
      '海帶芽',
      // round 3: checked on Taiwan sources
      '枸杞',
      '紅棗',
      // round 4: it is made with 紅棗
      '桂圓紅棗茶',
      // The medicine, drinks and kitchen batch (2026-12-23): almost all
      // 普洱茶 sold in Taiwan comes from China (the batch sources doc)
      '普洱茶',
    ]) {
      expect(tw.has(name), name).toBe(false)
    }
  })

  // Owner review of #700 (2026-12-22): in TW 奶嘴 is also the bottle
  // nipple, so the pacifier is 安撫奶嘴
  it('names the pacifier 安撫奶嘴, apart from 奶瓶奶嘴', () => {
    const byKey = (key: string) =>
      templateItems.find((item) => item.key === key)?.names
    expect(byKey('pacifier')).toEqual({ en: 'Pacifier', tw: '安撫奶嘴' })
    expect(byKey('bottle-nipples')?.tw).toBe('奶瓶奶嘴')
  })

  // Owner review of #700 (2026-12-22): pet stores and baby stores, with the
  // keys of the vendor categories design (docs/features/vendors/)
  it('has the pet stores and the baby stores', () => {
    const byKind = (kind: string) =>
      templateVendors
        .filter((vendor) => vendor.kind === kind)
        .map((vendor) => vendor.names.tw)
    expect(byKind('pet')).toEqual([
      '寵物公園',
      '東森寵物',
      '汪喵星球',
      '寵物主義',
    ])
    expect(byKind('baby')).toEqual(['麗嬰房', '宜兒樂'])
  })

  // The medicine, drinks and kitchen batch (2026-12-23) and the owner's
  // round 1 on #701: under 藥事法 a 處方藥, 指示藥 or 甲類成藥 is sold only
  // where a pharmacist works (the `medicine` kind: pharmacies only). A
  // 乙類成藥 may be sold by general shops too (the `otc-medicine` kind). A
  // row tagged Medicines has one of the two kinds, and only those rows do.
  // Every medicine tracks its printed date, with no warning days (Q35, Q63).
  it('gives every Medicines row a medicine kind and a date', () => {
    const isMedicineKind = (kind: string) =>
      kind === 'medicine' || kind === 'otc-medicine'
    const byKind = templateItems
      .filter((item) => isMedicineKind(item.shopping))
      .map((item) => item.key)
    const byTag = templateItems
      .filter((item) => item.tagKeys.includes('medicines'))
      .map((item) => item.key)
    expect(byKind).toEqual(byTag)
    expect(byKind).toHaveLength(24)
    for (const key of ['cold-medicine', 'eye-drops', 'pain-relievers']) {
      expect(byKind, key).toContain(key)
    }
    for (const item of templateItems) {
      if (!isMedicineKind(item.shopping)) continue
      expect(item.expirationMode, item.key).toBe('date')
      expect(item.expirationThreshold, item.key).toBeUndefined()
    }
  })

  // Owner review of #701, round 1: only the rows a source shows as 乙類成藥
  // go to general shops; every other medicine goes to pharmacies only
  it('sends only 乙類成藥 to supermarkets and convenience stores', () => {
    expect(
      templateItems
        .filter((item) => item.shopping === 'otc-medicine')
        .map((item) => item.names.tw),
    ).toEqual(['痠痛藥膏', '綠油精', '白花油', '曼秀雷敦'])
    // Round 2: 胃藥 (most are 甲類成藥), 正露丸 and 撒隆巴斯 stay at pharmacies
    for (const tw of ['胃藥', '正露丸', '撒隆巴斯']) {
      expect(
        templateItems.find((item) => item.names.tw === tw)?.shopping,
        tw,
      ).toBe('medicine')
    }
    expect(SHOPPING_STORE_KINDS.medicine).toEqual(['pharmacy'])
    expect(SHOPPING_STORE_KINDS['otc-medicine']).toEqual([
      'pharmacy',
      'drugstore',
      'supermarket',
      'hypermarket',
      'convenience',
    ])
  })

  // The key of the vendor categories design (docs/features/vendors/).
  // Owner review of #701, round 1: 康是美, 丁丁, 日藥本舖 and 松本清 have a
  // pharmacist too. 寶雅 has none
  it('has the pharmacies', () => {
    const byKind = (kind: string) =>
      templateVendors
        .filter((vendor) => vendor.kind === kind)
        .map((vendor) => vendor.names.tw)
    expect(byKind('pharmacy')).toEqual([
      '康是美',
      '大樹藥局',
      '杏一',
      '丁丁連鎖藥妝',
      '日藥本舖',
      '松本清',
    ])
    expect(byKind('drugstore')).toEqual(['寶雅'])
  })

  // Owner review of #701, round 1: six brand names people use for one
  // product are rows. 凡士林 is skin care, not a medicine
  it('has the six brand names the owner accepted, and 凡士林 as skin care', () => {
    const byTw = (tw: string) =>
      templateItems.find((item) => item.names.tw === tw)
    for (const name of [
      '普拿疼',
      '綠油精',
      '白花油',
      '正露丸',
      '曼秀雷敦',
      '撒隆巴斯',
    ]) {
      expect(byTw(name)?.tagKeys, name).toContain('medicines')
    }
    expect(byTw('凡士林')?.tagKeys).not.toContain('medicines')
    expect(byTw('凡士林')?.shopping).toBe('personal-care')
    // A brand the owner did not name stays out
    expect(byTw('斯斯')).toBeUndefined()
  })

  // Design 6.3.1 rule 2: bottled drinks only in their unsweetened form; no
  // soda, milk tea or alcohol (owner review of #701: no alcohol). 100% juice
  // and unsalted tomato juice are in (owner review of #701)
  it('has unsweetened drinks, and no sugary drink or alcohol', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of [
      '汽水',
      '可樂',
      '奶茶',
      '果汁',
      '乳酸飲料',
      '烏龍茶',
      '燕麥奶',
      '豆漿（含糖）',
      '寶礦力',
      '舒跑',
      '啤酒',
      '紅酒',
      '高粱酒',
    ]) {
      expect(tw.has(name), name).toBe(false)
    }
    for (const name of [
      '烏龍茶（無糖）',
      '紅茶（無糖）',
      '豆漿（無糖）',
      '杏仁奶（無糖）',
      '燕麥奶（無加糖）',
      '黑咖啡',
      '柳橙汁（100%）',
      '番茄汁（無加鹽）',
    ]) {
      expect(tw.has(name), name).toBe(true)
    }
  })

  // Owner review of #701, round 1: kitchen appliances are not in the
  // template
  it('leaves out kitchen appliances', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of ['電鍋', '氣炸鍋', '熱水瓶']) {
      expect(tw.has(name), name).toBe(false)
    }
  })

  // Pots, pans, knives and tableware are bought once and not used up.
  // Owner review of #701: a knife and scissors are counted in 把
  it('keeps kitchen tools and medical devices as tools', () => {
    for (const key of [
      'wok',
      'frying-pan',
      'kitchen-knife',
      'cutting-board',
      'chopsticks',
      'ear-thermometer',
      'blood-pressure-monitor',
    ]) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.consumable, key).toBe(false)
      expect(item?.expirationMode, key).toBe('disabled')
    }
    for (const key of ['kitchen-knife', 'kitchen-scissors']) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.packageUnit, key).toBe('piece-ba')
    }
  })

  // Stationery and home tools batch (2026-12-24): hand tools and desk
  // tools are bought once and not used up, with no date. A tool counted
  // with 把 uses 把
  it('keeps hand tools and desk tools as tools, counted in 把', () => {
    const tools = [
      'scissors',
      'utility-knife',
      'screwdriver-phillips',
      'screwdriver-flat',
      'hammer',
      'needle-nose-pliers',
      'combination-pliers',
      'adjustable-wrench',
      'hot-glue-gun',
      'electric-drill',
      'step-ladder',
    ]
    for (const key of [...tools, 'stapler', 'tape-measure', 'toolbox']) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.consumable, key).toBe(false)
      expect(item?.expirationMode, key).toBe('disabled')
    }
    for (const key of tools) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.packageUnit, key).toBe('piece-ba')
    }
  })

  // Stationery and home tools batch (2026-12-24): the batch's stationery
  // goes to the stationery kind, its home tools to the hardware kind, and
  // its bulbs and batteries to the electrical kind; none of them only to
  // pharmacies. Owner review of #703, round 1: bookstores sell stationery
  it('sends stationery and home tools to their own store kinds', () => {
    const hasTag = (tag: string) =>
      stationeryToolItems.filter((item) =>
        item.tagKeys.some((key) => key === tag),
      )
    expect(hasTag('stationery').length).toBeGreaterThan(0)
    expect(hasTag('home-tools').length).toBeGreaterThan(0)
    for (const item of hasTag('stationery')) {
      expect(item.shopping, item.key).toBe('stationery')
    }
    for (const item of hasTag('home-tools')) {
      expect(['hardware', 'electrical'], item.key).toContain(item.shopping)
    }
    expect(SHOPPING_STORE_KINDS.stationery).toContain('bookstore')
    expect(SHOPPING_STORE_KINDS.stationery).not.toContain('pharmacy')
    expect(SHOPPING_STORE_KINDS.hardware).not.toContain('pharmacy')
    const kindOf = (key: string) =>
      templateVendors.find((v) => v.key === key)?.kind
    expect(kindOf('zhenyu')).toBe('hardware')
    expect(['eslite', 'kingstone', '9x9'].map(kindOf)).toEqual([
      'bookstore',
      'bookstore',
      'bookstore',
    ])
    // 特力屋 stays a home-goods store; the hardware kind links those too
    expect(kindOf('test-rite')).toBe('home-goods')
    expect(SHOPPING_STORE_KINDS.hardware).toContain('home-goods')
  })

  // Owner review of #703, round 1: bulbs, cords and batteries keep every
  // store they had, and also go to hardware stores. `household` itself does
  // not, so toilet paper does not go to a hardware store
  it('sends bulbs, cords and batteries to hardware stores too', () => {
    for (const key of [
      'led-light-bulbs',
      'led-tube-lights',
      'extension-cord',
      'aa-batteries',
      'aaa-batteries',
      'coin-batteries',
      'd-batteries',
      '9v-batteries',
      'aa-rechargeable-batteries',
      'aaa-rechargeable-batteries',
    ]) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.shopping, key).toBe('electrical')
    }
    expect(SHOPPING_STORE_KINDS.electrical).toEqual([
      ...SHOPPING_STORE_KINDS.household,
      'hardware',
    ])
    expect(SHOPPING_STORE_KINDS.household).not.toContain('hardware')
  })

  // Owner review of #703, round 1: a row may have several tags. Older rows
  // that are stationery or home tools keep their tags and get the new one
  it('gives older stationery and tool rows the new tags too', () => {
    const tagsOf = (key: string) =>
      templateItems.find((row) => row.key === key)?.tagKeys ?? []
    for (const key of ['cloth-tape', 'swiss-army-knife']) {
      expect(tagsOf(key), key).toEqual(
        expect.arrayContaining(['tools', 'home-tools']),
      )
    }
    for (const key of ['pens', 'notebook']) {
      expect(tagsOf(key), key).toEqual(
        expect.arrayContaining(['documents', 'stationery']),
      )
    }
    for (const key of ['clear-tape', 'packing-tape']) {
      expect(tagsOf(key), key).toEqual(
        expect.arrayContaining(['household-supplies', 'stationery']),
      )
    }
  })

  // Owner review of #703, round 1: 筆 is 原子筆, 鉛筆 its own row, and the
  // words people use: 立可白, 奇異筆, WD-40, 絕緣膠帶 (also called 電火布)
  it('names 原子筆 and the words the owner accepted', () => {
    const byKey = (key: string) =>
      templateItems.find((item) => item.key === key)?.names
    expect(byKey('pens')).toEqual({ en: 'Ballpoint Pens', tw: '原子筆' })
    expect(byKey('pencils')?.tw).toBe('鉛筆')
    expect(templateItems.some((item) => item.names.tw === '筆')).toBe(false)
    expect(byKey('correction-fluid')?.tw).toBe('立可白')
    expect(byKey('permanent-markers')?.tw).toBe('奇異筆')
    expect(byKey('lubricant-spray')).toEqual({ en: 'WD-40', tw: 'WD-40' })
    expect(byKey('electrical-tape')?.tw).toBe('絕緣膠帶')
  })

  // Owner decision 2026-12-24: the 萬家福 EN name as its website title
  // writes it, and each store links to its own page
  it('names 萬家福 PROSPERiTY-PLAZA and links each 統一 store to its own page', () => {
    const vendor = (key: string) => templateVendors.find((v) => v.key === key)
    expect(vendor('prosperity-plaza')?.names).toEqual({
      en: 'PROSPERiTY-PLAZA',
      tw: '萬家福',
    })
    const website = (key: string) =>
      vendor(key)?.links.find((link) => link.kind === 'website')?.url
    expect(website('prosperity-plaza')).toBe(
      'https://www.uni-prosperity.com.tw/hyper/',
    )
    expect(website('uni-prosperity')).toBe(
      'https://www.uni-prosperity.com.tw/market/',
    )
  })

  // Owner review of #701, round 2: 口服電解液 is a special food that
  // pharmacies and drugstores sell, not 全聯; it still tracks its date
  it('sends 口服電解液 to pharmacies and drugstores only', () => {
    const ors = templateItems.find((item) => item.names.tw === '口服電解液')
    expect(ors?.shopping).toBe('special-food')
    expect(ors?.expirationMode).toBe('date')
    expect(SHOPPING_STORE_KINDS['special-food']).toEqual([
      'pharmacy',
      'drugstore',
    ])
    expect(
      templateItems
        .filter((item) => item.shopping === 'special-food')
        .map((item) => item.key),
    ).toEqual(['oral-rehydration-solution'])
  })

  // Owner review of #701, round 1: 桶裝瓦斯 is delivered by gas companies,
  // so no store kind gets it
  it('gives 桶裝瓦斯 no store', () => {
    expect(
      templateItems
        .filter((item) => item.shopping === 'no-store')
        .map((item) => item.key),
    ).toEqual(['lpg-cylinder'])
    expect(SHOPPING_STORE_KINDS['no-store']).toEqual([])
  })

  // The frozen food, sauces and supplements batch (2026-12-24). Under TW law
  // a supplement is food, not medicine (MOHW; the batch sources doc), so it
  // has the `personal-care` kind and never a medicine kind. Each one tracks
  // its printed date, the older ones too
  it('gives every supplement the Supplements tag, a food kind and a date', () => {
    const supplements = templateItems.filter((item) =>
      item.tagKeys.includes('supplements'),
    )
    expect(supplements).toHaveLength(34)
    for (const item of supplements) {
      expect(item.shopping, item.key).toBe('personal-care')
      expect(item.tagKeys, item.key).not.toContain('medicines')
      expect(item.expirationMode, item.key).toBe('date')
      expect(item.expirationThreshold, item.key).toBeUndefined()
    }
    for (const key of ['vitamin-c', 'fish-oil', 'lutein', 'chicken-essence']) {
      expect(
        supplements.map((item) => item.key),
        key,
      ).toContain(key)
    }
  })

  // 褪黑激素 is a medicine in Taiwan (MOHW, 1996), not a food. Owner review
  // of #702, round 1: 紅麴, 酵素, 鐵劑 and 納豆激酶 are out too
  it('leaves out melatonin, red yeast rice, enzymes, iron and nattokinase', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of [
      '褪黑激素',
      '紅麴',
      '紅麴膠囊',
      '酵素',
      '鐵劑',
      '納豆激酶',
    ]) {
      expect(tw.has(name), name).toBe(false)
    }
  })

  // Owner review of #702, round 1: herbs used as 中藥 (many come from China)
  // are not cooking rows
  it('leaves out Chinese herbs used for cooking', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of ['陳皮', '甘草', '草果', '桂皮', '當歸']) {
      expect(tw.has(name), name).toBe(false)
    }
  })

  // Design 6.3.1 rule 2: frozen food only in plain, low-processed forms;
  // no fried or heavily processed food. Owner review of #702, round 1: the
  // sweet dressings and processed hot pot foods are in
  it('leaves out fried and heavily processed frozen food', () => {
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of [
      '雞塊',
      '熱狗',
      '鑫鑫腸',
      '薯條',
      '甜不辣',
      '黑輪',
      '炸雞',
      '雞排',
      '披薩',
      '冰淇淋',
    ]) {
      expect(tw.has(name), name).toBe(false)
    }
    for (const name of [
      '青花菜（冷凍）',
      '鍋貼',
      '湯圓',
      '燕餃',
      '蔥油餅',
      '醬油（薄鹽）',
      '胡麻醬',
      '味精',
      '苦茶油',
      '孜然粉',
      '芥末',
    ]) {
      expect(tw.has(name), name).toBe(true)
    }
  })

  // Owner review of #702, round 1: convenience store food is eaten at
  // once, not kept at home, so no row has the `ready-meal` kind. Frozen rows
  // keep for months and track no date
  it('has no convenience store food, and no date on frozen rows', () => {
    expect(
      templateItems.filter((item) => item.shopping === 'ready-meal'),
    ).toEqual([])
    const tw = new Set(templateItems.map((item) => item.names.tw))
    for (const name of ['飯糰', '三明治', '生菜沙拉', '便當', '地瓜（蒸）']) {
      expect(tw.has(name), name).toBe(false)
    }
    for (const key of ['frozen-broccoli', 'potstickers', 'white-shrimp']) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.tagKeys, key).toContain('frozen')
      expect(item?.expirationMode, key).toBe('disabled')
    }
  })

  // Owner decision 2026-12-19 (design 6.3.1): a general entry of an
  // official list stays an item only with a description that asks the
  // person to replace it with a real product, and gives examples.
  it('gives each general entry a description that asks for a real product', () => {
    const general = [
      'canned-food',
      'dried-fruit',
      'retort-pouch-meals',
      'prescription-medicines',
      'daily-medicines',
      'wound-ointment',
      'feminine-hygiene-products',
      'baby-food',
      'senior-friendly-food',
      'pet-food',
      'pet-toilet',
      // Stationery and home tools batch (2026-12-24): the model depends on
      // the printer
      'ink-cartridge',
      'toner-cartridge',
    ]
    // Rows with a note on where the food comes from (the China rule,
    // owner review of #700, round 4)
    const originNotes = ['dried-persimmons']
    // Rows whose description gives another name people use, until the
    // template has aliases (owner review of #703, round 1)
    const aliasNotes = ['electrical-tape']
    const described = templateItems
      .filter((item) => item.description !== undefined)
      .map((item) => item.key)
    expect([...described].sort()).toEqual(
      [...general, ...originNotes, ...aliasNotes].sort(),
    )
    for (const item of templateItems) {
      if (item.description === undefined) continue
      const { en, tw } = item.description
      if (aliasNotes.includes(item.key)) {
        expect(tw, item.key).toMatch(/^也叫/)
        expect(en, item.key).toMatch(/^Also called /)
      } else if (originNotes.includes(item.key)) {
        expect(tw, item.key).toContain('產地台灣')
        expect(en, item.key).toContain('made in Taiwan')
      } else {
        expect(en, item.key).toMatch(/^Replace this with /)
        expect(tw, item.key).toMatch(/^換成/)
      }
      // At most 1000 characters, the item description limit
      expect([...en].length, item.key).toBeLessThanOrEqual(1000)
      expect([...tw].length, item.key).toBeLessThanOrEqual(1000)
    }
  })

  // One row, one thing (owner, 2026-12-19): 內衣褲與襪子 is three rows,
  // 內衣, 內褲 and 襪子. A name that joins two things with "and", "&", "/",
  // 與, 和, 及 or 、 is two rows.
  it('gives every item one thing, never two joined in one name', () => {
    const broken = templateItems.flatMap((item) => [
      ...(/ and |&|\//i.test(item.names.en) ? [`${item.key} en`] : []),
      ...(/[與和及、/]/.test(item.names.tw) ? [`${item.key} tw`] : []),
    ])
    expect(broken).toEqual([])
  })

  // A store whose kind no item kind asks for is never linked to an item by
  // its kind (owner review of #693: DECATHLON is a sports and outdoor
  // store). Food makers and online shops are linked by no kind today, as
  // before this rule.
  it('links every store kind but food-maker and online to at least one item kind', () => {
    const asked = new Set<string>([
      ...Object.values(SHOPPING_STORE_KINDS).flat(),
      'food-maker',
      'online',
    ])
    const never = templateVendors
      .filter((vendor) => !asked.has(vendor.kind))
      .map((vendor) => `${vendor.key} (${vendor.kind})`)
    expect(never).toEqual([])
    expect(templateVendors.find((v) => v.key === 'decathlon')?.kind).toBe(
      'sports-outdoor',
    )
  })

  it("keeps the 14 v1 stores, under the brand's own names", () => {
    const now = Object.fromEntries(
      templateVendors
        .filter((vendor) => vendor.key in KEPT_STORE_NAMES)
        .map((vendor) => [vendor.key, vendor.names]),
    )
    expect(now).toEqual(KEPT_STORE_NAMES)
  })

  it('has no store of the "left out" list, by name or by link', () => {
    const found = templateVendors.flatMap((vendor) => {
      const names = NAME_LANGUAGES.map((lang) =>
        vendor.names[lang].toLowerCase(),
      )
      const hosts = vendor.links.map((link) => linkHost(link.url) ?? '')
      return LEFT_OUT_STORES.filter(
        (out) =>
          out.names.some((name) => names.some((n) => n.includes(name))) ||
          out.hosts.some((host) =>
            hosts.some((h) => h === host || h.endsWith(`.${host}`)),
          ),
      ).map((out) => `${vendor.key} is ${out.names[0]}`)
    })
    expect(found).toEqual([])
  })

  it('gives every store link a vendor kind, and passes the link rules', () => {
    const broken = templateVendors.flatMap((vendor) => {
      const missingKind = vendor.links
        .filter((link) => !link.kind)
        .map((link) => `${vendor.key} ${link.url}: no kind`)
      const { links, problems } = checkLinks(vendor.links, {
        entity: 'vendor',
      })
      return [
        ...missingKind,
        ...problems.map((p) => `${vendor.key} ${p.url}: ${p.reason}`),
        // A repeated URL is dropped without a problem: count it too
        ...(links.length === vendor.links.length
          ? []
          : [`${vendor.key}: a repeated URL`]),
      ]
    })
    expect(broken).toEqual([])
  })

  it('passes the link rules on every item link', () => {
    const broken = templateItems.flatMap((item) => {
      const { links, problems } = checkLinks(item.links, { entity: 'item' })
      return [
        ...problems.map((p) => `${item.key} ${p.url}: ${p.reason}`),
        ...(links.length === (item.links ?? []).length
          ? []
          : [`${item.key}: a repeated URL`]),
      ]
    })
    expect(broken).toEqual([])
  })

  it('names a real store in every fixedVendorKeys entry', () => {
    const keys = new Set(templateVendors.map((vendor) => vendor.key))
    const missing = templateItems.flatMap((item) =>
      (item.fixedVendorKeys ?? [])
        .filter((key) => !keys.has(key))
        .map((key) => `${item.key} → ${key}`),
    )
    expect(missing).toEqual([])
  })

  // Design 6.3: no guesses. A nutrient amount needs the page that shows it.
  it('gives every nutrient amount a built-in nutrient key and an https source', () => {
    const builtIn = new Set(BUILT_IN_NUTRIENTS.map((nutrient) => nutrient.key))
    const broken = templateItems.flatMap((item) =>
      Object.entries(item.nutrients ?? {}).flatMap(([key, amount]) => [
        ...(builtIn.has(key) ? [] : [`${item.key} ${key}: not a built-in key`]),
        ...(amount?.source?.startsWith('https://')
          ? []
          : [`${item.key} ${key}: no https source`]),
      ]),
    )
    expect(broken).toEqual([])
  })

  // Design 10.3.4: the amount is per 100 g AS SOLD. Raw brown rice has 3.6 g
  // fibre (FDC 169703); cooked has 1.6 g and would get no fibre link.
  it('gives raw brown rice 3.6 g fibre per 100 g, as sold', () => {
    const rice = templateItems.find((item) => item.key === 'brown-rice')
    expect(rice?.nutrients?.['dietary-fibre']).toEqual({
      amount: 3.6,
      unit: 'g',
      basis: '100g',
      source: 'https://fdc.nal.usda.gov/food-details/169703/nutrients',
    })
  })

  // Owner answer Q51: a built-in category may carry an icon from one list
  it('names a real lucide icon in every entry of the icon list', () => {
    const pascal = (name: string) =>
      name.replace(/(^|-)([a-z0-9])/g, (_m, _dash, c: string) =>
        c.toUpperCase(),
      )
    const missing = TEMPLATE_TAG_ICONS.filter(
      (name) => !Object.keys(icons).includes(pascal(name)),
    )
    expect(missing).toEqual([])
  })

  it('gives template tags only icons of the list', () => {
    const allowed = new Set<string>(TEMPLATE_TAG_ICONS)
    const broken = templateTags
      .filter((tag) => tag.icon !== undefined && !allowed.has(tag.icon))
      .map((tag) => `${tag.key} → ${tag.icon}`)
    expect(broken).toEqual([])
  })
})

// Addendum 4.7. The rows came in the T1b emergency batch
// (`items/emergency.ts`, and an `emergency` entry on 11 older rows). Each
// rule was proved by adding a broken row to the data (the PRs list the
// mutations).
describe('template v2 emergency rules (T1a.7, T1b emergency batch)', () => {
  const emergencyRows = templateItems.filter((item) => item.emergency)

  // Addendum 3: 98 rows. Candy is in: the official lists name it (design
  // 6.3.1, owner decision 2026-12-19). Six rows that held several things
  // became 14 rows. 防災食品 is broken into real items (餅乾 is new);
  // 外傷藥膏 and 常用藥物 stay, with a description (owner, 2026-12-19):
  // 95 new rows and 11 older rows. Then four medicines Ready.gov names
  // (owner decision 2026-12-19, over Q41): 99 new rows.
  // Owner review of #697 (2026-12-19): 衛生紙 became two rows, 抽取式 and
  // 捲筒式, and both keep its emergency entry: 12 older rows.
  it('has 111 emergency rows: 99 new and 12 older rows', () => {
    expect(emergencyRows).toHaveLength(111)
  })

  // Owner decision 2026-12-19 (over Q41, which left out items found only in
  // foreign lists): the four medicines Ready.gov names are items
  // The medicine, drinks and kitchen batch (2026-12-23): medicines have the
  // medicine kind, so pharmacies sell them
  it('has the four Ready.gov medicines, tagged Medicines, sold at pharmacies', () => {
    for (const key of [
      'pain-relievers',
      'anti-diarrhea-medicine',
      'antacids',
      'laxatives',
    ]) {
      const item = templateItems.find((row) => row.key === key)
      expect(item?.tagKeys, key).toContain('medicines')
      expect(item?.shopping, key).toBe('medicine')
      expect(item?.emergency?.sources, key).toEqual(['ready-gov'])
    }
  })

  it('puts every emergency row in at least one pack', () => {
    const broken = emergencyRows
      .filter((item) => Object.keys(item.emergency?.packs ?? {}).length === 0)
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // Addendum 4.5: a tool never expires; anything else has a printed date
  // or no date. No row sets a warning (owner answers Q35 and Q63).
  it('sets no expiry warning, and never a date on a tool', () => {
    const broken = emergencyRows
      .filter(
        (item) =>
          item.expirationThreshold !== undefined ||
          (item.consumable === false && item.expirationMode === 'date'),
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // The only amounts of the official lists (addendum 2.4, Q33): the go bag
  // holds 2 bottles of 600 mL per person, the home 3 L per person per day
  // (全民安全指引, mnd). Amounts are in the row's measurement unit.
  it('gives the two water rows the amounts of the MND guide', () => {
    const small = templateItems.find((i) => i.key === 'drinking-water-small')
    const large = templateItems.find((i) => i.key === 'drinking-water-large')
    expect([small?.measurementUnit, small?.amountPerPackage]).toEqual([
      'ml',
      600,
    ])
    expect(small?.emergency?.packs['go-bag']).toEqual({
      perPerson: 1200,
      in: 'measurement',
    })
    expect(large?.measurementUnit).toBe('l')
    expect(large?.emergency?.packs['home-stockpile']).toEqual({
      perPersonPerDay: 3,
      in: 'measurement',
    })
    const withAmount = emergencyRows
      .filter((item) =>
        Object.values(item.emergency?.packs ?? {}).some(
          (pack) =>
            pack?.perPerson !== undefined ||
            pack?.perPersonPerDay !== undefined,
        ),
      )
      .map((item) => item.key)
    expect(withAmount).toEqual(['drinking-water-small', 'drinking-water-large'])
  })

  it('gives every emergency entry at least one known source', () => {
    const known = Object.keys(emergencySources)
    const broken = emergencyRows
      .filter((item) => {
        const sources = item.emergency?.sources ?? []
        return (
          sources.length === 0 || sources.some((key) => !known.includes(key))
        )
      })
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // A news report about a product (Kuma's kit) is not an amount
  it('never rests an amount only on kuma-news', () => {
    const broken = emergencyRows
      .filter((item) => {
        const packs = Object.values(item.emergency?.packs ?? {})
        const hasAmount = packs.some(
          (pack) =>
            pack?.perPerson !== undefined ||
            pack?.perPersonPerDay !== undefined,
        )
        const sources = item.emergency?.sources ?? []
        return hasAmount && sources.every((key) => key === 'kuma-news')
      })
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  // A tool is counted, not used up per day
  it('gives a row that is not consumable no amount per day', () => {
    const broken = emergencyRows
      .filter(
        (item) =>
          item.consumable === false &&
          Object.values(item.emergency?.packs ?? {}).some(
            (pack) => pack?.perPersonPerDay !== undefined,
          ),
      )
      .map((item) => item.key)
    expect(broken).toEqual([])
  })

  it('gives every emergency source an https URL', () => {
    const broken = Object.entries(emergencySources)
      .filter(([, source]) => !source.url.startsWith('https://'))
      .map(([key]) => key)
    expect(broken).toEqual([])
  })
})
