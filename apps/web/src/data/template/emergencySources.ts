// The sources of the emergency supplies rows (emergency supplies addendum,
// docs/global/catalog-templates/2026-12-10-emergency-supplies-addendum.md,
// section 2; format in section 4.7). Loaded on demand with the template.
//
// The rows came in the T1b emergency batch (`items/emergency.ts`). Every
// `emergency` entry of an item names at least one of these keys, and an
// amount (`perPerson`, `perPersonPerDay`) never rests only on `kuma-news`:
// a news report about a product is not an amount (`template.test.ts`).

import type { EmergencySource, EmergencySourceKey } from './types'

export const emergencySources: Record<EmergencySourceKey, EmergencySource> = {
  mnd: {
    names: {
      en: 'In Case of Crisis: household supplies and go bag (All-out Defense Mobilization Agency)',
      tw: '當危機來臨時：日常居家儲備與緊急避難包（國防部全民防衛動員署）',
    },
    url: 'https://prepare.mnd.gov.tw/emergency-supplies/household-supplies',
    read: '2026-12-10',
  },
  'mnd-en': {
    names: {
      en: "In Case of Crisis: Taiwan's National Public Safety Guide (English)",
      tw: '當危機來臨時：臺灣全民安全指引（英文版）',
    },
    url: 'https://adma.mnd.gov.tw/files/web/191/file_up/100004/1355/InCaseofCrisisTaiwanPublicSafetyGuide.pdf',
    read: '2026-12-10',
  },
  nfa: {
    names: {
      en: 'Go bag essentials (National Fire Agency, district office copy)',
      tw: '緊急避難包必需品（內政部消防署，區公所轉載）',
    },
    url: 'https://www.linkou.ntpc.gov.tw/userfiles/3170700/files/%E7%B7%8A%E6%80%A5%E9%81%BF%E9%9B%A3%E5%8C%85%E5%BF%85%E9%9C%80%E5%93%81%E5%8F%8A%E5%AE%A3%E5%B0%8E%E6%91%BA%E9%A0%81.pdf',
    read: '2026-12-10',
  },
  'nfa-news': {
    names: {
      en: 'National Fire Agency advice on emergency food, as reported (NOWnews)',
      tw: '消防署防災食品建議（NOWnews 報導）',
    },
    url: 'https://www.nownews.com/news/6696402',
    read: '2026-12-10',
  },
  'kuma-news': {
    names: {
      en: 'Kuma Academy emergency kit, as reported (NOWnews)',
      tw: '黑熊學院防災包（NOWnews 報導）',
    },
    url: 'https://www.nownews.com/news/6696698',
    read: '2026-12-10',
  },
  'ready-gov': {
    names: {
      en: 'Build a Kit (Ready.gov, FEMA)',
      tw: '準備防災包（美國 Ready.gov）',
    },
    url: 'https://www.ready.gov/kit',
    read: '2026-12-10',
  },
}
