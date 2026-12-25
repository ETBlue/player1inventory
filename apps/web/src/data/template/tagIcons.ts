// The icons a built-in template category may carry (owner answer Q51,
// emergency supplies addendum section 8.3; catalog templates plan PR T1a).
//
// Each value is a lucide icon NAME in its own kebab-case form
// ("shopping-basket"), not a component. The stored value is the name, so a
// later, bigger set (the hand-picked 80 to 120 icons a person may pick for
// their own tags, searchable in EN and TW) can grow from this list.
//
// Data only. Nothing shows these icons yet, and a household tag has no icon
// field. Showing them, and letting a person pick one, needs its own PR with a
// server field (plan, *Later*).
//
// `data/template/template.test.ts` checks that every name is a real lucide
// icon and that every template tag's `icon` is in this list.

export const TEMPLATE_TAG_ICONS = [
  // Food
  'apple',
  'carrot',
  'beef',
  'fish',
  'egg',
  'milk',
  'wheat',
  'soup',
  'cup-soda',
  'cookie',
  'candy',
  'croissant',
  'salad',
  'cooking-pot',
  'droplets',
  // Preservation
  'thermometer',
  'refrigerator',
  'snowflake',
  // Health and care
  'pill',
  'heart-pulse',
  'bandage',
  'bath',
  'face-slightly-smiling',
  'baby',
  // Home
  'house',
  'spray-can',
  'utensils',
  'package',
  'shopping-basket',
  'washing-machine',
  'flame',
  'chef-hat',
  // Stationery and home tools batch (2026-12-24)
  'pencil',
  'hammer',
  // Emergency groups (addendum 4.6, Q37)
  'siren',
  'flashlight',
  'battery-full',
  'zap',
  'radio',
  'file-text',
  'wrench',
  'shirt',
  'paw-print',
  'backpack',
] as const

export type TemplateTagIcon = (typeof TEMPLATE_TAG_ICONS)[number]
