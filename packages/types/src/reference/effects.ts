// The built-in effects (catalog templates design 2026-12-10, section 10.4.3).
// Each effect is named as a body function or a marker that can go up or down,
// never as a disease: TW 認定準則 article 5 counts a text about preventing,
// easing or treating a disease or a symptom as a medical claim (design 10.4.1).
//
// `goodDirection` (owner decision 2026-12-25) is the direction that is good
// for health, read from each effect's description and the sources' wording:
// the claims say "reduction of tiredness", "normal blood cholesterol",
// "protection from oxidative damage", "increase alertness", and so on. Every
// built-in effect has a clear one. No rev was bumped for it (see
// `BuiltInEffect.goodDirection`).
//
// The key `inflammation` keeps its key; its names are "Inflammatory markers" /
// 「發炎指標」 (owner decision Q18, design 10.4.3).
import {
  EFSA_BIOGENIC_AMINES,
  EFSA_INFLAMMATORY_MARKERS,
  EU_432_ANNEX,
  EU_2016_1411,
  MESH_CRP,
  pubmed,
  TW_ANNEX_2,
} from './sources'
import type { BuiltInEffect } from './types'

export const BUILT_IN_EFFECTS: readonly BuiltInEffect[] = [
  {
    key: 'inflammation',
    rev: 1,
    names: { en: 'Inflammatory markers', tw: '發炎指標' },
    description: {
      en: 'Blood markers of inflammation, such as CRP (C反應蛋白) and IL-6, measured in studies. A change in a marker is not the same as a health benefit.',
      tw: '研究中測量的血液發炎指標，例如 C反應蛋白（CRP）與 IL-6。指標的改變不等於健康上的好處。',
    },
    goodDirection: 'lowers',
    links: [{ url: EFSA_INFLAMMATORY_MARKERS }, { url: MESH_CRP }],
  },
  {
    key: 'bowel-regularity',
    rev: 1,
    names: { en: 'Bowel regularity', tw: '排便順暢' },
    description: {
      en: 'How often and how easily stools pass.',
      tw: '排便的頻率與順暢程度。',
    },
    goodDirection: 'raises',
    links: [{ url: EU_432_ANNEX }, { url: TW_ANNEX_2 }],
  },
  {
    key: 'blood-lipids',
    rev: 1,
    names: { en: 'Blood lipids', tw: '血脂' },
    description: {
      en: 'Blood cholesterol and triglyceride levels.',
      tw: '血液中的膽固醇與三酸甘油酯濃度。',
    },
    goodDirection: 'lowers',
    links: [{ url: EU_432_ANNEX }],
  },
  {
    key: 'oxidative-stress',
    rev: 1,
    names: { en: 'Oxidative stress', tw: '氧化壓力' },
    description: {
      en: 'Damage from oxidation to cells and blood fats.',
      tw: '氧化作用對細胞與血脂造成的損害。',
    },
    goodDirection: 'lowers',
    links: [{ url: EU_432_ANNEX }, { url: TW_ANNEX_2 }],
  },
  {
    key: 'bones',
    rev: 1,
    names: { en: 'Bones', tw: '骨骼' },
    description: {
      en: 'Keeping bones in normal condition.',
      tw: '維持骨骼的正常狀態。',
    },
    goodDirection: 'raises',
    links: [{ url: EU_432_ANNEX }, { url: TW_ANNEX_2 }],
  },
  {
    key: 'tiredness',
    rev: 1,
    names: { en: 'Tiredness', tw: '疲勞' },
    description: {
      en: 'Feeling tired or worn out.',
      tw: '感到疲倦或精疲力盡。',
    },
    goodDirection: 'lowers',
    links: [{ url: EU_432_ANNEX }],
  },
  {
    key: 'alertness',
    rev: 1,
    names: { en: 'Alertness', tw: '警覺' },
    description: {
      en: 'Feeling awake and reacting quickly.',
      tw: '感到清醒且反應迅速。',
    },
    goodDirection: 'raises',
    links: [{ url: pubmed(27612937) }, { url: EU_2016_1411 }],
  },
  {
    key: 'sleep',
    rev: 1,
    names: { en: 'Sleep', tw: '睡眠' },
    description: {
      en: 'How long and how deeply a person sleeps.',
      tw: '睡眠的長度與深度。',
    },
    goodDirection: 'raises',
    links: [{ url: pubmed(36870101) }],
  },
  {
    key: 'food-intolerance',
    rev: 1,
    names: { en: 'Food intolerance reactions', tw: '食物不耐反應' },
    description: {
      en: 'Non-allergic reactions after eating, such as headache, flushing or diarrhoea.',
      tw: '進食後的非過敏性反應，例如頭痛、臉潮紅或腹瀉。',
    },
    goodDirection: 'lowers',
    links: [{ url: pubmed(17490952) }, { url: EFSA_BIOGENIC_AMINES }],
  },
  {
    key: 'lactose-digestion',
    rev: 1,
    names: { en: 'Lactose digestion', tw: '乳糖消化' },
    description: {
      en: 'Digesting the milk sugar in dairy products.',
      tw: '消化乳製品中的乳糖。',
    },
    goodDirection: 'raises',
    links: [{ url: EU_432_ANNEX }, { url: pubmed(32443748) }],
  },
]
