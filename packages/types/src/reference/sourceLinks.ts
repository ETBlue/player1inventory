// What each built-in source link is about (owner review of PR #664,
// 2026-12-16). The built-in links store only a URL, and the server's merged
// reads carry no title. So the web finds the title here, by URL, in its own
// copy of the data. Static data: nothing fetches a title at run time.
//
// - `title`: what the link is about ("Composition data", "Meta-analysis:
//   fish oil and inflammation markers"), in EN and TW. The TW titles are
//   drafts for the owner's review.
// - `source`: the page's own title (its `og:title` or `<title>`), looked up
//   once on 2026-12-16. A PubMed page refused the fetch, so its line is the
//   article title from the PubMed summary service. When a page has no title
//   of its own (a PDF, a page that refused the fetch), it is the name of the
//   site or the organization.

import type { LocalizedText } from './types'
import {
  CODEX_243,
  EFSA_BIOGENIC_AMINES,
  EFSA_INFLAMMATORY_MARKERS,
  EU_432,
  EU_432_ANNEX,
  EU_1169_ANNEX_3,
  EU_2016_1411,
  EU_CLAIMS,
  FDC,
  GLUCOSINOLATES_2003,
  ISAPP_2014,
  MESH_CRP,
  OLIVE_POLYPHENOLS_EXPLAINED,
  POLYPHENOLS_2010,
  pubmed,
  TFDA_DB,
  TW_ANNEX_2,
  TW_CLAIMS_FINAL,
  USDA_FLAVONOIDS,
  USDA_GLUCOSINOLATES,
} from './sources'

/** What one built-in source link is about, and where it comes from. */
export interface SourceLinkInfo {
  /** What the link is about, in each app language. */
  title: LocalizedText
  /** The page's own title, else the site or organization name. */
  source: string
}

const info = (en: string, tw: string, source: string): SourceLinkInfo => ({
  title: { en, tw },
  source,
})

const SOURCE_LINKS: Readonly<Record<string, SourceLinkInfo>> = {
  // ── Taiwan ────────────────────────────────────────────────────────────────
  [TW_CLAIMS_FINAL]: info(
    'Taiwan nutrition claim rules',
    '台灣營養宣稱規定',
    'TFDA', // a PDF
  ),
  [TW_ANNEX_2]: info(
    'Taiwan permitted claim wording',
    '台灣允許的宣稱文句',
    'TFDA', // a PDF
  ),
  [TFDA_DB]: info(
    'Composition data (Taiwan)',
    '營養成分資料（台灣）',
    '食品營養成分資料庫(新版)_消費者專區',
  ),

  // ── EU ────────────────────────────────────────────────────────────────────
  [EU_CLAIMS]: info('EU nutrition claim rules', '歐盟營養宣稱規定', 'Nutrition claims'),
  [EU_432]: info(
    'EU authorised health claims (official text)',
    '歐盟核准的健康宣稱（官方原文）',
    'EUR-Lex', // refused the fetch
  ),
  [EU_432_ANNEX]: info(
    'EU authorised health claims',
    '歐盟核准的健康宣稱',
    'Commission Regulation (EU) No 432/2012 of 16 May 2012 establishing a list of permitted health claims made on foods, other than those referring to the reduction of disease risk and to children’s development and health (Text with EEA relevance)',
  ),
  [EU_1169_ANNEX_3]: info(
    'EU label rule: high caffeine warning',
    '歐盟標示規定：高咖啡因警語',
    // The page title, cut after its first clause: the rest lists the older
    // rules it repealed
    'Regulation (EU) No 1169/2011 of the European Parliament and of the Council of 25 October 2011 on the provision of food information to consumers',
  ),
  [EU_2016_1411]: info(
    'EU refused caffeine claims',
    '歐盟駁回的咖啡因宣稱',
    'legislation.gov.uk', // the page title is only its own address
  ),
  [EFSA_BIOGENIC_AMINES]: info(
    'EFSA risk opinion: biogenic amines in fermented foods',
    'EFSA 風險評估：發酵食品中的生物胺',
    'EFSA', // refused the fetch
  ),
  [EFSA_INFLAMMATORY_MARKERS]: info(
    'EFSA meeting: inflammation markers',
    'EFSA 會議：發炎指標',
    'EFSA', // a PDF
  ),

  // ── Codex, ISAPP ──────────────────────────────────────────────────────────
  [CODEX_243]: info(
    'Codex standard: fermented milks',
    '國際食品法典標準：發酵乳',
    'Codex Alimentarius', // a PDF
  ),
  [ISAPP_2014]: info(
    'Definition of a probiotic',
    '益生菌的定義',
    'Expert consensus document. The International Scientific Association for Probiotics and Prebiotics consensus statement on the scope and appropriate use of the term probiotic.',
  ),

  // ── Databases ─────────────────────────────────────────────────────────────
  [FDC]: info('Composition data (US)', '營養成分資料（美國）', 'USDA FoodData Central'),
  [USDA_FLAVONOIDS]: info(
    'Composition data: flavonoids',
    '成分資料：類黃酮',
    'Flavonoids : USDA ARS',
  ),
  [USDA_GLUCOSINOLATES]: info(
    'Composition data: glucosinolates',
    '成分資料：硫代葡萄糖苷',
    'USDA ARS', // a PDF
  ),
  [GLUCOSINOLATES_2003]: info(
    'Composition data: glucosinolates in vegetables',
    '成分資料：十字花科蔬菜的硫代葡萄糖苷',
    'Development of a food composition database for the estimation of dietary intakes of glucosinolates, the biologically active constituents of cruciferous vegetables | British Journal of Nutrition | Cambridge Core',
  ),
  [POLYPHENOLS_2010]: info(
    'Composition data: richest polyphenol sources',
    '成分資料：多酚含量最高的食物',
    'Identification of the 100 richest dietary sources of polyphenols: an application of the Phenol-Explorer database - European Journal of Clinical Nutrition',
  ),
  [OLIVE_POLYPHENOLS_EXPLAINED]: info(
    'Lab method for the EU olive oil polyphenol claim',
    '歐盟橄欖油多酚宣稱的檢測方法',
    'In House Validated UHPLC Protocol for the Determination of the Total Hydroxytyrosol and Tyrosol Content in Virgin Olive Oil Fit for the Purpose of the Health Claim Introduced by the EC Regulation 432/2012 for “Olive Oil Polyphenols” - PMC',
  ),

  // ── MeSH ──────────────────────────────────────────────────────────────────
  [MESH_CRP]: info(
    'Definition: C-reactive protein',
    '定義：C 反應蛋白',
    'C-Reactive Protein - MeSH - NCBI',
  ),

  // ── Studies (PubMed) ──────────────────────────────────────────────────────
  [pubmed(28752873)]: info(
    'Meta-analysis: linoleic acid and inflammation markers',
    '統合分析：亞麻油酸與發炎指標',
    'Dietary linoleic acid intake and blood inflammatory markers: a systematic review and meta-analysis of randomized controlled trials.',
  ),
  [pubmed(22889633)]: info(
    'Systematic review: linoleic acid and inflammation markers',
    '系統性回顧：亞麻油酸與發炎指標',
    'Effect of dietary linoleic acid on markers of inflammation in healthy persons: a systematic review of randomized controlled trials.',
  ),
  [pubmed(32910818)]: info(
    'Meta-analysis: red meat and inflammation markers',
    '統合分析：紅肉與發炎指標',
    'Effects of Total Red Meat Intake on Glycemic Control and Inflammatory Biomarkers: A Meta-Analysis of Randomized Controlled Trials.',
  ),
  [pubmed(36247460)]: info(
    'Meta-analysis: red meat, blood lipids and inflammation',
    '統合分析：紅肉、血脂與發炎',
    'Red meat consumption and risk for dyslipidaemia and inflammation: A systematic review and meta-analysis.',
  ),
  [pubmed(22951238)]: info(
    'Diet advice: MAOI drugs and tyramine',
    '飲食建議：MAOI 藥物與酪胺',
    'Dietary restrictions and drug interactions with monoamine oxidase inhibitors: an update.',
  ),
  [pubmed(35721816)]: info(
    'Diet advice: the MAOI diet',
    '飲食建議：MAOI 飲食',
    "The Prescriber's Guide to the MAOI Diet-Thinking Through Tyramine Troubles.",
  ),
  [pubmed(27612937)]: info(
    'Review: caffeine and performance',
    '回顧：咖啡因與身心表現',
    "A review of caffeine's effects on cognitive, physical and occupational performance.",
  ),
  [pubmed(36870101)]: info(
    'Meta-analysis: caffeine and sleep',
    '統合分析：咖啡因與睡眠',
    'The effect of caffeine on subsequent sleep: A systematic review and meta-analysis.',
  ),
  [pubmed(17490952)]: info(
    'Review: histamine intolerance',
    '回顧：組織胺不耐症',
    'Histamine and histamine intolerance.',
  ),
  [pubmed(34209583)]: info(
    'Review: what is known about histamine intolerance',
    '回顧：組織胺不耐症的已知與未知',
    'Histamine Intolerance-The More We Know the Less We Know. A Review.',
  ),
  [pubmed(38674909)]: info(
    'Review: histamine intolerance symptoms and diagnosis',
    '回顧：組織胺不耐症的症狀與診斷',
    'Histamine Intolerance: Symptoms, Diagnosis, and Beyond.',
  ),
  [pubmed(32443748)]: info(
    'Systematic review: probiotics and lactose intolerance',
    '系統性回顧：益生菌與乳糖不耐',
    'Effects of Prebiotic and Probiotic Supplementation on Lactase Deficiency and Lactose Intolerance: A Systematic Review of Controlled Trials.',
  ),
  [pubmed(24505395)]: info(
    'Meta-analysis: fish oil and inflammation markers',
    '統合分析：魚油與發炎指標',
    'Effect of marine-derived n-3 polyunsaturated fatty acids on C-reactive protein, interleukin 6 and tumor necrosis factor α: a meta-analysis.',
  ),
  [pubmed(35914448)]: info(
    'Umbrella review: omega-3 and inflammation markers',
    '傘狀回顧：Omega-3 與發炎指標',
    'Efficacy of the omega-3 fatty acids supplementation on inflammatory biomarkers: An umbrella meta-analysis.',
  ),
  [pubmed(24585498)]: info(
    "Cochrane review: fish oil and Crohn's disease",
    'Cochrane 回顧：魚油與克隆氏症',
    "Omega 3 fatty acids (fish oil) for maintenance of remission in Crohn's disease.",
  ),
  [pubmed(26378571)]: info(
    'Meta-analysis: olive oil and inflammation markers',
    '統合分析：橄欖油與發炎指標',
    'Effects of Olive Oil on Markers of Inflammation and Endothelial Function-A Systematic Review and Meta-Analysis.',
  ),
  [pubmed(31539817)]: info(
    'Meta-analysis: olive oil eaten regularly and inflammation',
    '統合分析：經常食用橄欖油與發炎',
    'Is olive oil good for you? A systematic review and meta-analysis on anti-inflammatory benefits from regular dietary intake.',
  ),
  [pubmed(37977313)]: info(
    'Meta-analysis: extra virgin olive oil and inflammation markers',
    '統合分析：特級初榨橄欖油與發炎指標',
    'Effect of Extra Virgin Olive Oil on Anthropometric Indices, Inflammatory and Cardiometabolic Markers: a Systematic Review and Meta-Analysis of Randomized Clinical Trials.',
  ),
  [pubmed(26233863)]: info(
    'Meta-analysis: green tea catechins and C-reactive protein',
    '統合分析：綠茶兒茶素與 C 反應蛋白',
    'Effects of supplementation with green tea catechins on plasma C-reactive protein concentrations: A systematic review and meta-analysis of randomized controlled trials.',
  ),
  [pubmed(31309655)]: info(
    'Meta-analysis: green tea and inflammation markers',
    '統合分析：綠茶與發炎指標',
    'The effect of green tea on inflammatory mediators: A systematic review and meta-analysis of randomized clinical trials.',
  ),
  [pubmed(35291882)]: info(
    'Study review: soy isoflavones and C-reactive protein',
    '研究回顧：大豆異黃酮與 C 反應蛋白',
    'Effect of soy isoflavones on C-reactive protein in chronic inflammatory disorders.',
  ),
  [pubmed(30314925)]: info(
    'Meta-analysis: soy and C-reactive protein',
    '統合分析：大豆與 C 反應蛋白',
    'A systematic review and meta-analysis of the effects of soy on serum hs-CRP.',
  ),
  [pubmed(33998846)]: info(
    'Meta-analysis: carotenoids and inflammation',
    '統合分析：類胡蘿蔔素與發炎',
    'Carotenoids supplementation and inflammation: a systematic review and meta-analysis of randomized clinical trials.',
  ),
  [pubmed(32229693)]: info(
    'Meta-analysis: vitamin C supplements and C-reactive protein',
    '統合分析：維生素 C 補充品與 C 反應蛋白',
    'Vitamin C supplementation and C-reactive protein levels: Findings from a systematic review and meta-analysis of clinical trials.',
  ),
  [pubmed(30332942)]: info(
    'Meta-analysis: vitamin C and hs-CRP',
    '統合分析：維生素 C 與高敏感度 C 反應蛋白',
    'A Meta-analysis of Randomized Control Trials: The Impact of Vitamin C Supplementation on Serum CRP and Serum hs-CRP Concentrations.',
  ),
  [pubmed(25578759)]: info(
    'Meta-analysis: dietary fibre and C-reactive protein',
    '統合分析：膳食纖維與 C 反應蛋白',
    'Effect of dietary fiber on circulating C-reactive protein in overweight and obese adults: a meta-analysis of randomized controlled trials.',
  ),
  [pubmed(36172520)]: info(
    'Umbrella review: dietary fibre and heart risk factors',
    '傘狀回顧：膳食纖維與心血管風險因子',
    'Associations between dietary fiber intake and cardiovascular risk factors: An umbrella review of meta-analyses of randomized controlled trials.',
  ),
  [pubmed(35816465)]: info(
    'Meta-analysis: fibre supplements and constipation',
    '統合分析：纖維補充品與便秘',
    'The Effect of Fiber Supplementation on Chronic Constipation in Adults: An Updated Systematic Review and Meta-Analysis of Randomized Controlled Trials.',
  ),
  [pubmed(25617536)]: info(
    'Review: broccoli and sulforaphane in people',
    '回顧：青花菜與蘿蔔硫素的人體研究',
    'Clinical and molecular evidence of the consumption of broccoli, glucoraphanin and sulforaphane in humans.',
  ),
}

/**
 * What a built-in source link is about, found by its URL (trimmed). Undefined
 * for any other URL, so a person's own link keeps its own title.
 */
export function sourceLinkInfo(url: string): SourceLinkInfo | undefined {
  const key = url.trim()
  return Object.prototype.hasOwnProperty.call(SOURCE_LINKS, key)
    ? SOURCE_LINKS[key]
    : undefined
}

/** Every URL with an entry here. For the test that each built-in link has one. */
export const SOURCE_LINK_URLS: readonly string[] = Object.keys(SOURCE_LINKS)
