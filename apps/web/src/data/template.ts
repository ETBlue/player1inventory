// Future feature (deferred from Phase B): OnboardingWelcome will include an "Import backup"
// option that reuses ImportCard logic. When triggered, a successful import skips the rest of
// onboarding and navigates to '/'. Deferred because it adds complexity (file picker, conflict
// dialog) to Phase B scope.

import { type LocalizedNames, TagColor } from '@/types'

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
  tagKeys: string[]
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

export const templateTags: TemplateTag[] = [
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
]

export const templateItems: TemplateItem[] = [
  {
    key: 'rice',
    names: { en: 'Rice', tw: '米' },
    tagKeys: ['room-temperature', 'grains'],
  },
  {
    key: 'eggs',
    names: { en: 'Eggs', tw: '雞蛋' },
    tagKeys: ['refrigerated', 'produce'],
  },
  {
    key: 'milk',
    names: { en: 'Milk', tw: '牛奶' },
    tagKeys: ['refrigerated', 'drinks'],
  },
  {
    key: 'chicken-breast',
    names: { en: 'Chicken Breast', tw: '雞胸肉' },
    tagKeys: ['frozen', 'meat'],
  },
  {
    key: 'pork-belly',
    names: { en: 'Pork Belly', tw: '豬五花' },
    tagKeys: ['frozen', 'meat'],
  },
  {
    key: 'tofu',
    names: { en: 'Tofu', tw: '豆腐' },
    tagKeys: ['refrigerated', 'produce'],
  },
  {
    key: 'spinach',
    names: { en: 'Spinach', tw: '菠菜' },
    tagKeys: ['refrigerated', 'vegetables'],
  },
  {
    key: 'tomato',
    names: { en: 'Tomato', tw: '番茄' },
    tagKeys: ['room-temperature', 'vegetables'],
  },
  {
    key: 'potato',
    names: { en: 'Potato', tw: '馬鈴薯' },
    tagKeys: ['room-temperature', 'vegetables'],
  },
  {
    key: 'carrot',
    names: { en: 'Carrot', tw: '紅蘿蔔' },
    tagKeys: ['refrigerated', 'vegetables'],
  },
  {
    key: 'apple',
    names: { en: 'Apple', tw: '蘋果' },
    tagKeys: ['room-temperature', 'fruits'],
  },
  {
    key: 'instant-noodles',
    names: { en: 'Instant Noodles', tw: '泡麵' },
    tagKeys: ['room-temperature', 'grains'],
  },
  {
    key: 'soy-sauce',
    names: { en: 'Soy Sauce', tw: '醬油' },
    tagKeys: ['room-temperature', 'seasonings'],
  },
  {
    key: 'cooking-oil',
    names: { en: 'Cooking Oil', tw: '油' },
    tagKeys: ['room-temperature', 'seasonings'],
  },
  {
    key: 'salt',
    names: { en: 'Salt', tw: '鹽' },
    tagKeys: ['room-temperature', 'seasonings'],
  },
  {
    key: 'bottled-water',
    names: { en: 'Bottled Water', tw: '瓶裝水' },
    tagKeys: ['room-temperature', 'drinks'],
  },
  {
    key: 'toothpaste',
    names: { en: 'Toothpaste', tw: '牙膏' },
    tagKeys: ['room-temperature', 'oral-health'],
  },
  {
    key: 'shampoo',
    names: { en: 'Shampoo', tw: '洗髮精' },
    tagKeys: ['room-temperature', 'cleansing'],
  },
  {
    key: 'dish-soap',
    names: { en: 'Dish Soap', tw: '洗碗精' },
    tagKeys: ['room-temperature', 'cleaning-and-sanitizing'],
  },
  {
    key: 'toilet-paper',
    names: { en: 'Toilet Paper', tw: '衛生紙' },
    tagKeys: ['room-temperature', 'kitchen-supplies'],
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
