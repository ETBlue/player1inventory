// The match keys of the tag conversion step (catalog templates design
// 2026-12-10, section 10.8): built-in nutrient key → extra match keys, in
// lower case. A household tag whose name matches one of them (or the
// nutrient's own EN or TW name) gets "Convert" as its default action.
//
// The list holds the owner's development tags of design 10.8 (read
// 2026-12-10) and the TFDA database terms of design 10.3.3. The match rule
// itself (lower case, a leading emoji like "‼️" stripped) belongs to the
// conversion step (plan PR N4), not to this data.
export const NUTRIENT_ALIASES: Readonly<Record<string, readonly string[]>> = {
  'fatty-acids': ['fatty acids'],
  'omega-3': ['omega-3', 'omega 3'],
  ala: ['alpha-linolenic acid', '次亞麻油酸'],
  'epa-dha': ['epa', 'dha', 'epa & dha'],
  'omega-6': ['omega-6', 'omega 6', 'linoleic acid', '亞麻油酸'],
  'omega-9': ['omega-9', 'omega 9', 'oleic acid', '油酸'],
  protein: ['proteins', '粗蛋白'],
  'animal-protein': ['animal proteins'],
  'plant-protein': ['plant-based proteins', 'plant proteins'],
  carbohydrates: ['carbohydrate'],
  'dietary-fibre': ['dietary fiber', 'fibre', 'fiber'],
  'vitamin-a': ['retinol'],
  'vitamin-c': ['ascorbic acid (vitamin c)', 'ascorbic acid', 'vitamin c'],
  'vitamin-e': [
    'tocopherols (vitamin e)',
    'tocopherols',
    'vitamin e',
    '維生素e',
  ],
  carotenoids: ['carotenoid'],
  polyphenols: ['polyphenols & flavonoids', 'polyphenol'],
  flavonoids: ['flavonoid'],
  'biogenic-amines': ['biogenic amines'],
  'live-cultures': ['live cultures', 'lactic acid bacteria', '乳酸菌'],
}
