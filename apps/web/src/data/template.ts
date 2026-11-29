// Future feature (deferred from Phase B): OnboardingWelcome will include an "Import backup"
// option that reuses ImportCard logic. When triggered, a successful import skips the rest of
// onboarding and navigates to '/'. Deferred because it adds complexity (file picker, conflict
// dialog) to Phase B scope.

import { type LocalizedNames, TagColor } from '@/types'
import type { UnitKey } from './units'

export interface TemplateTagType {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  color: TagColor
}

export interface TemplateTag {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  typeKey: string
  parentKey?: string
}

export interface TemplateItem {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
  /** A typo here fails `tsc`: the type is the union of the tag keys below. */
  tagKeys: TemplateTagKey[]
  /** A key of the unit table (`units.ts`), not a name. */
  packageUnit?: UnitKey
  measurementUnit?: UnitKey
  /** How many measurement units one package holds, e.g. 936 (mL a bottle). */
  amountPerPackage?: number
  /**
   * The unit the item is counted and consumed in (decision D21). Stored on
   * every item, never guessed: 75% alcohol has a measurement unit and is
   * still consumed by the package.
   */
  targetUnit: 'package' | 'measurement'
  /** How much one "consume" takes, in `targetUnit`. */
  consumeAmount: number
}

export interface TemplateVendor {
  key: string
  /** Both names of the row (decision D9). */
  names: Required<LocalizedNames>
}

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
  },
  {
    key: 'refrigerated',
    names: { en: 'Refrigerated', tw: '冷藏' },
    typeKey: 'preservation',
  },
  {
    key: 'frozen',
    names: { en: 'Frozen', tw: '冷凍' },
    typeKey: 'preservation',
  },

  // Category — top-level
  {
    key: 'food-and-dining',
    names: { en: 'Food & Dining', tw: '飲食' },
    typeKey: 'category',
  },
  {
    key: 'health-and-beauty',
    names: { en: 'Health & Beauty', tw: '個人衛生與保健' },
    typeKey: 'category',
  },
  {
    key: 'household',
    names: { en: 'Household', tw: '家庭日用' },
    typeKey: 'category',
  },

  // Under food-and-dining
  {
    key: 'produce',
    names: { en: 'Produce', tw: '生鮮' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'grains',
    names: { en: 'Grains', tw: '穀物主食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'seasonings',
    names: { en: 'Seasonings', tw: '調味料' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'drinks',
    names: { en: 'Drinks', tw: '飲料' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'snacks',
    names: { en: 'Snacks', tw: '零食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'sweets',
    names: { en: 'Sweets', tw: '甜點' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'prepared',
    names: { en: 'Prepared Food', tw: '調理包與罐頭' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },
  {
    key: 'cooked',
    names: { en: 'Cooked Food', tw: '熟食' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },

  {
    key: 'bakery',
    names: { en: 'Bakery', tw: '麵包糕點' },
    typeKey: 'category',
    parentKey: 'food-and-dining',
  },

  // Under produce
  {
    key: 'meat',
    names: { en: 'Meat', tw: '肉類' },
    typeKey: 'category',
    parentKey: 'produce',
  },
  {
    key: 'vegetables',
    names: { en: 'Vegetables', tw: '蔬菜' },
    typeKey: 'category',
    parentKey: 'produce',
  },
  {
    key: 'fruits',
    names: { en: 'Fruits', tw: '水果' },
    typeKey: 'category',
    parentKey: 'produce',
  },
  {
    key: 'mushrooms',
    names: { en: 'Mushrooms', tw: '菇類' },
    typeKey: 'category',
    parentKey: 'produce',
  },

  // Under health-and-beauty
  {
    key: 'cleansing',
    names: { en: 'Cleansing', tw: '個人清潔' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
  },
  {
    key: 'personal-care',
    names: { en: 'Personal Care', tw: '個人保養' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
  },
  {
    key: 'oral-health',
    names: { en: 'Oral Health', tw: '口腔保健' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
  },

  {
    key: 'supplements',
    names: { en: 'Supplements', tw: '保健食品' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
  },
  {
    key: 'medical-supplies',
    names: { en: 'Medical Supplies', tw: '醫療用品' },
    typeKey: 'category',
    parentKey: 'health-and-beauty',
  },

  // Under household
  {
    key: 'cleaning-and-sanitizing',
    names: { en: 'Cleaning & Sanitizing', tw: '環境清潔' },
    typeKey: 'category',
    parentKey: 'household',
  },
  {
    key: 'kitchen-supplies',
    names: { en: 'Kitchen Supplies', tw: '廚房用品' },
    typeKey: 'category',
    parentKey: 'household',
  },
  {
    key: 'household-supplies',
    names: { en: 'Household Supplies', tw: '生活用品' },
    typeKey: 'category',
    parentKey: 'household',
  },
] as const satisfies readonly TemplateTag[]

export type TemplateTagKey = (typeof tagRows)[number]['key']

export const templateTags: readonly TemplateTag[] = tagRows

// 84 items (decision D19): the 20 of today (design Appendix C), then the 64
// drawn from the owner's own data (Appendix D). Brand names and test rows are
// left out on purpose.
export const templateItems: TemplateItem[] = [
  // The 20 of today
  {
    key: 'rice',
    names: { en: 'Rice', tw: '米' },
    tagKeys: ['room-temperature', 'grains'],
    packageUnit: 'bag',
    measurementUnit: 'g',
    amountPerPackage: 3000,
    targetUnit: 'measurement',
    consumeAmount: 300,
  },
  {
    key: 'eggs',
    names: { en: 'Eggs', tw: '雞蛋' },
    tagKeys: ['refrigerated', 'produce'],
    packageUnit: 'box',
    measurementUnit: 'piece-ke',
    amountPerPackage: 10,
    targetUnit: 'measurement',
    consumeAmount: 2,
  },
  {
    key: 'milk',
    names: { en: 'Milk', tw: '牛奶' },
    tagKeys: ['refrigerated', 'drinks'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 936,
    targetUnit: 'measurement',
    consumeAmount: 250,
  },
  {
    key: 'chicken-breast',
    names: { en: 'Chicken Breast', tw: '雞胸肉' },
    tagKeys: ['frozen', 'meat'],
    packageUnit: 'pack',
    measurementUnit: 'g',
    amountPerPackage: 300,
    targetUnit: 'measurement',
    consumeAmount: 150,
  },
  {
    key: 'pork-belly',
    names: { en: 'Pork Belly', tw: '豬五花' },
    tagKeys: ['frozen', 'meat'],
    packageUnit: 'pack',
    measurementUnit: 'g',
    amountPerPackage: 300,
    targetUnit: 'measurement',
    consumeAmount: 300,
  },
  {
    key: 'tofu',
    names: { en: 'Tofu', tw: '豆腐' },
    tagKeys: ['refrigerated', 'produce'],
    packageUnit: 'box',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'spinach',
    names: { en: 'Spinach', tw: '菠菜' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'bunch-ba',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'tomato',
    names: { en: 'Tomato', tw: '番茄' },
    tagKeys: ['room-temperature', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 2,
  },
  {
    key: 'potato',
    names: { en: 'Potato', tw: '馬鈴薯' },
    tagKeys: ['room-temperature', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'carrot',
    names: { en: 'Carrot', tw: '紅蘿蔔' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'apple',
    names: { en: 'Apple', tw: '蘋果' },
    tagKeys: ['room-temperature', 'fruits'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'instant-noodles',
    names: { en: 'Instant Noodles', tw: '泡麵' },
    tagKeys: ['room-temperature', 'grains'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'soy-sauce',
    names: { en: 'Soy Sauce', tw: '醬油' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 500,
    targetUnit: 'measurement',
    consumeAmount: 15,
  },
  {
    key: 'cooking-oil',
    names: { en: 'Cooking Oil', tw: '油' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 1000,
    targetUnit: 'measurement',
    consumeAmount: 15,
  },
  {
    key: 'salt',
    names: { en: 'Salt', tw: '鹽' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'pack',
    measurementUnit: 'g',
    amountPerPackage: 1000,
    targetUnit: 'measurement',
    consumeAmount: 5,
  },
  {
    key: 'bottled-water',
    names: { en: 'Bottled Water', tw: '瓶裝水' },
    tagKeys: ['room-temperature', 'drinks'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'toothpaste',
    names: { en: 'Toothpaste', tw: '牙膏' },
    tagKeys: ['room-temperature', 'oral-health'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'shampoo',
    names: { en: 'Shampoo', tw: '洗髮精' },
    tagKeys: ['room-temperature', 'cleansing'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'dish-soap',
    names: { en: 'Dish Soap', tw: '洗碗精' },
    tagKeys: ['room-temperature', 'cleaning-and-sanitizing'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'toilet-paper',
    names: { en: 'Toilet Paper', tw: '衛生紙' },
    tagKeys: ['room-temperature', 'kitchen-supplies'],
    packageUnit: 'bag',
    measurementUnit: 'roll',
    amountPerPackage: 12,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },

  // The 64 new items
  {
    key: 'onion',
    names: { en: 'Onion', tw: '洋蔥' },
    tagKeys: ['room-temperature', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'garlic',
    names: { en: 'Garlic', tw: '蒜頭' },
    tagKeys: ['room-temperature', 'vegetables'],
    packageUnit: 'piece-ke',
    measurementUnit: 'clove',
    amountPerPackage: 10,
    targetUnit: 'measurement',
    consumeAmount: 2,
  },
  {
    key: 'cabbage',
    names: { en: 'Cabbage', tw: '高麗菜' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'daikon',
    names: { en: 'Daikon', tw: '白蘿蔔' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'sweet-potato',
    names: { en: 'Sweet Potato', tw: '地瓜' },
    tagKeys: ['room-temperature', 'vegetables'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'eggplant',
    names: { en: 'Eggplant', tw: '茄子' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'zucchini',
    names: { en: 'Zucchini', tw: '櫛瓜' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'green-pepper',
    names: { en: 'Green Pepper', tw: '青椒' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'sweet-pepper',
    names: { en: 'Sweet Pepper', tw: '甜椒' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'cherry-tomato',
    names: { en: 'Cherry Tomato', tw: '小番茄' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'box',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'baby-corn',
    names: { en: 'Baby Corn', tw: '玉米筍' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'mung-bean-sprouts',
    names: { en: 'Mung Bean Sprouts', tw: '綠豆芽' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'leafy-greens',
    names: { en: 'Leafy Greens', tw: '青菜' },
    tagKeys: ['refrigerated', 'vegetables'],
    packageUnit: 'bunch-ba',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'edamame',
    names: { en: 'Edamame', tw: '毛豆' },
    tagKeys: ['frozen', 'vegetables'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.2,
  },
  {
    key: 'king-oyster',
    names: { en: 'King Oyster', tw: '杏鮑菇' },
    tagKeys: ['refrigerated', 'mushrooms'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'enoki',
    names: { en: 'Enoki', tw: '金針菇' },
    tagKeys: ['refrigerated', 'mushrooms'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'shiitake',
    names: { en: 'Shiitake', tw: '香菇' },
    tagKeys: ['refrigerated', 'mushrooms'],
    packageUnit: 'box',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'shimeji',
    names: { en: 'Shimeji', tw: '鴻喜菇' },
    tagKeys: ['refrigerated', 'mushrooms'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'wood-ear',
    names: { en: 'Wood Ear', tw: '木耳' },
    tagKeys: ['refrigerated', 'mushrooms'],
    packageUnit: 'box',
    measurementUnit: 'serving',
    amountPerPackage: 10,
    targetUnit: 'measurement',
    consumeAmount: 2,
  },
  {
    key: 'banana',
    names: { en: 'Banana', tw: '香蕉' },
    tagKeys: ['room-temperature', 'fruits'],
    packageUnit: 'bunch-chuan',
    measurementUnit: 'piece-gen',
    amountPerPackage: 6,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'guava',
    names: { en: 'Guava', tw: '芭樂' },
    tagKeys: ['refrigerated', 'fruits'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.5,
  },
  {
    key: 'pineapple',
    names: { en: 'Pineapple', tw: '鳳梨' },
    tagKeys: ['room-temperature', 'fruits'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.2,
  },
  {
    key: 'watermelon',
    names: { en: 'Watermelon', tw: '西瓜' },
    tagKeys: ['room-temperature', 'fruits'],
    packageUnit: 'piece-ke',
    targetUnit: 'package',
    consumeAmount: 0.2,
  },
  {
    key: 'jujube',
    names: { en: 'Jujube', tw: '棗子' },
    tagKeys: ['refrigerated', 'fruits'],
    packageUnit: 'pack',
    measurementUnit: 'piece-ke',
    amountPerPackage: 5,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'soy-milk',
    names: { en: 'Soy Milk', tw: '豆漿' },
    tagKeys: ['refrigerated', 'drinks'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 2000,
    targetUnit: 'measurement',
    consumeAmount: 200,
  },
  {
    key: 'chicken-thigh',
    names: { en: 'Chicken Thigh', tw: '雞腿肉' },
    tagKeys: ['frozen', 'meat'],
    packageUnit: 'slice',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'sliced-bread',
    names: { en: 'Sliced Bread', tw: '吐司' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-tiao',
    measurementUnit: 'slice',
    amountPerPackage: 10,
    targetUnit: 'measurement',
    consumeAmount: 2,
  },
  {
    key: 'bagel',
    names: { en: 'Bagel', tw: '貝果' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-ge',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'pineapple-bun',
    names: { en: 'Pineapple Bun', tw: '菠蘿麵包' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-ge',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'red-bean-bun',
    names: { en: 'Red Bean Bun', tw: '紅豆麵包' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-ge',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'scallion-bun',
    names: { en: 'Scallion Bun', tw: '蔥花麵包' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-ge',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'donut',
    names: { en: 'Donut', tw: '甜甜圈' },
    tagKeys: ['room-temperature', 'bakery'],
    packageUnit: 'piece-ge',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'castella',
    names: { en: 'Castella', tw: '蜂蜜蛋糕' },
    tagKeys: ['room-temperature', 'sweets'],
    packageUnit: 'box',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'frozen-waffles',
    names: { en: 'Frozen Waffles', tw: '冷凍鬆餅' },
    tagKeys: ['frozen', 'bakery'],
    packageUnit: 'box',
    measurementUnit: 'slice',
    amountPerPackage: 4,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'frozen-udon',
    names: { en: 'Frozen Udon', tw: '冷凍烏龍麵' },
    tagKeys: ['frozen', 'grains'],
    packageUnit: 'pack',
    measurementUnit: 'piece-kuai',
    amountPerPackage: 3,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'instant-rice',
    names: { en: 'Instant Rice', tw: '即食飯' },
    tagKeys: ['room-temperature', 'grains'],
    packageUnit: 'bowl',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'oats',
    names: { en: 'Oats', tw: '燕麥片' },
    tagKeys: ['room-temperature', 'grains'],
    packageUnit: 'pack',
    measurementUnit: 'g',
    amountPerPackage: 1000,
    targetUnit: 'measurement',
    consumeAmount: 40,
  },
  {
    key: 'almonds',
    names: { en: 'Almonds', tw: '杏仁果' },
    tagKeys: ['room-temperature', 'snacks'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'cashews',
    names: { en: 'Cashews', tw: '腰果' },
    tagKeys: ['room-temperature', 'snacks'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'macadamia',
    names: { en: 'Macadamia', tw: '夏威夷豆' },
    tagKeys: ['room-temperature', 'snacks'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'pork-floss',
    names: { en: 'Pork Floss', tw: '肉鬆' },
    tagKeys: ['room-temperature', 'prepared'],
    packageUnit: 'can',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'fish-floss',
    names: { en: 'Fish Floss', tw: '魚鬆' },
    tagKeys: ['room-temperature', 'prepared'],
    packageUnit: 'can',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'seaweed-crisp',
    names: { en: 'Seaweed Crisp', tw: '海苔酥' },
    tagKeys: ['room-temperature', 'prepared'],
    packageUnit: 'can',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'strawberry-jam',
    names: { en: 'Strawberry Jam', tw: '草莓果醬' },
    tagKeys: ['refrigerated', 'sweets'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.05,
  },
  {
    key: 'olive-oil',
    names: { en: 'Olive Oil', tw: '橄欖油' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 500,
    targetUnit: 'measurement',
    consumeAmount: 15,
  },
  {
    key: 'sweet-chili-sauce',
    names: { en: 'Sweet Chili Sauce', tw: '甜辣醬' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'curry-sauce',
    names: { en: 'Curry Sauce', tw: '咖哩醬' },
    tagKeys: ['room-temperature', 'seasonings'],
    packageUnit: 'pack',
    targetUnit: 'package',
    consumeAmount: 1,
  },
  {
    key: 'herbal-jelly-tea',
    names: { en: 'Herbal Jelly Tea', tw: '仙草茶' },
    tagKeys: ['refrigerated', 'drinks'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 946,
    targetUnit: 'measurement',
    consumeAmount: 200,
  },
  {
    key: 'sports-drink',
    names: { en: 'Sports Drink', tw: '運動飲料' },
    tagKeys: ['room-temperature', 'drinks'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'vitamin-c',
    names: { en: 'Vitamin C', tw: '維他命C' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'tablet',
    amountPerPackage: 100,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'vitamin-d3',
    names: { en: 'Vitamin D3', tw: '維他命D3' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'capsule',
    amountPerPackage: 120,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'b-complex',
    names: { en: 'B Complex', tw: '維他命B群' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'capsule',
    amountPerPackage: 60,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'fish-oil',
    names: { en: 'Fish Oil', tw: '魚油' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'capsule',
    amountPerPackage: 120,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'probiotics',
    names: { en: 'Probiotics', tw: '益生菌' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'capsule',
    amountPerPackage: 60,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'multivitamin',
    names: { en: 'Multivitamin', tw: '綜合維他命' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'tablet',
    amountPerPackage: 100,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'zinc',
    names: { en: 'Zinc', tw: '鋅' },
    tagKeys: ['room-temperature', 'supplements'],
    packageUnit: 'bottle',
    measurementUnit: 'tablet',
    amountPerPackage: 120,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'alcohol-75',
    names: { en: '75% Alcohol', tw: '75%酒精' },
    tagKeys: ['room-temperature', 'cleaning-and-sanitizing'],
    packageUnit: 'bottle',
    measurementUnit: 'ml',
    amountPerPackage: 500,
    targetUnit: 'package',
    consumeAmount: 0.25,
  },
  {
    key: 'aaa-batteries',
    names: { en: 'AAA Batteries', tw: '4號電池' },
    tagKeys: ['room-temperature', 'household-supplies'],
    packageUnit: 'pack',
    measurementUnit: 'piece-ke',
    amountPerPackage: 4,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'face-masks',
    names: { en: 'Face Masks', tw: '口罩' },
    tagKeys: ['room-temperature', 'medical-supplies'],
    packageUnit: 'box',
    measurementUnit: 'slice',
    amountPerPackage: 50,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'zipper-bags',
    names: { en: 'Zipper Bags', tw: '夾鏈袋' },
    tagKeys: ['room-temperature', 'kitchen-supplies'],
    packageUnit: 'box',
    measurementUnit: 'piece-ge',
    amountPerPackage: 25,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'floss-picks',
    names: { en: 'Floss Picks', tw: '牙線棒' },
    tagKeys: ['room-temperature', 'oral-health'],
    packageUnit: 'pack',
    measurementUnit: 'piece-zhi-stick',
    amountPerPackage: 50,
    targetUnit: 'measurement',
    consumeAmount: 1,
  },
  {
    key: 'body-wash',
    names: { en: 'Body Wash', tw: '沐浴乳' },
    tagKeys: ['room-temperature', 'cleansing'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'face-wash',
    names: { en: 'Face Wash', tw: '洗面乳' },
    tagKeys: ['room-temperature', 'cleansing'],
    packageUnit: 'piece-tiao',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
  {
    key: 'lotion',
    names: { en: 'Lotion', tw: '乳液' },
    tagKeys: ['room-temperature', 'personal-care'],
    packageUnit: 'bottle',
    targetUnit: 'package',
    consumeAmount: 0.1,
  },
]

export const templateVendors: TemplateVendor[] = [
  { key: 'costco', names: { en: 'Costco', tw: '好市多' } },
  { key: 'px-mart', names: { en: 'PX Mart', tw: '全聯福利中心' } },
  { key: 'simple-mart', names: { en: 'Simple Mart', tw: '美廉社' } },
  { key: 'rt-mart', names: { en: 'RT-Mart', tw: '大潤發' } },
  { key: 'carrefour', names: { en: 'Carrefour', tw: '家樂福' } },
  { key: 'i-mei', names: { en: 'I-Mei Food', tw: '義美食品' } },
  { key: 'lopia', names: { en: 'Lopia', tw: 'Lopia' } },
  { key: 'city-super', names: { en: 'City Super', tw: 'City Super' } },
  { key: 'mia-cbon', names: { en: "Mia C'bon", tw: "Mia C'bon" } },
  {
    key: 'jasons',
    names: { en: 'Jasons Market Place', tw: 'Jasons Market Place' },
  },
  { key: 'poya', names: { en: 'Poya', tw: '寶雅' } },
  { key: 'nitori', names: { en: 'Nitori', tw: '宜得利' } },
  { key: 'ikea', names: { en: 'IKEA', tw: 'IKEA' } },
  { key: 'cosmed', names: { en: 'Cosmed', tw: '康是美' } },
  { key: 'watsons', names: { en: 'Watsons', tw: '屈臣氏' } },
  { key: 'family-mart', names: { en: 'FamilyMart', tw: '全家便利商店' } },
  { key: '7-eleven', names: { en: '7-Eleven', tw: '7-ELEVEN' } },
  { key: 'momo', names: { en: 'Momo', tw: 'Momo 商城' } },
  { key: 'pchome', names: { en: 'PChome', tw: 'PChome 線上購物' } },
]
