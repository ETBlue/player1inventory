// The built-in nutrients (catalog templates design 2026-12-10, section 10.3.3,
// list approved by the owner in answer Q3; limits from section 10.3.5).
//
// ── What was checked on 2026-12-10 (plan task N1a.2) ──
//
// | Check | Result |
// |---|---|
// | TW tables 3 and 4 against the FINAL text of 2024-02-19 (`TW_CLAIMS_FINAL`), general population columns | every number of the 7 nutrients here matches the design (which read the draft). The final text also gives a per 100 kcal column; it is added |
// | What TW table 4 means in the final text | NOT "source of" (來源 / 供給 / 含 / 含有) any more. Since 2024-02-19 it is the amount a package needs to state the nutrient's body function (point 4(4)). The "source of" wording is gone from the rule. The numbers did not change, so they stay the "contains" limits; the descriptions say what they really are |
// | INFOODS tagnames | 19 found in FAO's own files `PART1.TXT` to `PART5.TXT` (fao.org). PROTAN, PROTPL, CATEC, TYRA found in a copy of FAO's `Tagname_new_April_2010.xls`; CARTOID, LIGNANS in a copy of FAO's `TAGREV.xls` (both copies in github.com/infoods/tagnames; the FAO URLs answer 404). LZEA, POLYPH, FLVND, ISOFLVON, TPHAC were found ONLY in that project's own compiled list, not in any FAO file: they are in `infoodsUnverified` |
// | FDC nutrient ids | all 17 read back from the FDC API (`nutrient.id` and name) |
// | EU claim conditions (fibre, omega-3, mono- and polyunsaturated fat) | match `EU_CLAIMS` |
//
// The design said "34 nutrients: 8 groups and 26 nutrients". Its table has 35
// rows: 8 groups, 24 nutrients under them and 3 on their own (glucosinolates,
// live cultures, caffeine). All 35 are here.
import {
  CODEX_243,
  EFSA_BIOGENIC_AMINES,
  EU_432,
  EU_432_ANNEX,
  EU_1169_ANNEX_3,
  EU_CLAIMS,
  FDC,
  GLUCOSINOLATES_2003,
  ISAPP_2014,
  OLIVE_POLYPHENOLS_EXPLAINED,
  POLYPHENOLS_2010,
  pubmed,
  TFDA_DB,
  TW_CLAIMS_FINAL,
  USDA_FLAVONOIDS,
  USDA_GLUCOSINOLATES,
} from './sources'
import type {
  AmountLimit,
  AmountUnit,
  BuiltInNutrient,
  TextLimit,
} from './types'

/** A limit from the TW claims rule: per 100 g, per 100 mL, or per 100 kcal for a liquid. */
function tw(
  unit: AmountUnit,
  per100g: number,
  per100mL: number,
  per100kcal: number,
  measure?: string,
): AmountLimit {
  return {
    type: 'amount',
    unit,
    ...(measure ? { measure } : {}),
    per100g,
    per100mL,
    per100kcal,
    kcalRule: 'liquidOr',
    source: TW_CLAIMS_FINAL,
  }
}

/** A limit from the EU omega-3 claims: per 100 g AND per 100 kcal. */
function euOmega3(unit: AmountUnit, value: number, measure: string): AmountLimit {
  return {
    type: 'amount',
    unit,
    measure,
    per100g: value,
    per100kcal: value,
    kcalRule: 'and',
    source: EU_CLAIMS,
  }
}

/** The polyphenol proposal: at least 10 mg per 100 g or 100 mL (design 10.3.3). */
function polyphenolProposal(): AmountLimit {
  return {
    type: 'amount',
    unit: 'mg',
    per100g: 10,
    per100mL: 10,
    source: POLYPHENOLS_2010,
    proposal: true,
  }
}

function text(
  en: string,
  twText: string,
  source: string | undefined,
  proposal: boolean,
): TextLimit {
  return {
    type: 'text',
    text: { en, tw: twText },
    ...(source ? { source } : {}),
    ...(proposal ? { proposal: true as const } : {}),
  }
}

// The sentence every TW-rule nutrient ends with.
const TW_RULE_EN =
  'Limits: Taiwan nutrition claims rule (2024-02-19). "Contains" is table 4, the amount a package needs to state the nutrient\'s body function; "high in" is table 3.'
const TW_RULE_TW =
  '門檻：包裝食品營養宣稱應遵行事項（2024-02-19 修正）。「含有」為表四，即包裝標示該營養素生理功能所需的含量；「高」為表三。'

const PROPOSAL_EN = 'No law sets this level; it is a proposal.'
const PROPOSAL_TW = '沒有法規訂定這個門檻，此為建議值。'

export const BUILT_IN_NUTRIENTS: readonly BuiltInNutrient[] = [
  // ── Fatty acids ──
  {
    key: 'fatty-acids',
    rev: 1,
    names: { en: 'Fatty acids', tw: '脂肪酸' },
    description: {
      en: 'A group. It holds the omega-3, omega-6 and omega-9 fatty acids. Taiwan allows no claim for fatty acids, so their rules follow the EU claims.',
      tw: '群組，包含 Omega-3、Omega-6 與 Omega-9 脂肪酸。台灣不允許脂肪酸的營養宣稱，因此其規則依循歐盟的營養宣稱。',
    },
    standardIds: {},
    limits: {},
    links: [{ url: EU_CLAIMS }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'omega-3',
    rev: 1,
    names: { en: 'Omega-3 fatty acids', tw: 'Omega-3 脂肪酸' },
    parentKey: 'fatty-acids',
    description: {
      en: 'The n-3 polyunsaturated fatty acids: ALA from plants, EPA and DHA from fish. A food counts when it meets the ALA rule or the EPA and DHA rule (the EU "source of omega-3").',
      tw: 'n-3 多元不飽和脂肪酸：植物來源的 α-次亞麻油酸（ALA），以及魚類來源的 EPA 與 DHA。符合 ALA 或 EPA 與 DHA 任一規則的食品即計入（歐盟「omega-3 來源」）。',
    },
    standardIds: { infoods: ['FAPUN3'] },
    limits: {
      contains: text(
        'At least 0.3 g ALA, or at least 40 mg EPA + DHA, per 100 g and per 100 kcal.',
        '每 100 公克且每 100 大卡至少含 0.3 公克 ALA，或至少含 40 毫克 EPA + DHA。',
        EU_CLAIMS,
        false,
      ),
      high: text(
        'At least 0.6 g ALA, or at least 80 mg EPA + DHA, per 100 g and per 100 kcal.',
        '每 100 公克且每 100 大卡至少含 0.6 公克 ALA，或至少含 80 毫克 EPA + DHA。',
        EU_CLAIMS,
        false,
      ),
    },
    links: [{ url: EU_CLAIMS }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'ala',
    rev: 1,
    names: { en: 'ALA (alpha-linolenic acid)', tw: 'α-次亞麻油酸' },
    parentKey: 'omega-3',
    description: {
      en: 'The plant omega-3, fatty acid 18:3 n-3. Use FDC nutrient 1404, which counts n-3 only; the TFDA value for 18:3 also counts n-6 forms. Limits: the EU "source of omega-3" and "high omega-3" claims.',
      tw: '植物來源的 omega-3，脂肪酸 18:3 n-3。請使用 FDC 營養素 1404（只計 n-3）；TFDA 的次亞麻油酸(18:3) 也包含 n-6 異構物。門檻：歐盟「omega-3 來源」與「高 omega-3」宣稱。',
    },
    standardIds: { infoods: ['F18D3CN3'], fdc: [1404] },
    limits: {
      contains: euOmega3('g', 0.3, 'ALA'),
      high: euOmega3('g', 0.6, 'ALA'),
    },
    links: [{ url: EU_CLAIMS }, { url: FDC }],
  },
  {
    key: 'epa-dha',
    rev: 1,
    names: { en: 'EPA and DHA', tw: 'EPA 與 DHA' },
    parentKey: 'omega-3',
    description: {
      en: 'The marine omega-3 fatty acids, 20:5 n-3 (EPA) and 22:6 n-3 (DHA), counted together. Limits: the EU "source of omega-3" and "high omega-3" claims.',
      tw: '海洋來源的 omega-3 脂肪酸，20:5 n-3（EPA，廿碳五烯酸）與 22:6 n-3（DHA，廿二碳六烯酸），合併計算。門檻：歐盟「omega-3 來源」與「高 omega-3」宣稱。',
    },
    standardIds: { infoods: ['F20D5N3', 'F22D6N3'], fdc: [1278, 1272] },
    limits: {
      contains: euOmega3('mg', 40, 'EPA + DHA'),
      high: euOmega3('mg', 80, 'EPA + DHA'),
    },
    links: [{ url: EU_CLAIMS }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'omega-6',
    rev: 1,
    names: { en: 'Omega-6 fatty acids', tw: 'Omega-6 脂肪酸' },
    parentKey: 'fatty-acids',
    description: {
      en: `The n-6 polyunsaturated fatty acids, mainly linoleic acid (18:2). No omega-6 claim rule was found in Taiwan, the EU or Codex, so the rule uses the EU "high polyunsaturated fat" condition. ${PROPOSAL_EN} Reviews found no clear effect on inflammatory markers (Su 2017; Johnson 2012).`,
      tw: `n-6 多元不飽和脂肪酸，主要為亞麻油酸(18:2)。台灣、歐盟與 Codex 都沒有 omega-6 的宣稱規則，因此採用歐盟「高多元不飽和脂肪」的條件。${PROPOSAL_TW}文獻回顧未發現對發炎指標有明確影響（Su 2017；Johnson 2012）。`,
    },
    standardIds: { infoods: ['FAPUN6', 'F18D2CN6'], fdc: [1316] },
    limits: {
      contains: text(
        'n-6 fatty acids are at least 45% of the fatty acids AND give more than 20% of the energy.',
        'n-6 脂肪酸至少占脂肪酸的 45%，且提供超過 20% 的熱量。',
        EU_CLAIMS,
        true,
      ),
    },
    links: [
      { url: EU_CLAIMS },
      { url: TFDA_DB },
      { url: FDC },
      { url: pubmed(28752873) },
      { url: pubmed(22889633) },
    ],
  },
  {
    key: 'omega-9',
    rev: 1,
    names: { en: 'Omega-9 (oleic acid)', tw: 'Omega-9（油酸）' },
    parentKey: 'fatty-acids',
    description: {
      en: `Oleic acid, fatty acid 18:1 cis n-9, the main monounsaturated fatty acid. The rule uses the EU "high monounsaturated fat" condition, applied to 18:1. ${PROPOSAL_EN}`,
      tw: `油酸，脂肪酸 18:1 cis n-9，最主要的單元不飽和脂肪酸。規則採用歐盟「高單元不飽和脂肪」的條件，套用於 18:1。${PROPOSAL_TW}`,
    },
    standardIds: { infoods: ['F18D1CN9'], fdc: [1268, 1315] },
    limits: {
      contains: text(
        '18:1 is at least 45% of the fatty acids AND gives more than 20% of the energy.',
        '18:1 至少占脂肪酸的 45%，且提供超過 20% 的熱量。',
        EU_CLAIMS,
        true,
      ),
    },
    links: [{ url: EU_CLAIMS }, { url: TFDA_DB }, { url: FDC }],
  },

  // ── Protein ──
  {
    key: 'protein',
    rev: 1,
    names: { en: 'Protein', tw: '蛋白質' },
    description: {
      en: `Protein. A group that is also a nutrient: an item gets it when the rule holds. ${TW_RULE_EN}`,
      tw: `蛋白質。此群組本身也是營養素：符合規則的品項即可連結。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['PROCNT'], fdc: [1003] },
    limits: { contains: tw('g', 6, 3, 3), high: tw('g', 12, 6, 6) },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'animal-protein',
    rev: 1,
    names: { en: 'Animal protein', tw: '動物性蛋白質' },
    parentKey: 'protein',
    description: {
      en: 'Protein from meat, fish, eggs or milk. Trials of red meat found no effect on CRP (O\'Connor 2021; Sun 2022).',
      tw: '來自肉類、魚類、蛋或乳品的蛋白質。紅肉的試驗未發現對 C反應蛋白（CRP）有影響（O\'Connor 2021；Sun 2022）。',
    },
    standardIds: { infoods: ['PROTAN'] },
    limits: {
      contains: text(
        'The Protein rule holds AND the food is of animal origin.',
        '符合蛋白質規則，且食品為動物來源。',
        TW_CLAIMS_FINAL,
        false,
      ),
    },
    links: [
      { url: TW_CLAIMS_FINAL },
      { url: pubmed(32910818) },
      { url: pubmed(36247460) },
    ],
  },
  {
    key: 'plant-protein',
    rev: 1,
    names: { en: 'Plant protein', tw: '植物性蛋白質' },
    parentKey: 'protein',
    description: {
      en: 'Protein from plants: beans, grains, nuts.',
      tw: '來自植物的蛋白質：豆類、穀類、堅果。',
    },
    standardIds: { infoods: ['PROTPL'] },
    limits: {
      contains: text(
        'The Protein rule holds AND the food is of plant origin.',
        '符合蛋白質規則，且食品為植物來源。',
        TW_CLAIMS_FINAL,
        false,
      ),
    },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },

  // ── Carbohydrates ──
  {
    key: 'carbohydrates',
    rev: 1,
    names: { en: 'Carbohydrates', tw: '碳水化合物' },
    description: {
      en: 'A group. It holds dietary fibre.',
      tw: '群組，包含膳食纖維。',
    },
    standardIds: {},
    limits: {},
    links: [{ url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'dietary-fibre',
    rev: 1,
    names: { en: 'Dietary fibre', tw: '膳食纖維' },
    parentKey: 'carbohydrates',
    description: {
      en: `Carbohydrates of 3 or more sugar units, and lignin, that the small intestine does not digest (the Taiwan legal definition). The EU "source of fibre" also asks 3 g per 100 g. ${TW_RULE_EN}`,
      tw: `三個或以上單醣單位組成、且不被小腸消化吸收的碳水化合物，以及木質素（台灣法規定義）。歐盟「纖維來源」同樣要求每 100 公克 3 公克。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['FIBTG'], fdc: [1079] },
    limits: { contains: tw('g', 3, 1.5, 1.5), high: tw('g', 6, 3, 3) },
    links: [
      { url: TW_CLAIMS_FINAL },
      { url: EU_CLAIMS },
      { url: TFDA_DB },
      { url: FDC },
    ],
  },

  // ── Vitamins ──
  {
    key: 'vitamins',
    rev: 1,
    names: { en: 'Vitamins', tw: '維生素' },
    description: {
      en: 'A group. It holds vitamins A, C and E.',
      tw: '群組，包含維生素 A、C 與 E。',
    },
    standardIds: {},
    limits: {},
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }],
  },
  {
    key: 'vitamin-a',
    rev: 1,
    names: { en: 'Vitamin A', tw: '維生素A' },
    parentKey: 'vitamins',
    description: {
      en: `Retinol and the carotenoids the body turns into it, counted in µg RE (1 µg RE = 1 µg retinol = 6 µg beta-carotene). FDC gives µg RAE, a smaller number for plant foods. ${TW_RULE_EN}`,
      tw: `視網醇，以及人體可轉換為視網醇的類胡蘿蔔素，以微克視網醇當量（RE）計（1 微克 RE = 1 微克視網醇 = 6 微克 β-胡蘿蔔素）。FDC 使用 RAE，植物性食品的數值較小。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['VITA'], fdc: [1106] },
    limits: {
      contains: tw('µg', 105, 52.5, 35, 'RE'),
      high: tw('µg', 210, 105, 70, 'RE'),
    },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'vitamin-c',
    rev: 1,
    names: { en: 'Vitamin C', tw: '維生素C' },
    parentKey: 'vitamins',
    description: {
      en: `Ascorbic acid. ${TW_RULE_EN}`,
      tw: `抗壞血酸。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['VITC'], fdc: [1162] },
    limits: { contains: tw('mg', 15, 7.5, 5), high: tw('mg', 30, 15, 10) },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'vitamin-e',
    rev: 1,
    names: { en: 'Vitamin E', tw: '維生素E' },
    parentKey: 'vitamins',
    description: {
      en: `The tocopherols, counted as alpha-tocopherol equivalents (mg α-TE). ${TW_RULE_EN}`,
      tw: `生育醇，以 α-生育醇當量（毫克 α-TE）計。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['VITE', 'TOCPHA'], fdc: [1109] },
    limits: {
      contains: tw('mg', 1.95, 0.98, 0.65, 'α-TE'),
      high: tw('mg', 3.9, 1.95, 1.3, 'α-TE'),
    },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },

  // ── Minerals ──
  {
    key: 'minerals',
    rev: 1,
    names: { en: 'Minerals', tw: '礦物質' },
    description: {
      en: 'A group. It holds calcium and iron.',
      tw: '群組，包含鈣與鐵。',
    },
    standardIds: {},
    limits: {},
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }],
  },
  {
    key: 'calcium',
    rev: 1,
    names: { en: 'Calcium', tw: '鈣' },
    parentKey: 'minerals',
    description: {
      en: `Calcium. ${TW_RULE_EN}`,
      tw: `鈣。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['CA'], fdc: [1087] },
    limits: { contains: tw('mg', 180, 90, 60), high: tw('mg', 360, 180, 120) },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'iron',
    rev: 1,
    names: { en: 'Iron', tw: '鐵' },
    parentKey: 'minerals',
    description: {
      en: `Iron, haem and non-haem. ${TW_RULE_EN}`,
      tw: `鐵，包括血基質鐵與非血基質鐵。${TW_RULE_TW}`,
    },
    standardIds: { infoods: ['FE'], fdc: [1089] },
    limits: {
      contains: tw('mg', 2.25, 1.13, 0.75),
      high: tw('mg', 4.5, 2.25, 1.5),
    },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },

  // ── Carotenoids ──
  {
    key: 'carotenoids',
    rev: 1,
    names: { en: 'Carotenoids', tw: '類胡蘿蔔素' },
    description: {
      en: 'A group. It holds beta-carotene, lycopene, and lutein and zeaxanthin.',
      tw: '群組，包含 β-胡蘿蔔素、茄紅素，以及葉黃素與玉米黃素。',
    },
    standardIds: { infoods: ['CARTOID'] },
    limits: {},
    links: [{ url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'beta-carotene',
    rev: 1,
    names: { en: 'Beta-carotene', tw: 'β-胡蘿蔔素' },
    parentKey: 'carotenoids',
    description: {
      en: 'The main provitamin A carotenoid. Its limits are derived from the vitamin A limits of the Taiwan rule: 1 µg RE = 6 µg beta-carotene (note 1 of tables 3 and 4), so "contains" is 105 µg RE × 6 and "high in" is 210 µg RE × 6.',
      tw: '最主要的維生素 A 原類胡蘿蔔素。其門檻由台灣規則的維生素 A 門檻換算：1 微克 RE = 6 微克 β-胡蘿蔔素（表三、表四註1），因此「含有」為 105 微克 RE × 6，「高」為 210 微克 RE × 6。',
    },
    standardIds: { infoods: ['CARTB'], fdc: [1107] },
    limits: {
      contains: {
        type: 'amount',
        unit: 'µg',
        per100g: 630,
        per100mL: 315,
        source: TW_CLAIMS_FINAL,
      },
      high: {
        type: 'amount',
        unit: 'µg',
        per100g: 1260,
        per100mL: 630,
        source: TW_CLAIMS_FINAL,
      },
    },
    links: [{ url: TW_CLAIMS_FINAL }, { url: TFDA_DB }, { url: FDC }],
  },
  {
    key: 'lycopene',
    rev: 1,
    names: { en: 'Lycopene', tw: '茄紅素' },
    parentKey: 'carotenoids',
    description: {
      en: `The red carotenoid of tomato. ${PROPOSAL_EN} The cut-off (the top quarter of FDC SR Legacy foods) is not computed yet.`,
      tw: `番茄的紅色類胡蘿蔔素。${PROPOSAL_TW}門檻（FDC SR Legacy 食品中排名前四分之一）尚未計算。`,
    },
    standardIds: { infoods: ['LYCPN'], fdc: [1122] },
    limits: {
      contains: text(
        'In the top quarter of FDC SR Legacy foods for lycopene. The cut-off is not computed yet.',
        '茄紅素含量在 FDC SR Legacy 食品中排名前四分之一。門檻尚未計算。',
        FDC,
        true,
      ),
    },
    links: [{ url: FDC }],
  },
  {
    key: 'lutein-zeaxanthin',
    rev: 1,
    names: { en: 'Lutein and zeaxanthin', tw: '葉黃素與玉米黃素' },
    parentKey: 'carotenoids',
    description: {
      en: `Two yellow carotenoids, reported together by FDC. ${PROPOSAL_EN} The cut-off (the top quarter of FDC SR Legacy foods) is not computed yet.`,
      tw: `兩種黃色的類胡蘿蔔素，FDC 合併列出。${PROPOSAL_TW}門檻（FDC SR Legacy 食品中排名前四分之一）尚未計算。`,
    },
    standardIds: { infoodsUnverified: ['LZEA'], fdc: [1123] },
    limits: {
      contains: text(
        'In the top quarter of FDC SR Legacy foods for lutein + zeaxanthin. The cut-off is not computed yet.',
        '葉黃素 + 玉米黃素含量在 FDC SR Legacy 食品中排名前四分之一。門檻尚未計算。',
        FDC,
        true,
      ),
    },
    links: [{ url: FDC }],
  },

  // ── Polyphenols ──
  {
    key: 'polyphenols',
    rev: 1,
    names: { en: 'Polyphenols', tw: '多酚' },
    description: {
      en: `Plant compounds with several phenol rings. A group that is also a nutrient. The limit, 10 mg of total polyphenols per 100 g or 100 mL, is the lowest value among the 100 richest of 452 foods in Phenol-Explorer (Pérez-Jiménez 2010), so about the top 22%. ${PROPOSAL_EN}`,
      tw: `含有多個酚環的植物化合物。此群組本身也是營養素。門檻為每 100 公克或 100 毫升至少 10 毫克總多酚，即 Phenol-Explorer 452 種食品中最豐富的前 100 種的最低值（Pérez-Jiménez 2010），約為前 22%。${PROPOSAL_TW}`,
    },
    standardIds: { infoodsUnverified: ['POLYPH'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: POLYPHENOLS_2010 }],
  },
  {
    key: 'flavonoids',
    rev: 1,
    names: { en: 'Flavonoids', tw: '類黃酮' },
    parentKey: 'polyphenols',
    description: {
      en: `The largest polyphenol class. The limit is the same as for polyphenols, counted as flavonoids. ${PROPOSAL_EN}`,
      tw: `最大的一類多酚。門檻與多酚相同，以類黃酮計。${PROPOSAL_TW}`,
    },
    standardIds: { infoodsUnverified: ['FLVND'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: USDA_FLAVONOIDS }],
  },
  {
    key: 'catechins',
    rev: 1,
    names: { en: 'Catechins', tw: '兒茶素' },
    parentKey: 'flavonoids',
    description: {
      en: `The flavan-3-ols of tea and cocoa. The limit is the same as for polyphenols, counted as catechins. ${PROPOSAL_EN}`,
      tw: `茶與可可中的黃烷-3-醇。門檻與多酚相同，以兒茶素計。${PROPOSAL_TW}`,
    },
    standardIds: { infoods: ['CATEC'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: USDA_FLAVONOIDS }],
  },
  {
    key: 'isoflavones',
    rev: 1,
    names: { en: 'Isoflavones', tw: '異黃酮' },
    parentKey: 'flavonoids',
    description: {
      en: `The flavonoids of soy. The limit is the same as for polyphenols, counted as isoflavones. ${PROPOSAL_EN}`,
      tw: `大豆中的類黃酮。門檻與多酚相同，以異黃酮計。${PROPOSAL_TW}`,
    },
    standardIds: { infoodsUnverified: ['ISOFLVON'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: USDA_FLAVONOIDS }],
  },
  {
    key: 'phenolic-acids',
    rev: 1,
    names: { en: 'Phenolic acids', tw: '酚酸' },
    parentKey: 'polyphenols',
    description: {
      en: `For example the chlorogenic acids of coffee. The limit is the same as for polyphenols, counted as phenolic acids. ${PROPOSAL_EN}`,
      tw: `例如咖啡中的綠原酸。門檻與多酚相同，以酚酸計。${PROPOSAL_TW}`,
    },
    standardIds: { infoodsUnverified: ['TPHAC'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: POLYPHENOLS_2010 }],
  },
  {
    key: 'lignans',
    rev: 1,
    names: { en: 'Lignans', tw: '木酚素' },
    parentKey: 'polyphenols',
    description: {
      en: `For example the lignans of flaxseed and sesame. The limit is the same as for polyphenols, counted as lignans. ${PROPOSAL_EN}`,
      tw: `例如亞麻籽與芝麻中的木酚素。門檻與多酚相同，以木酚素計。${PROPOSAL_TW}`,
    },
    standardIds: { infoods: ['LIGNANS'] },
    limits: { contains: polyphenolProposal() },
    links: [{ url: POLYPHENOLS_2010 }],
  },
  {
    key: 'olive-oil-polyphenols',
    rev: 1,
    names: { en: 'Olive oil polyphenols', tw: '橄欖油多酚' },
    parentKey: 'polyphenols',
    description: {
      en: 'Hydroxytyrosol and its derivatives. The limit is the condition of the EU health claim: at least 5 mg per 20 g of olive oil (25 mg per 100 g). Only a bottle whose label or lab sheet states it can meet it; generic "olive oil" never gets it.',
      tw: '羥基酪醇及其衍生物。門檻為歐盟健康宣稱的條件：每 20 公克橄欖油至少 5 毫克（每 100 公克 25 毫克）。只有標示或檢驗報告載明含量的那一瓶才符合；一般的「橄欖油」不會連結此成分。',
    },
    standardIds: {},
    limits: {
      contains: {
        type: 'amount',
        unit: 'mg',
        measure: 'hydroxytyrosol and its derivatives',
        per100g: 25,
        source: EU_432_ANNEX,
      },
    },
    links: [
      { url: EU_432_ANNEX },
      { url: EU_432 },
      { url: OLIVE_POLYPHENOLS_EXPLAINED },
    ],
  },

  // ── On their own ──
  {
    key: 'glucosinolates',
    rev: 1,
    names: { en: 'Glucosinolates', tw: '硫代葡萄糖苷' },
    description: {
      en: `The sulfur compounds of cabbage-family vegetables. The rule: the vegetable is in the USDA glucosinolate database. The lowest total in a review of 42 items was 20 mg per 100 g, so every listed vegetable has a real amount. ${PROPOSAL_EN}`,
      tw: `十字花科蔬菜中的含硫化合物。規則：該蔬菜列於美國農業部（USDA）硫代葡萄糖苷資料庫。一篇回顧的 42 項中最低總量為每 100 公克 20 毫克，因此每種列出的蔬菜都含有實際的量。${PROPOSAL_TW}`,
    },
    standardIds: {},
    limits: {
      contains: text(
        'The vegetable is in the USDA glucosinolate database.',
        '該蔬菜列於 USDA 硫代葡萄糖苷資料庫。',
        USDA_GLUCOSINOLATES,
        true,
      ),
    },
    links: [{ url: USDA_GLUCOSINOLATES }, { url: GLUCOSINOLATES_2003 }],
  },
  {
    key: 'biogenic-amines',
    rev: 1,
    names: { en: 'Biogenic amines', tw: '生物胺' },
    description: {
      en: `Amines that microbes make in fermented or stored food. A group that is also a nutrient. The rule: the food is in a category that EFSA ranks for histamine or tyramine. ${PROPOSAL_EN}`,
      tw: `微生物在發酵或儲存的食品中產生的胺類。此群組本身也是營養素。規則：食品屬於歐洲食品安全局（EFSA）組織胺或酪胺排名中的類別。${PROPOSAL_TW}`,
    },
    standardIds: {},
    limits: {
      contains: text(
        'The food is in a category that EFSA ranks for histamine or tyramine.',
        '食品屬於 EFSA 組織胺或酪胺排名中的類別。',
        EFSA_BIOGENIC_AMINES,
        true,
      ),
    },
    links: [{ url: EFSA_BIOGENIC_AMINES }],
  },
  {
    key: 'histamine',
    rev: 1,
    names: { en: 'Histamine', tw: '組織胺' },
    parentKey: 'biogenic-amines',
    description: {
      en: `The amine of fish and aged foods. ${PROPOSAL_EN}`,
      tw: `魚類與熟成食品中的胺類。${PROPOSAL_TW}`,
    },
    standardIds: { infoods: ['HISTN'] },
    limits: {
      contains: text(
        "Dried anchovies, fish sauce, fermented vegetables, cheese, other fish and fish products, fermented sausages (EFSA's histamine ranking, by mean content).",
        '小魚乾、魚露、發酵蔬菜、起司、其他魚類及魚製品、發酵香腸（EFSA 組織胺排名，依平均含量）。',
        EFSA_BIOGENIC_AMINES,
        true,
      ),
    },
    links: [{ url: EFSA_BIOGENIC_AMINES }],
  },
  {
    key: 'tyramine',
    rev: 1,
    names: { en: 'Tyramine', tw: '酪胺' },
    parentKey: 'biogenic-amines',
    description: {
      en: `The amine of aged cheese and cured meat. ${PROPOSAL_EN} The EFSA list was read cut off, so it may miss categories. People who take MAOI medicines should ask their doctor about tyramine-rich foods (Flockhart 2012; Van den Eynde 2022).`,
      tw: `熟成起司與醃製肉品中的胺類。${PROPOSAL_TW}EFSA 的清單閱讀時不完整，可能缺少部分類別。服用單胺氧化酶抑制劑（MAOI）藥物的人，請向醫師詢問富含酪胺的食物（Flockhart 2012；Van den Eynde 2022）。`,
    },
    standardIds: { infoods: ['TYRA'] },
    limits: {
      contains: text(
        "Fermented sausages, fish sauce, cheese, fermented fish (EFSA's tyramine ranking; the list was read cut off).",
        '發酵香腸、魚露、起司、發酵魚（EFSA 酪胺排名；清單閱讀時不完整）。',
        EFSA_BIOGENIC_AMINES,
        true,
      ),
    },
    links: [
      { url: EFSA_BIOGENIC_AMINES },
      { url: pubmed(22951238) },
      { url: pubmed(35721816) },
    ],
  },
  {
    key: 'live-cultures',
    rev: 1,
    names: { en: 'Live cultures', tw: '活菌' },
    description: {
      en: 'Living lactic acid bacteria or yeasts in the food when it is sold. Not "probiotics": a probiotic needs a named strain with a shown benefit (ISAPP 2014). The rule: the food type has a minimum count in Codex (yoghurt and other fermented milks: at least 10^7 cfu/g of the starter culture), AND the product is not heat-treated after fermentation.',
      tw: '食品販售時所含的活乳酸菌或酵母菌。不是「益生菌」：益生菌須為具名菌株且有已證實的益處（ISAPP 2014）。規則：該食品類型在 Codex 有最低菌數（優格與其他發酵乳：發酵菌至少 10^7 cfu/g），且產品發酵後未經加熱處理。',
    },
    standardIds: {},
    limits: {
      contains: text(
        'The food type has a minimum count in Codex (fermented milks: at least 10^7 cfu/g of the starter culture) AND it is not heat-treated after fermentation.',
        '該食品類型在 Codex 有最低菌數（發酵乳：發酵菌至少 10^7 cfu/g），且發酵後未經加熱處理。',
        CODEX_243,
        false,
      ),
    },
    links: [{ url: CODEX_243 }, { url: ISAPP_2014 }],
  },
  {
    key: 'caffeine',
    rev: 1,
    names: { en: 'Caffeine', tw: '咖啡因' },
    description: {
      en: `Caffeine. The rule: any amount above 0 in the data source. No "source of" level exists. For reference, the EU asks for a "High caffeine content" warning above 150 mg/L in a drink (tea and coffee drinks named as such are exempt). ${PROPOSAL_EN}`,
      tw: `咖啡因。規則：資料來源中含量大於 0。沒有「來源」門檻。供參考：歐盟要求咖啡因超過每公升 150 毫克的飲料標示「高咖啡因含量」警語（以茶或咖啡為名的飲料除外）。${PROPOSAL_TW}`,
    },
    standardIds: { infoods: ['CAFFN'], fdc: [1057] },
    limits: {
      contains: text(
        'Any amount above 0 in the data source.',
        '資料來源中含量大於 0。',
        EU_1169_ANNEX_3,
        true,
      ),
    },
    links: [{ url: FDC }, { url: EU_1169_ANNEX_3 }],
  },
]
