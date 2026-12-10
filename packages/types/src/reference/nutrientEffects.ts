// The built-in nutrient → effect links (catalog templates design 2026-12-10,
// section 10.4.4, 25 links). Each sits on the most precise nutrient its
// sources support; a link on a group reaches the group's children
// (`effects.ts` in the package root, design 10.11).
//
// Evidence (design 10.4.2): `authorised` when the EU 432/2012 annex or the TW
// 附件二 allows the sentence for this nutrient; `review` when a systematic
// review or meta-analysis reports it and no newer cited review disagrees;
// `mixed` when the reviews disagree or find no clear effect. No food claim on
// inflammation is authorised in the EU or in Taiwan, so no link to
// `inflammation` is `authorised` (`reference.test.ts` checks it).
//
// Where the design said "authorised + review", the level is `authorised`, the
// stronger one, and the review stays in the links.
import {
  EFSA_BIOGENIC_AMINES,
  EU_432_ANNEX,
  EU_2016_1411,
  pubmed,
  TW_ANNEX_2,
} from './sources'
import type {
  BuiltInEvidence,
  BuiltInNutrientEffect,
  EffectDirection,
  LocalizedText,
  ReferenceLink,
} from './types'
import { nutrientEffectKey } from './types'

function link(
  nutrientKey: string,
  effectKey: string,
  direction: EffectDirection,
  evidence: BuiltInEvidence,
  urls: string[],
  description: LocalizedText,
): BuiltInNutrientEffect {
  const links: ReferenceLink[] = urls.map((url) => ({ url }))
  return {
    key: nutrientEffectKey(nutrientKey, effectKey),
    rev: 1,
    nutrientKey,
    effectKey,
    direction,
    evidence,
    links,
    description,
  }
}

export const BUILT_IN_NUTRIENT_EFFECTS: readonly BuiltInNutrientEffect[] = [
  // ── Inflammatory markers ──
  link(
    'epa-dha',
    'inflammation',
    'lowers',
    'review',
    [pubmed(24505395), pubmed(35914448), pubmed(24585498)],
    {
      en: "Reviews of trials report lower CRP and IL-6 with fish-oil omega-3. Studies differ a lot. A Cochrane review found it probably did not help keep Crohn's disease in remission, and found more diarrhoea.",
      tw: '試驗的文獻回顧指出，魚油 omega-3 與較低的 CRP 及 IL-6 有關，但各研究差異很大。一篇考科藍（Cochrane）回顧發現，它可能無助於維持克隆氏症的緩解，且腹瀉較多。',
    },
  ),
  link(
    'olive-oil-polyphenols',
    'inflammation',
    'lowers',
    'mixed',
    [pubmed(26378571), pubmed(31539817), pubmed(37977313)],
    {
      en: 'Some reviews report lower CRP and IL-6 with olive oil; a 2024 review of extra virgin olive oil found no effect.',
      tw: '部分文獻回顧指出橄欖油與較低的 CRP 及 IL-6 有關；一篇 2024 年針對特級初榨橄欖油的回顧未發現影響。',
    },
  ),
  link(
    'catechins',
    'inflammation',
    'lowers',
    'mixed',
    [pubmed(26233863), pubmed(31309655)],
    {
      en: 'Reviews of green tea and its catechins found no clear effect on CRP.',
      tw: '綠茶及其兒茶素的文獻回顧未發現對 CRP 有明確影響。',
    },
  ),
  link(
    'isoflavones',
    'inflammation',
    'lowers',
    'mixed',
    [pubmed(35291882), pubmed(30314925)],
    {
      en: 'Reviews of soy isoflavones found no clear effect on CRP.',
      tw: '大豆異黃酮的文獻回顧未發現對 CRP 有明確影響。',
    },
  ),
  link('carotenoids', 'inflammation', 'lowers', 'review', [pubmed(33998846)], {
    en: 'A review of supplement trials reports lower CRP and IL-6. Food sources were not studied separately.',
    tw: '一篇補充劑試驗的文獻回顧指出 CRP 與 IL-6 較低。未另外研究食物來源。',
  }),
  link(
    'vitamin-c',
    'inflammation',
    'lowers',
    'mixed',
    [pubmed(32229693), pubmed(30332942)],
    {
      en: 'Reviews report a small drop in CRP. The results differ a lot between studies.',
      tw: '文獻回顧指出 CRP 小幅下降，但各研究結果差異很大。',
    },
  ),
  link(
    'dietary-fibre',
    'inflammation',
    'lowers',
    'mixed',
    [pubmed(25578759), pubmed(36172520)],
    {
      en: 'One review reports a small CRP drop in overweight adults; an umbrella review found no CRP effect.',
      tw: '一篇文獻回顧指出過重成人的 CRP 小幅下降；一篇傘狀回顧未發現對 CRP 有影響。',
    },
  ),
  link('glucosinolates', 'inflammation', 'lowers', 'mixed', [pubmed(25617536)], {
    en: 'Human studies of broccoli and sulforaphane give limited evidence on inflammation.',
    tw: '青花菜與蘿蔔硫素的人體研究，對發炎的證據有限。',
  }),

  // ── Bowel regularity ──
  link(
    'dietary-fibre',
    'bowel-regularity',
    'raises',
    'authorised',
    [EU_432_ANNEX, TW_ANNEX_2, pubmed(35816465)],
    {
      en: 'Fibre is reported to increase stool bulk and to help stools pass more easily. The EU claims name wheat bran, oat, barley and rye fibre. A review found more stools a week, best with psyllium, more than 10 g a day, for 4 weeks or more, with more flatulence.',
      tw: '膳食纖維可促進腸道蠕動，使糞便比較柔軟而易於排出。歐盟宣稱限於小麥麩、燕麥、大麥與黑麥纖維。一篇文獻回顧發現每週排便次數增加，以洋車前子、每天超過 10 公克、持續 4 週以上效果最好，但脹氣也較多。',
    },
  ),

  // ── Blood lipids ──
  link('ala', 'blood-lipids', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'ALA is reported to help keep blood cholesterol at normal levels (EU claim, for a food that is a source of omega-3).',
    tw: 'ALA 有助於維持正常的血中膽固醇濃度（歐盟宣稱，適用於 omega-3 來源的食品）。',
  }),
  link('epa-dha', 'blood-lipids', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'At 2 g of DHA a day (with EPA), it is reported to help keep blood triglycerides at normal levels (EU claim).',
    tw: '每天 2 公克 DHA（與 EPA 一起）有助於維持正常的血中三酸甘油酯濃度（歐盟宣稱）。',
  }),
  link('omega-6', 'blood-lipids', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'Linoleic acid is reported to help keep blood cholesterol at normal levels (EU claim, at least 1.5 g per 100 g and per 100 kcal).',
    tw: '亞麻油酸有助於維持正常的血中膽固醇濃度（歐盟宣稱，每 100 公克且每 100 大卡至少 1.5 公克）。',
  }),
  link('omega-9', 'blood-lipids', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'When it replaces saturated fat, it is reported to help keep blood cholesterol at normal levels (EU claim for unsaturated fats).',
    tw: '以不飽和脂肪取代飽和脂肪，有助於維持正常的血中膽固醇濃度（歐盟對不飽和脂肪的宣稱）。',
  }),
  link('dietary-fibre', 'blood-lipids', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'Oat and barley beta-glucan (3 g a day) is reported to help keep blood cholesterol at normal levels (EU claim). Other fibres are not covered.',
    tw: '燕麥與大麥 β-葡聚醣（每天 3 公克）有助於維持正常的血中膽固醇濃度（歐盟宣稱）。其他纖維不適用。',
  }),

  // ── Oxidative stress ──
  link(
    'olive-oil-polyphenols',
    'oxidative-stress',
    'lowers',
    'authorised',
    [EU_432_ANNEX],
    {
      en: 'Olive oil polyphenols are reported to protect blood fats from oxidation (EU claim: 20 g a day of an oil with at least 5 mg of hydroxytyrosol and its derivatives per 20 g).',
      tw: '橄欖油多酚有助於保護血脂免於氧化（歐盟宣稱：每天 20 公克、每 20 公克至少含 5 毫克羥基酪醇及其衍生物的橄欖油）。',
    },
  ),
  link(
    'vitamin-c',
    'oxidative-stress',
    'lowers',
    'authorised',
    [EU_432_ANNEX, TW_ANNEX_2],
    {
      en: 'Vitamin C is reported to help protect cells from oxidative stress (EU and TW).',
      tw: '維生素C 具抗氧化作用，有助於保護細胞免於氧化壓力（歐盟與台灣）。',
    },
  ),
  link(
    'vitamin-e',
    'oxidative-stress',
    'lowers',
    'authorised',
    [EU_432_ANNEX, TW_ANNEX_2],
    {
      en: 'Vitamin E is reported to help protect cells from oxidative stress (EU and TW).',
      tw: '維生素E 具抗氧化作用，有助於減少自由基的產生（歐盟與台灣）。',
    },
  ),

  // ── Bones ──
  link(
    'calcium',
    'bones',
    'raises',
    'authorised',
    [EU_432_ANNEX, TW_ANNEX_2],
    {
      en: 'Calcium is needed to keep bones normal (EU and TW).',
      tw: '鈣有助於維持骨骼與牙齒的正常發育及健康（歐盟與台灣）。',
    },
  ),
  link('protein', 'bones', 'raises', 'authorised', [EU_432_ANNEX], {
    en: 'Protein is reported to help keep bones normal (EU claim).',
    tw: '蛋白質有助於維持正常的骨骼（歐盟宣稱）。',
  }),

  // ── Tiredness ──
  link('iron', 'tiredness', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'Iron is reported to help reduce tiredness (EU claim only; the TW 附件二 has no tiredness sentence for iron).',
    tw: '鐵有助於減少疲勞（僅歐盟宣稱；台灣附件二沒有鐵與疲勞的例句）。',
  }),
  link('vitamin-c', 'tiredness', 'lowers', 'authorised', [EU_432_ANNEX], {
    en: 'Vitamin C is reported to help reduce tiredness (EU claim only).',
    tw: '維生素C 有助於減少疲勞（僅歐盟宣稱）。',
  }),

  // ── Alertness and sleep ──
  link(
    'caffeine',
    'alertness',
    'raises',
    'review',
    [pubmed(27612937), EU_2016_1411],
    {
      en: 'Studies report better alertness and reaction time at about 40 to 300 mg. No claim is authorised: the EU put the claim on hold and refused the 40 to 75 mg version.',
      tw: '研究指出約 40 至 300 毫克可提升警覺與反應時間。沒有核准的宣稱：歐盟擱置此宣稱，並駁回 40 至 75 毫克的版本。',
    },
  ),
  link('caffeine', 'sleep', 'lowers', 'review', [pubmed(36870101)], {
    en: 'A review reports about 45 minutes less sleep and less deep sleep after caffeine.',
    tw: '一篇文獻回顧指出，攝取咖啡因後總睡眠時間約減少 45 分鐘，深層睡眠也較少。',
  }),

  // ── Food intolerance reactions ──
  link(
    'histamine',
    'food-intolerance',
    'raises',
    'mixed',
    [pubmed(17490952), pubmed(34209583), pubmed(38674909), EFSA_BIOGENIC_AMINES],
    {
      en: 'In people with histamine intolerance, histamine-rich foods are reported to trigger symptoms. The diagnosis itself is uncertain.',
      tw: '對組織胺不耐的人，富含組織胺的食物據報會引發症狀。此診斷本身仍不確定。',
    },
  ),

  // ── Lactose digestion ──
  link(
    'live-cultures',
    'lactose-digestion',
    'raises',
    'authorised',
    [EU_432_ANNEX, pubmed(32443748)],
    {
      en: 'Live yoghurt cultures are reported to help people who digest lactose poorly digest the lactose in that yoghurt. The EU claim asks for at least 10^8 CFU/g of L. delbrueckii subsp. bulgaricus and S. thermophilus, more than the Codex count of the nutrient.',
      tw: '優格中的活菌有助於乳糖消化不良的人消化該優格中的乳糖。歐盟宣稱要求保加利亞乳桿菌與嗜熱鏈球菌至少 10^8 CFU/g，高於此成分採用的 Codex 菌數。',
    },
  ),
]
