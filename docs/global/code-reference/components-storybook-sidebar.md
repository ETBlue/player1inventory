# Storybook sidebar tree

> Full text of the *Storybook sidebar* rule in `apps/web/src/components/CLAUDE.md`. Owner
> decision 2027-01-01 ("option A"): the story `title`s changed first. A second owner
> decision (2027-01-02) moved the folders to match: each folder in `src/components/` is one
> group. This is a developer rule, not a design rule, so it is not in the design guide.
> **Keep it current:** when you add a group, update this file, the guard and `storySort`. Paths like `src/` mean `apps/web/src/`.

## The rule: one rule per level

Each level of the sidebar sorts by ONE rule. A level never mixes two rules (for example
"what kind" and "which screen").

| Level | Rule | Values |
|---|---|---|
| 1 | What kind of thing it is | `Foundations`, `UI Library`, `Components`, `Pages` (in this order) |
| 2 under `Components` | Which data the component shows | the groups below |
| 2 and deeper under `Pages` | The URL route | one entry per route file |
| Last | The component, then its stories | `Item/ItemCard/Pantry` |

### Level 1

| Group | What goes in | Today |
|---|---|---|
| `Foundations` | Design tokens | `Colors` (`src/stories/Colors.mdx`): one docs page that links to the design guide *Tokens › Colors*, the one place with the swatches (owner, 2027-01-01) |
| `UI Library` | shadcn/ui primitives in `src/components/ui/` | 14 files |
| `Components` | App components in `src/components/` (not `ui/`) | grouped by data |
| `Pages` | Route stories in `src/routes/` | follow the URL |

### `Components` groups

Order in the sidebar is the order of this table.

| Group | What goes in |
|---|---|
| `App Shell` | Mounted once around every page: `Layout`, `Navigation`, `Sidebar` (+ `HouseholdSidebar`, `UserSidebar`), `OfflineBanner`, `HouseholdChangedNotice`, `ClientTooOldScreen`, `PostLoginMigrationDialog` |
| `Shared` | No data of its own, used in two or more areas: everything in `components/shared/` (also `SelectAllCheckbox`, `SelectModeBar`, `SelectModeButton`) |
| `Account & Data` | The person's account and preferences, the data mode, import and export, access tokens: `AccountPanel`, `PreferencesPanel`, `ThemeCard`, `LanguageCard`, `DataModeCard`, `ExportCard`, `ImportCard`, `ImportLocationDialog`, `ConflictDialog`, `AccessTokenList`, `NewAccessTokenDialog`, `SettingsNavCard` |
| `Household` | Households, members, invites, the household name and danger zone |
| `Location` | Locations, their people, warnings and tree. Also `LocationSwitcher` (it shows locations) |
| `Item` | Items: cards, forms, dialogs, stock fields, item filters |
| `Tag` | Tags and tag types (+ `TagTreeLines`) |
| `Vendor` | Vendors |
| `Recipe` | Recipes |
| `Shelf` | Shelves |
| `Cart` | A vendor's cart at one location: `CartAmountDialog`, `VendorCartCard`, `CartDescriptionEditor` |
| `Notes` | Location notes (not the cart description) |
| `Reference` | Nutrients, effects and their sources (+ `EffectFilterAbout`, `EvidenceIcon`) |
| `Template` | The built-in template: the onboarding and "Add from template" steps, the item and store pickers, `AddFromTemplateCard`, `TemplateSuggestions` (template entries under a name field), `OnboardingWelcome` (its main choice is "use the template" or "start from scratch") |
| `Names & Suggestions` | Missing names and suggestions that a person reviews: `MissingNameLine`, `RejectedSuggestionLine`, `LinkSuggestionLine`, `NameProposalOption`, `VendorLinkSuggestionsNote` |

Generic pieces stay in `Shared` even when their name says "suggestion" or "name":
`SuggestionList` (a combobox list under any text field) and `AddNameDialog` (the "add with a
name" dialog for several entities).

### Rules for a new story

1. **Pick the group by the data the component shows, never by the screen it is on.** A
   component on the Settings screen that shows vendors goes in `Vendor`.
2. **A component with no data of its own that two or more areas use goes in `Shared`.**
3. **A different look per screen is a story inside the component**, not a new group:
   `Components/Item/ItemCard/Pantry`, `.../Shopping`, `.../Cooking`.
4. **`Pages` follow the URL.** One entry per route file: `Pages/Settings/Household/Vendors/Info`
   is `routes/settings/household/vendors/$id/index.tsx`. A list route is `List`, the
   `$id/index` route is `Info`, a settings root is `Home`.
5. **The folder follows the group.** Put the component in the folder of its group (see
   *Code folders* below).
6. A new group needs all four: a folder, the `COMPONENT_GROUPS` list and a `FOLDER_GROUPS`
   row in the guard, `storySort` in `.storybook/preview.tsx`, and the table above.

### `Pages` tree

```
Pages/
  Pantry                           routes/index
  Shopping/List, Shopping/Cart     routes/shopping/index, $vendorId
  Cooking                          routes/cooking
  Items/Detail/Info, Stock, Tags, Vendors, Recipes, Log    routes/items/$id/*
  Settings/Home                    routes/settings/index
  Settings/Access Tokens           routes/settings/access-tokens
  Settings/Household/
    Home, Members, Activity, Add from Template, Missing Names
    Locations/List, People, Items
    Tags/List, Info, Items
    Vendors/List, Info, Items, Notes
    Recipes/List, Info, Items, Notes
    Shelves/List, Detail Layout, Info, Filters, Items, Notes
  Onboarding                       routes/onboarding
  Join                             routes/join/$token
```

`Shelves/Detail Layout` is `routes/settings/household/shelves/$shelfId.tsx`, the layout
route around the shelf tabs. Its stories show which tabs a filter shelf and a selection shelf
get, and the "not found" state.

## The guard

`src/lib/storyTitles.guard.test.ts` walks every `*.stories.tsx` under `apps/web/src` and
checks that:

- the meta `title` starts with one of the four level-1 groups, and
- a `Components/` title has an allowed group and a component name after it, and
- the title is under the group of the story's folder (`FOLDER_GROUPS`), and
  `src/components/` has exactly one folder for each group (plus `ui/`).

It reads only the `title` key at the top level of the meta object (`const meta = {` or
`export default {`), skipping strings and comments. A story arg called `title` (for example
the link title in `LinkSuggestionLine.stories.tsx`) is not read. The guard does not check the
`Pages/` tree against the route files: that is still a review step.

It also checks every Storybook link (`?path=/story/<id>` or `?path=/docs/<id>`) in the
tracked `.md`, `.mdx`, `.astro` and `.mjs` files. A story id comes from the title and the
export name, so a title rename breaks the links to it. The guard builds the ids the way
Storybook does (`sanitize(title)--sanitize(startCase(exportName))`). On 2027-01-01 the
built ids matched every story in `storybook-static/index.json`. A `--docs` id is valid only
for a file with `autodocs`; no story file has it today, so link to a story, not to `--docs`.

## Code folders

Each folder in `src/components/` holds one group. The folder and the group always agree.

| Folder | Storybook group |
|---|---|
| `ui/` | `UI Library` (shadcn/ui primitives, flat files) |
| `app-shell/` | `App Shell` |
| `shared/` | `Shared` |
| `account/` | `Account & Data` |
| `household/` | `Household` |
| `location/` | `Location` |
| `item/` | `Item` |
| `tag/` | `Tag` |
| `vendor/` | `Vendor` |
| `recipe/` | `Recipe` |
| `shelf/` | `Shelf` |
| `cart/` | `Cart` |
| `notes/` | `Notes` |
| `reference/` | `Reference` |
| `template/` | `Template` |
| `names/` | `Names & Suggestions` |

A component with no story goes in the folder of the data it shows, too. The pantry page
views have no story: `PantryListView` is in `item/`, the recipe, shelf and vendor views are
in `recipe/`, `shelf/` and `vendor/`. `MissingNamesCount` and `LinkSuggestionsCount` are in
`names/`. Tests that render the whole pantry page through the router live beside the route,
as `src/routes/index.<topic>.test.tsx`.

`scripts/move-component-folders.mjs` made the move of 2027-01-02. It is kept as a record.
