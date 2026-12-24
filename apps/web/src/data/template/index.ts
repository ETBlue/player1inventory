// Template v2 (catalog templates design 6.2; plan PR T1a): the starting
// catalog a household may take, split by area.
//
// **Do not import this module statically in app code.** Load it with
// `loadTemplate()` (`lib/templateLoader.ts`), so the template stays out of
// the main bundle as it grows to 400 to 600 items. Type imports are fine
// (`import type`). Tests and stories may import it.
// `lib/templateLoader.guard.test.ts` fails on a static import.
//
// The tags are the one exception: `./tags` is small and two readers need it
// on every render, so they import `@/data/template/tags` directly.

import { babyKidsItems } from './items/babyKids'
import { emergencyItems } from './items/emergency'
import { foodItems } from './items/food'
import { frozenReadyItems } from './items/frozenReady'
import { householdItems } from './items/household'
import { medicineItems } from './items/medicine'
import { personalCareItems } from './items/personalCare'
import { petItems } from './items/pets'
import { produceItems } from './items/produce'
import { seasoningItems } from './items/seasonings'
import { stationeryToolItems } from './items/stationeryTools'
import { supplementItems } from './items/supplements'
import type { TemplateItem } from './types'

export { emergencySources } from './emergencySources'
export { TEMPLATE_TAG_ICONS } from './tagIcons'
export { templateTags, templateTagTypes } from './tags'
export * from './types'
export { templateVendors } from './vendors'

/** Every template item, area by area */
export const templateItems: TemplateItem[] = [
  ...produceItems,
  ...foodItems,
  ...frozenReadyItems,
  ...seasoningItems,
  ...personalCareItems,
  ...supplementItems,
  ...householdItems,
  ...stationeryToolItems,
  ...medicineItems,
  ...babyKidsItems,
  ...petItems,
  ...emergencyItems,
]
