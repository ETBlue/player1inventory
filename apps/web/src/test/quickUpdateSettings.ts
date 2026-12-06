import type {
  ItemSettingsPlan,
  QuickUpdateSettingsAccess,
} from '@/lib/itemSettingsChange'

// Fixtures for `QuickUpdateDialog`'s required `settingsAccess` prop (plan
// `docs/features/pantry/2026-11-30-quick-edit-stock-settings-plan.md`, task
// Q.6). Tests and stories of the dialog use these instead of the real
// `useQuickUpdateSave`, so they need no Dexie or Apollo.

const EMPTY_PLAN: ItemSettingsPlan = {
  adjustments: [],
  conversions: [],
  toNonConsumable: false,
  removedFromRecipes: 0,
}

// A person who may change the settings, with every read the plan needs done.
// The plan of any change is empty (no recipe, no other location).
export const EDITABLE_SETTINGS: QuickUpdateSettingsAccess = {
  canEdit: true,
  showReadOnlyNote: false,
  scope: 'device',
  plan: () => EMPTY_PLAN,
  readsFailed: false,
  canEditLocation: () => true,
  locationRoles: 'ready',
  locationName: 'Home',
}

// A household member: the role is known and may not change the catalog.
export const READ_ONLY_SETTINGS: QuickUpdateSettingsAccess = {
  canEdit: false,
  showReadOnlyNote: true,
  scope: 'household',
  plan: () => EMPTY_PLAN,
  readsFailed: false,
  canEditLocation: () => true,
  locationRoles: 'ready',
  locationName: 'Home',
}

// The recipes or the item's stock rows are not read yet: no plan.
export const LOADING_SETTINGS: QuickUpdateSettingsAccess = {
  canEdit: true,
  showReadOnlyNote: false,
  scope: 'device',
  plan: null,
  readsFailed: false,
  canEditLocation: () => true,
  locationRoles: 'ready',
  locationName: 'Home',
}
