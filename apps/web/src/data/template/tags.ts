// The template tag types and tags (catalog templates design 6.2; plan PR
// T1a). The ONLY template data in the main bundle: `lib/applyTemplate.ts`
// matches household tags against it on every render, and
// `lib/templateTagCreate.ts` creates from it. It is small (2 types, 38
// tags). Items, stores and sources load on demand (`lib/templateLoader.ts`).
//
// A row may be changed or removed (catalog templates design 6.3). The
// one-time name fill keeps its own frozen copy (`data/catalogNameFillPairs.ts`).

import { TagColor } from '@/types'
import type { TemplateTag, TemplateTagType } from './types'

export const templateTagTypes: TemplateTagType[] = [
  {
    key: 'category',
    names: { en: 'Category', tw: '類別' },
    color: TagColor.pink,
  },
  {
    key: 'preservation',
    names: { en: 'Preservation', tw: '保存方式' },
    color: TagColor.cyan,
  },
]

// `as const satisfies`, so `TemplateTagKey` is the union of these keys and a
// typo in an item's `tagKeys` fails `tsc` (the same way `UnitKey` does). The
// list is exported as `readonly TemplateTag[]` below: the literal row types
// have no `parentKey` on a top-level tag, so readers could not ask for it.
const tagRows = [
  // Preservation (flat)
  {
    key: 'room-temperature',
    names: { en: 'Room Temperature', tw: '常溫' },
    typeKey: 'preservation',
    icon: 'thermometer',
  },
  {
    key: 'refrigerated',
    names: { en: 'Refrigerated', tw: '冷藏' },
    typeKey: 'preservation',
    icon: 'refrigerator',
  },
  {
    key: 'frozen',
    names: { en: 'Frozen', tw: '冷凍' },
    typeKey: 'preservation',
    icon: 'snowflake',
  },

  // Category — top-level
  {
    key: 'food-and-dining',
    names: { en: 'Food & Dining', tw: '飲食' },
    typeKey: 'category',
    icon: 'utensils',
  },
  {
    key: 'health-and-beauty',
    names: { en: 'Health & Beauty', tw: '個人衛生與保健' },
    typeKey: 'category',
    icon: 'heart-pulse',
  },
  {
    key: 'household',
    names: { en: 'Household', tw: '家庭日用' },
    typeKey: 'category',
    icon: 'house',
  },

  // Under food-and-dining
  {
    key: 'produce',
    names: { en: 'Produce', tw: '生鮮' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'carrot',
  },
  {
    key: 'grains',
    names: { en: 'Grains', tw: '穀物主食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'wheat',
  },
  {
    key: 'seasonings',
    names: { en: 'Seasonings', tw: '調味料' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'droplets',
  },
  {
    key: 'drinks',
    names: { en: 'Drinks', tw: '飲料' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'cup-soda',
  },
  {
    key: 'snacks',
    names: { en: 'Snacks', tw: '零食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'cookie',
  },
  {
    key: 'sweets',
    names: { en: 'Sweets', tw: '甜點' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'candy',
  },
  {
    key: 'prepared',
    names: { en: 'Prepared Food', tw: '調理包與罐頭' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'cooking-pot',
  },
  {
    key: 'cooked',
    names: { en: 'Cooked Food', tw: '熟食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'soup',
  },

  {
    key: 'bakery',
    names: { en: 'Bakery', tw: '麵包糕點' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'croissant',
  },
  // Owner review of #699 (2026-12-21): flours, starches, yeast, baking powder
  {
    key: 'baking-supplies',
    names: { en: 'Baking Supplies', tw: '烘焙材料' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
    icon: 'chef-hat',
  },

  // Under produce
  {
    key: 'meat',
    names: { en: 'Meat', tw: '肉類' },
    typeKey: 'category',
    parentKey: 'produce',
    icon: 'beef',
  },
  {
    key: 'vegetables',
    names: { en: 'Vegetables', tw: '蔬菜' },
    typeKey: 'category',
    parentKey: 'produce',
    icon: 'salad',
  },
  {
    key: 'fruits',
    names: { en: 'Fruits', tw: '水果' },
    typeKey: 'category',
    parentKey: 'produce',
    icon: 'apple',
  },
  {
    key: 'mushrooms',
    names: { en: 'Mushrooms', tw: '菇類' },
    typeKey: 'category',
    parentKey: 'produce',
    icon: 'salad',
  },

  // Under health-and-beauty
  {
    key: 'cleansing',
    names: { en: 'Cleansing', tw: '個人清潔' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'bath',
  },
  {
    key: 'personal-care',
    names: { en: 'Personal Care', tw: '個人保養' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'face-slightly-smiling',
  },
  {
    key: 'oral-health',
    names: { en: 'Oral Health', tw: '口腔保健' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'face-slightly-smiling',
  },

  {
    key: 'supplements',
    names: { en: 'Supplements', tw: '保健食品' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'pill',
  },
  {
    key: 'medical-supplies',
    names: { en: 'Medical Supplies', tw: '醫療用品' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'bandage',
  },
  // Owner review of #693 (2026-12-19): the medicines of the emergency lists
  // (常用藥物, 處方藥) and the real ones a household puts in their place
  {
    key: 'medicines',
    names: { en: 'Medicines', tw: '藥品' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
    icon: 'pill',
  },

  // Under household
  {
    key: 'cleaning-and-sanitizing',
    names: { en: 'Cleaning & Sanitizing', tw: '環境清潔' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'spray-can',
  },
  {
    key: 'kitchen-supplies',
    names: { en: 'Kitchen Supplies', tw: '廚房用品' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'utensils',
  },
  {
    key: 'household-supplies',
    names: { en: 'Household Supplies', tw: '生活用品' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'package',
  },
  // Household goods batch (plan PR T1b, 2026-12-19): the laundry aisle
  {
    key: 'laundry',
    names: { en: 'Laundry', tw: '洗衣用品' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'washing-machine',
  },
  // Owner review of #697 (2026-12-19): incense and joss paper
  {
    key: 'worship-supplies',
    names: { en: 'Worship Supplies', tw: '祭祀用品' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'flame',
  },
  // Stationery and home tools batch (plan PR T1b, 2026-12-24)
  {
    key: 'stationery',
    names: { en: 'Stationery', tw: '文具' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'pencil',
  },
  {
    key: 'home-tools',
    names: { en: 'Home Tools', tw: '五金工具' },
    typeKey: 'category',
    parentKey: 'household',
    icon: 'hammer',
  },
  // Baby, kids and pets batch (plan PR T1b, 2026-12-21): two top-level
  // categories. Their rows are food, care and household goods at once, so
  // each row keeps its usual category too where it has one.
  {
    key: 'baby-and-kids',
    names: { en: 'Baby & Kids', tw: '嬰幼兒用品' },
    typeKey: 'category',
    icon: 'baby',
  },
  {
    key: 'pet-supplies',
    names: { en: 'Pet Supplies', tw: '寵物用品' },
    typeKey: 'category',
    icon: 'paw-print',
  },
  // Emergency supplies (addendum 4.6, owner answer Q37): a branch for the
  // non-food emergency rows. Food and hygiene rows keep their usual tags.
  {
    key: 'emergency-supplies',
    names: { en: 'Emergency Supplies', tw: '防災用品' },
    typeKey: 'category',
    icon: 'siren',
  },
  {
    key: 'light-and-power',
    names: { en: 'Light and Power', tw: '照明與電力' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'flashlight',
  },
  {
    key: 'communication',
    names: { en: 'Communication', tw: '通訊' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'radio',
  },
  {
    key: 'first-aid',
    names: { en: 'First Aid', tw: '急救' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'heart-pulse',
  },
  {
    key: 'tools',
    names: { en: 'Tools', tw: '工具' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'wrench',
  },
  {
    key: 'clothing-and-warmth',
    names: { en: 'Clothing and Warmth', tw: '衣物保暖' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'shirt',
  },
  {
    key: 'documents',
    names: { en: 'Documents', tw: '證件文件' },
    typeKey: 'category',
    parentKey: 'emergency-supplies',
    icon: 'file-text',
  },
] as const satisfies readonly TemplateTag[]

export type TemplateTagKey = (typeof tagRows)[number]['key']

export const templateTags: readonly TemplateTag[] = tagRows
