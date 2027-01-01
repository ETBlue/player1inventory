// The sources of the built-in nutrient and effect data. Every URL here is a
// source named in the catalog templates design 2026-12-10, section 17, except
// `TW_CLAIMS_FINAL`, the final text of the Taiwan rule that the design asked
// the plan to check (task N1a.2, done 2026-12-10).
//
// One constant per source, so a row's links name the source and a URL is
// typed once.

// ── Taiwan ──────────────────────────────────────────────────────────────────

/**
 * The final text of 包裝食品營養宣稱應遵行事項, as amended 2024-02-19
 * (衛授食字第1121302909號): the TW Mandarin file attached to the TFDA notice
 * https://www.fda.gov.tw/tc/newsContent.aspx?id=30378. Tables 3 and 4 were
 * read here on 2026-12-10.
 */
export const TW_CLAIMS_FINAL =
  'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f638466352067586963'
/** 附件二 of the TW food text rule: the sentences a food may use per nutrient. */
export const TW_ANNEX_2 =
  'https://www.fda.gov.tw/tc/includes/GetFile.ashx?id=f638507840371809449'
/** The TFDA food composition database. */
export const TFDA_DB = 'https://consumer.fda.gov.tw/Food/TFND.aspx?nodeID=178'

// ── EU ──────────────────────────────────────────────────────────────────────

/** The conditions of the EU nutrition claims (annex of Regulation (EC) No 1924/2006). */
export const EU_CLAIMS =
  'https://food.ec.europa.eu/food-safety/labelling-and-nutrition/nutrition-and-health-claims/nutrition-claims_en'
/** EU Regulation 432/2012 (the authorised health claims), on EUR-Lex. */
export const EU_432 = 'https://eur-lex.europa.eu/eli/reg/2012/432/oj'
/** The annex of EU 432/2012, UK copy, version 2020-12-31 (EUR-Lex refused the fetch). */
export const EU_432_ANNEX =
  'https://www.legislation.gov.uk/eur/2012/432/annex/2020-12-31'
/** EU Regulation 1169/2011, annex III (the "High caffeine content" warning). */
export const EU_1169_ANNEX_3 =
  'https://www.legislation.gov.uk/eur/2011/1169/annex/III'
/** EU Regulation 2016/1411 (refused the 40 to 75 mg caffeine claims). */
export const EU_2016_1411 =
  'https://www.legislation.gov.uk/eur/2016/1411/data.html'
/** EFSA 2011, the scientific opinion on biogenic amines in fermented foods. */
export const EFSA_BIOGENIC_AMINES =
  'https://www.efsa.europa.eu/en/efsajournal/pub/2393'
/** EFSA slides "Inflammatory markers", scientific meeting 2010-12-02. */
export const EFSA_INFLAMMATORY_MARKERS =
  'https://www.efsa.europa.eu/sites/default/files/event/101202/nda101202-p05.pdf'

// ── Codex, ISAPP ────────────────────────────────────────────────────────────

/** Codex standard for fermented milks, CXS 243-2003. */
export const CODEX_243 =
  'https://www.fao.org/input/download/standards/400/CXS_243e.pdf'
/** ISAPP 2014, the definition of a probiotic. */
export const ISAPP_2014 = 'https://pubmed.ncbi.nlm.nih.gov/24912386/'

// ── Databases ───────────────────────────────────────────────────────────────

/** USDA FoodData Central. */
export const FDC = 'https://fdc.nal.usda.gov/'
/** USDA flavonoid database. */
export const USDA_FLAVONOIDS = 'https://www.ars.usda.gov/nutrientdata/flav'
/** USDA glucosinolate database, release 1, documentation. */
export const USDA_GLUCOSINOLATES =
  'https://www.ars.usda.gov/ARSUserFiles/80400535/Data/Glucosinolates/GLUCOSINOLATE_DATABASE_RELEASE_1_DOCUMENTATION.pdf'
/** McNaughton and Marks 2003, glucosinolates in cruciferous vegetables. */
export const GLUCOSINOLATES_2003 =
  'https://www.cambridge.org/core/product/4BD7F733AEE2CFC89DD28CD66AFAF22C'
// Phenol-Explorer (http://phenol-explorer.eu/) is the data source the design
// names for polyphenols, but it is NOT linked: it answers only on `http://`
// (its TLS certificate does not name the host, design section 16), and a link
// must be `https://` (design 5.2). Its numbers here come from
// `POLYPHENOLS_2010`, which is a Phenol-Explorer paper.

/** Pérez-Jiménez 2010, the 100 richest dietary sources of polyphenols. */
export const POLYPHENOLS_2010 = 'https://doi.org/10.1038/ejcn.2010.221'
/** The EU olive oil polyphenol claim, explained (PMC6471533). */
export const OLIVE_POLYPHENOLS_EXPLAINED =
  'https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6471533/'

// ── MeSH ────────────────────────────────────────────────────────────────────

export const MESH_CRP = 'https://www.ncbi.nlm.nih.gov/mesh/68002097'

// ── Studies (PubMed), design section 10.4.4 ─────────────────────────────────

export const pubmed = (pmid: number) =>
  `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`
