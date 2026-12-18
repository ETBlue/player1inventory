import {
  Activity,
  ChefHat,
  FlaskConical,
  History,
  Languages,
  Link2,
  type LucideIcon,
  MapPin,
  ShelvingUnit,
  SlidersHorizontal,
  Store,
  Tags,
  Users,
} from 'lucide-react'

/** The path of one household settings page (a list page or General). */
export type HouseholdSettingsPath =
  | '/settings/household'
  | '/settings/household/members'
  | '/settings/household/locations'
  | '/settings/household/shelves'
  | '/settings/household/vendors'
  | '/settings/household/recipes'
  | '/settings/household/tags'
  | '/settings/household/nutrients'
  | '/settings/household/effects'
  | '/settings/household/names'
  | '/settings/household/link-suggestions'
  | '/settings/household/activity'

export interface HouseholdSettingsPage {
  to: HouseholdSettingsPath
  /** The page's name: the sidebar link, the accordion card and the title. */
  labelKey: string
  /** The line under the name on the mobile `/settings` accordion card. */
  descriptionKey: string
  icon: LucideIcon
  /**
   * When the sidebar marks the link active. General is active only on
   * `/settings/household` itself; a section is active on its list path.
   */
  exact: boolean
  /** Local mode has no such page (no members, no activity log). */
  cloudOnly: boolean
  /** Shown only when `usePermissions().canReadActivity` is true. */
  readsActivity: boolean
  /**
   * The link shows the number of missing names (catalog templates plan PR
   * T3), through `MissingNamesCount`.
   */
  countsMissingNames?: boolean
  /**
   * The link shows how many household versions of this kind have a changed
   * built-in value (catalog templates design 10.2.4, plan PR N3), through
   * `BuiltInChangedCount`.
   */
  countsBuiltInChanged?: 'nutrient' | 'effect'
  /**
   * The link shows the number of waiting link suggestions (vendor links
   * design 4.7, plan PR V2b), through `LinkSuggestionsCount`.
   */
  countsLinkSuggestions?: boolean
}

/**
 * The household settings pages, in the order the design lists them. ONE
 * list for three places, so they cannot drift apart:
 *
 * - the desktop household sidebar (`HouseholdSidebar`),
 * - the mobile `/settings` accordion (`routes/settings/index.tsx`),
 * - the title switcher of these pages (`HouseholdPageTitle`, 2026-12-10).
 *
 * Members (households H5b task G.9) is second, cloud only. Missing names
 * (catalog templates plan PR T3) comes after Tags, in both modes, with a
 * count. Nutrients and Effects (plan PR N3, design 10.9) come between Tags
 * and Missing names. Suggested links (vendor links plan PR V2b) comes
 * after Missing names, cloud only, with the count of waiting suggestions.
 * Activity (H6 task
 * J.6) is last, cloud only, and only for `canReadActivity`. **Switch to…**
 * (H7 task L.4) is not a page, so it is not in this list.
 */
export const HOUSEHOLD_SETTINGS_PAGES: readonly HouseholdSettingsPage[] = [
  {
    to: '/settings/household',
    labelKey: 'settings.household.general.label',
    descriptionKey: 'settings.household.general.description',
    icon: SlidersHorizontal,
    exact: true,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/members',
    labelKey: 'settings.household.members.title',
    descriptionKey: 'settings.household.members.description',
    icon: Users,
    exact: false,
    cloudOnly: true,
    readsActivity: false,
  },
  {
    to: '/settings/household/locations',
    labelKey: 'settings.locations.label',
    descriptionKey: 'settings.locations.description',
    icon: MapPin,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/shelves',
    labelKey: 'settings.shelves.label',
    descriptionKey: 'settings.shelves.description',
    icon: ShelvingUnit,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/vendors',
    labelKey: 'settings.vendors.label',
    descriptionKey: 'settings.vendors.description',
    icon: Store,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/recipes',
    labelKey: 'settings.recipes.label',
    descriptionKey: 'settings.recipes.description',
    icon: ChefHat,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/tags',
    labelKey: 'settings.tags.label',
    descriptionKey: 'settings.tags.description',
    icon: Tags,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
  },
  {
    to: '/settings/household/nutrients',
    labelKey: 'settings.nutrients.label',
    descriptionKey: 'settings.nutrients.description',
    icon: FlaskConical,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
    countsBuiltInChanged: 'nutrient',
  },
  {
    to: '/settings/household/effects',
    labelKey: 'settings.effects.label',
    descriptionKey: 'settings.effects.description',
    icon: Activity,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
    countsBuiltInChanged: 'effect',
  },
  {
    to: '/settings/household/names',
    labelKey: 'missingNames.title',
    descriptionKey: 'missingNames.description',
    icon: Languages,
    exact: false,
    cloudOnly: false,
    readsActivity: false,
    countsMissingNames: true,
  },
  {
    to: '/settings/household/link-suggestions',
    labelKey: 'linkSuggestions.title',
    descriptionKey: 'linkSuggestions.description',
    icon: Link2,
    exact: false,
    cloudOnly: true,
    readsActivity: false,
    countsLinkSuggestions: true,
  },
  {
    to: '/settings/household/activity',
    labelKey: 'settings.household.activity.title',
    descriptionKey: 'settings.household.activity.description',
    icon: History,
    exact: false,
    cloudOnly: true,
    readsActivity: true,
  },
]

/**
 * The pages a person sees, in list order. Local mode has no Members and no
 * Activity; in cloud, Activity shows only with `canReadActivity`.
 */
export function visibleHouseholdSettingsPages({
  mode,
  canReadActivity,
}: {
  mode: 'local' | 'cloud'
  canReadActivity: boolean
}): HouseholdSettingsPage[] {
  return HOUSEHOLD_SETTINGS_PAGES.filter(
    (page) =>
      (mode === 'cloud' || !page.cloudOnly) &&
      (canReadActivity || !page.readsActivity),
  )
}
