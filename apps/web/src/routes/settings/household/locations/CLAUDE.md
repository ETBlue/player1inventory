### Location Management

Location CRUD at `/settings/household/locations`. A **Location** is a place the user stocks things — a home, a second home, a storage unit. It is the scoping unit for all stock-bearing data: every `ItemStock`, `InventoryLog`, and `ShoppingCart` belongs to exactly one location.

**`Location` type** (`packages/types/src/index.ts`): `id`, `name`, `order`, `isDefault?`, `createdAt`, `updatedAt`. `isDefault` is optional and **local only** since households task 3.12: cloud rows never carry it. **Both modes** — local is the Dexie `locations` store (`isDefault` added in v18, see `src/db/CLAUDE.md`); cloud is the Prisma `Location` model behind `apps/server/src/schema/location.graphql`, added in cloud-locations PR 1.

**Sub-locations (sub-locations plan PR W1a).** The list, the switcher and the location page's switcher show the locations as a foldable tree (`useLocationTreeRows`); a drag reorders among the rows of one parent only (`reorderAmongSiblings`, `lib/locationTreeRows.ts`). Rules: design guide *Patterns › Entity Switcher* (location rows) and `docs/features/locations/2026-12-25-sub-locations-design.md`, 4.2 and 4.6.

**Local mode has a default location; cloud mode does not** (households task 3.12).

| | Local | Cloud |
|---|---|---|
| Default location | "My Home", `isDefault: true`, id `DEFAULT_LOCATION_ID = 'local'` | none. Rows carry no `isDefault`: the `GetLocations` document stopped selecting it. The server still declares the field until task 3.14 |
| Can a row be deleted? | every row except the default. `LocationList` shows a `Lock` icon instead of the drag handle, its Info tab has no Delete, and `deleteLocation` (Dexie) throws if called anyway | every row, the household's **last** location too (since households H5 task F.7, owner answer O8). Until then the server refused the last one with the error code `LAST_LOCATION` (decision H13). With no location, Pantry, Shopping and Cooking show the empty screen (`NoLocationsGate`, see `routes/CLAUDE.md`) |
| Fallback when the active id names no location | the `isDefault` row, then the first row | the **first** location. The server returns the list by `order` |

`LocationList` locks a row only when `location.isDefault === true`. Never read the flag as a plain boolean: it is `undefined` on every cloud row.

**The list shows every role's view (households H5 task F.3).** The page reads
`useHouseholdLocations()`, not `useLocations()`. In cloud that is the
`householdLocations` query: an owner or manager gets EVERY location of the
household, with `myRole: null` where they have no role; a household member gets the
same list as the switcher. The switcher keeps `useLocations()` (only locations with a
role). What each row shows and allows:

| | Who | Source |
|---|---|---|
| role text ("Organizer", "Participant", "Viewer"; `roles.location.*`) | cloud only (`showRoles`) | the row's `myRole` |
| "No access" (`settings.locations.noAccess`) | cloud, a row with `myRole: null` | the row |
| "No organizer" (`settings.locations.noOrganizer`) | cloud, a row with `hasOrganizer: false` | the row |
| Delete (on the location's Info tab) | household `owner` or `manager` (`canManageLocations`) | `usePermissions()` |
| drag handle | every household role (`canReorderLocations`, households H7b decision T78: the order is the person's own), and only while **Sort by** is **Custom** | `usePermissions()` and `useLocationSort()` |
| **Sort by** (`LocationSortSelect`, households H7b task M.4), in row 2 under the top bar since 2026-12-07. Since issue #539 it looks like the item lists' Sort by: a ghost button with the current sort, and the text "Sort by" only from `lg` up (design guide, *Patterns › List Toolbars*, *Sort by in the second row*). It stays a Radix `Select` (a `combobox` named "Sort by") | everyone. Cloud: Custom, Name, Last updated, Last visited, saved per person (`myLocationSort` / `setLocationSort`). Local: Custom and Name only, in `localStorage['location-sort']` (owner decision O54-B) | `useLocationSort()` |
| Rename | not on the list since 2026-12-07 (owner request): the name is edited on the location page, see *The location page* below. Who may: `organizer` of THAT location (`isOrganizerAt`) | `usePermissions()` |
| Add | everyone (the server asks household `member`) | — |
| the name is a link to the location page, `/settings/household/locations/$id`, named "Open {name}" (`settings.locations.open`) | cloud: a household `owner` or `manager` on every row, "No access" rows too (owner decision O24-A); anyone else only where they hold a role. Local: every row, the default one too, since 2026-12-07 (the page holds the name field; until then local had no page, decision T41) | `usePermissions().canOpenLocationPage`, passed as `LocationList`'s `canOpen` (households H5c task H.6) |

**The page sorts the rows itself** (households H7b, decision T81): `useLocationSort().sorted`
calls `sortLocations` (`lib/locationSort.ts`) with the person's sort and the app language.
Names sort through `compareNames` (`lib/nameCollator.ts`, catalog names task D.1): Zhuyin
order for `tw` where the browser supports it (stroke count otherwise), and numbers by value
in both languages. The switcher uses the same hook (owner decision O53-A). In cloud,
each list's `order` is the row's place in the list the server sent, not the cached field
(`useLocations`, `useHouseholdLocations`): both lists share one `Location` entity, and
their positions differ when the settings list holds "No access" rows.

**A reorder sends every row of this list.** Since H5 task F.2 the server refuses a list
that leaves out a location of the household (`BAD_USER_INPUT`), so an owner or manager
with a "No access" row could not reorder until this page moved to `householdLocations`.
Since H7b the order is per person (decision T78): the server saves it for the caller
only, and a household `member` may reorder their own list.
`useReorderLocations` writes the server's answer into `GetLocations` and puts the
cached `GetHouseholdLocations` rows in the order that was sent, because the answer holds
only the caller's own locations. Create, rename and delete refetch
`GetHouseholdLocations` by name.

**Only the NAME is a link, not the whole row** (households H5c task H.6). The drag handle stays a separate button (Rename was one too until 2026-12-07, Delete until owner review round 4 of #729). Only the handle carries the drag listeners: the link must never get them, because dnd-kit's `KeyboardSensor` starts a drag on Space or Enter on any element that has them (a mouse click cannot show it, the `PointerSensor` waits for an 8 px move). The name is underlined at rest, like the links in `MemberList`, with `underline-offset-2`: the name has `truncate`, which clips it to its 17.5 px line box, so the `underline-offset-4` it had from H.6 to 2026-12-07 drew the line outside the box and no underline showed (measured in Chromium at 390 px). An owner's or manager's "No access" row links too: its page shows names and roles, never the location's stock, carts or logs (O24-A). A household `member` never gets a "No access" row from the server; if one came, it would not be a link. Location names render as stored, in the link too.
The role text has a visually hidden prefix, `settings.locations.yourRole` ("Your role:"), so
a screen reader says "Kitchen, Your role: Viewer", not "Kitchen Viewer". The `<ul>` has no
`role="list"`: Biome refuses it (`noRedundantRoles`), so Safari with VoiceOver may not
announce it as a list.

**A refused reorder shows a toast** (`handleReorder`), chosen by the error code. The hook
(`useReorderLocations`) decides what to reload by the same code:

| Error | Toast (`settings.locations.*`) | The hook reloads |
|---|---|---|
| `BAD_USER_INPUT` (the list was not the household's full set) | `reorderError`: "The location list changed. Reloading it now. Try again." | `GetHouseholdLocations` and `GetLocations` |
| `FORBIDDEN` (since H7b: the list holds a location that is no longer in the caller's own list, after a lost role or a lower household role) | `reorderError` | `GetHouseholdLocations`, `GetLocations` and `GetHousehold`. Until H7b this was "no longer an owner or manager", with `reorderFailed` and only `GetHousehold` |
| `OfflineWriteError` | none from the page (the same rule as delete) | nothing |
| anything else (a network error) | `reorderFailed` | nothing |

No toast once the page has unmounted (a `mounted` ref): it would talk about a list the user
no longer sees. The reload still runs. Until the review of H5 task F.4, every refusal except
offline showed "… It has been reloaded …" and reloaded both lists, which was untrue for a
network error or `FORBIDDEN`, and too early even for `BAD_USER_INPUT` (the reload had only
started).

**While the first cloud load runs, the page shows `LoadingSpinner`**, not the empty state.
Before the review of H5 task F.3 it showed "No locations yet" until the list answered.

**Delete is on the location's Info tab** (`LocationDeleteAction` in `$id/index.tsx`, owner review round 4 of #729; until then each list row had it). It looks like the vendor and tag Info tabs' Delete: a full-width button under the form, in local mode and in cloud. Hidden for the local default and for a household `member`. The confirm keeps the old words and `NotesDeletedToo`. After the delete the page goes back to the Locations list with `replace`. `ActiveLocationProvider` moves the active location off a deleted one.

**Sub-locations (PR W1b).** A location with sub-locations: the confirm adds `SubLocationsDeleteChoice` ("Move them up", the default each time, or "Delete them too"). A sub-location may also be deleted by an organizer of its top (N2). The location Info form has **Parent location** (`ParentLocationField`): part of the draft, moved by the top bar Save (`LocationInfoFields`, `useLocationMove`). Save plans first; when access changes it opens `MoveLocationConfirm` and writes nothing; then the name and description, then the move. The Add location dialog of Settings › Locations has the same field (`newLocationParents`), so a sub-location is created there; the tree changes only through these two fields, like a tag's parent (owner review round 2 of #732). A sub-location's People are read only. Settings › Locations has **Levels inside a location** (`LocationDepthSetting`); local backups carry it as `maxLocationDepth`. Rules: design guide *Patterns › Permissions* and *Components › Dialog*; code: `docs/global/code-reference/components-household-location.md`, `hooks-location-stock.md`.

**Warnings (PR W3).** The location page has **Warnings** (`LocationWarningSettings`): three switches and the "Not checked" days, in the same draft and Save as the name; an organizer changes them, anyone else sees them read only. The warning icon (`LocationWarningMark`, counts from `useLocationWarnings`) shows on the list rows and the title list; the page's top bar has a warning button left of Save that opens a warning panel (`useLocationWarningPanel`). Rules: design guide *Components › Icons* and *Patterns › Notes*, *The warning panel*; code: `docs/global/code-reference/components-household-location.md`, `hooks-location-stock.md`.

**A failed delete shows a toast** (`handleDelete` in `LocationDeleteAction`). The action catches the error itself, so `DeleteButton` adds no second message:

| Error | Toast (`settings.locations.*`) |
|---|---|
| `OfflineWriteError` (cloud, no network) | none from the page. `offlineWriteLink` (`src/apollo/offlineWriteLink.ts`) has already shown `pwa.writeBlocked` before it rejects, so the page returns early instead of adding a second toast |
| anything else (another code such as `FORBIDDEN`, a Dexie error) | `deleteError`: "Could not delete {location}. Please try again." The page stays open |

Until households H5 task F.7 the table had a `LAST_LOCATION` row with its own text
(`deleteLastError`, "You cannot delete your last location. Add another location first.").
F.7 deleted the row and the key. An older server that still answers `LAST_LOCATION` (the
deploy window) gets the general `deleteError`.

Before task 3.12 the page called `deleteLocation.mutate(location.id)` with no `onError`, so a refused delete showed nothing.

`DEFAULT_LOCATION_ID = 'local'` still exists (exported from `@/types`). It is the id of the local default only. In local mode the default is also not derivable from `order`: `LocationList` disables dragging *of* the default row, but dnd-kit's `disabled` only stops that row being picked up — another row dragged above it still displaces it.

**Operations** (`src/db/operations.ts`): `getLocations` (ordered by `order`), `createLocation(name)` (appends after the current max `order`), `updateLocation(id, updates)`, `deleteLocation(id)`, `reorderLocations(orderedIds)`.

**Delete cascade (local).** `deleteLocation` refuses the default location (`if (location.isDefault) throw`), then removes everything scoped to the location being deleted:
- its `itemStocks` rows (`where('locationId')`),
- its `inventoryLogs` (`where('locationId')`),
- its shopping carts (`id` prefixed `${locationId}:`) and every `cartItem` in them,
- finally the `locations` row itself.

Global `Item`s are **not** touched — an item stocked only in the deleted location survives as an orphan (see below). If the deleted location was the active one, `useActiveLocation` falls back to the **`isDefault`** location (local) because the stored id no longer matches any location.

**Delete cascade (cloud).** Postgres `ON DELETE CASCADE` removes the location's `ItemStock` rows and — since PR 3a gave both tables a `locationId` with the same rule — its `Cart` rows (and their `CartItem`s, which cascade from `Cart`) and its `InventoryLog` rows. That matches what local mode deletes. What does NOT match is the client cache: the cloud mutation refetches only the two location lists (`GetLocations`, and `GetHouseholdLocations` by name since H5 task F.3), so `AllCarts` / `AllCartItems` / `ItemLogs` observers can still hold deleted rows. **No reader can reach those rows**, which is why they are not refetched — each of the three is narrowed by location before anything renders it (checked 2026-10-07; this had been recorded as an open gap). That narrowing is by LOCATION and so does not cover a household switch. See the comment on `useDeleteLocation` for why `PantryData` / `ItemStocksForItem` are deliberately left off that list.

**Un-stocking one item** is the narrower counterpart, `removeItemFromLocation(itemId, locationId)` — see the "Orphan items" section below and `src/routes/items/CLAUDE.md` for the Stock-tab UI that calls it.

**Hooks** (`src/hooks/useLocations.ts`): `useLocations` (the switcher's list), `useHouseholdLocations` (this page's list, H5 task F.3), `useCreateLocation`, `useUpdateLocation` (takes `{ id, updates }`), `useDeleteLocation`, `useReorderLocations`; and `usePermissions` (`src/hooks/usePermissions.ts`) for who may drag, delete and rename. **Dual-mode** — local reads/writes Dexie, cloud runs the `GetLocations` / `GetHouseholdLocations` / `CreateLocation` / `UpdateLocation` / `DeleteLocation` / `ReorderLocations` operations. Two cloud-contract details are easy to get wrong: `UpdateLocationInput` is **name-only** (reordering must go through `useReorderLocations`, and the cloud branch throws on an `order` update rather than dropping it), and `reorderLocations` returns `[Location!]!`, whose result the cloud branch writes straight into the `GetLocations` cache entry. A refused reorder refetches both lists by name. See `src/hooks/CLAUDE.md`.

**Active location** (`src/hooks/useActiveLocation.tsx`): a React Context exposing `{ activeLocationId, setActiveLocationId, activeLocation }`, persisted in localStorage under the per-mode key `active-location-id:<mode>`, falling back, when the stored id names none of the loaded ones, to the `isDefault` location in local mode and to the first location in cloud mode. `ActiveLocationProvider` is mounted in `__root.tsx`. It also bootstraps the location's shopping carts (`bootstrapCarts`) whenever the active id changes. See `src/hooks/CLAUDE.md` for the full list of hooks that thread it.

**Route**: `src/routes/settings/household/locations.tsx` (layout) + `src/routes/settings/household/locations/index.tsx` (list) + `src/routes/settings/household/locations/$id.tsx` (the layout of the page of one location: Back, the title switcher, the Save slot, the leave guard; `useLocationLayout`) + `$id/index.tsx` (its Info tab: the name in both modes, the people in cloud, below) + `$id/items.tsx` (its Items tab, since PR W2, below). Since PR W1 of the location items tab plan; the URL did not change. **Two header rows** (`ListHeaderRows`, since 2026-12-07, owner request: "the same as the 2nd row in item list pages"), the same at every width: row 1 is the back button (mobile only, `lg:hidden`, because on desktop the household sidebar has Back), the title (`flex-1`) and an **Add** button opening `AddNameDialog`; row 2 is **Sort by** in `<Toolbar variant="row2">` (no background, no line). Then the header's 1px line. Until 2026-12-07 Sort by sat in row 1 next to Add, and a Rename button on each row opened `AddNameDialog` with a Save label. Tests: `index.test.tsx` (*user sees Sort by in the second row*, read through `data-toolbar-row`). Linked from the household sidebar (`src/components/app-shell/Sidebar/HouseholdSidebar.tsx`) and the mobile `/settings` accordion (`src/routes/settings/index.tsx`), both with the `MapPin` icon and `settings.locations.label`/`.description`.

**Components**:
- `src/components/location/LocationList/LocationList.tsx` — the reorderable list. One `Card` per location: drag handle (or `Lock` for the local default) · `MapPin` + name + a "Default" hint · the fold button when the list has sub-locations. Every card is at least 40 px tall (`min-h-10`, issue #541). Until owner review round 4 of #729 the rows had Delete, and a row without it had a spacer of its size. Tested in `LocationList.stories.test.tsx` (the class) and `e2e/tests/settings/locations.spec.ts` (the real heights at 390 px). The rename pencil and the `onRename` / `canRename` props were removed on 2026-12-07. A cloud row is never the default, so every cloud row has a drag handle (stories `CloudLocations` and `CloudLastLocation`). Drag-reorder via `@dnd-kit` with `PointerSensor`/`TouchSensor`/`KeyboardSensor`, mirroring `ShelfList`; keyboard instructions live in an `sr-only` paragraph (`settings.locations.dragInstructions`). Names render **as stored** — no `capitalize`, in the row label or the drag overlay. Location names are user-specified and may carry intentional casing ("iHerb pantry", "my Garage"), so they follow the vendor-name exception in the root `CLAUDE.md` "Name Display Convention" rather than the item/tag/recipe title-case rule. This matches `LocationSwitcher`, so the same location reads identically in the sidebar and here.
- `src/components/location/LocationSwitcher/LocationSwitcher.tsx` — the global active-location selector mounted on the pantry/shopping/cooking toolbars, with a trailing "Manage locations" item linking here. Documented in `src/components/CLAUDE.md`.

**Orphan items.** Removing an item from a location (Stock tab) or deleting a location never deletes the global `Item`. An item with no `ItemStock` rows left is an **orphan**: hidden from the pantry (`getStockedItems` filters on `ItemStock`), still present in the catalog (`getAllItems`), and therefore still findable in the pantry Add combobox — selecting it there re-stocks it via copy-on-add. `deleteItem` remains the only way to remove an item everywhere.

**i18n**: `settings.locations.*` in `src/i18n/locales/{en,tw}.json`.

**Tests**: `src/routes/settings/household/locations/index.test.tsx` (route, local, incl. no role text, a link on every name in local mode, no rename button, Sort by in row 2), `index.cloud.test.tsx` (route, cloud: deleting the last location, an older server's `LAST_LOCATION` getting the general toast, the general one, no second toast when offline, the roles of H5 task F.3, the reorder refusal and the loading state, and since H5c task H.6 the links: a manager's "No access" row links, a member's links follow their roles, a click opens the people page; Space on the focused name starts no drag and Enter opens the people page, which fails if the link carries the drag listeners; and a reorder still works with links on every row), `components/location/LocationList/LocationList.stories.test.tsx` (story `ManagerWithPeopleLinks`; a list with no `canOpen` has no link), `index.stories.tsx` + `index.stories.test.tsx` (stories + smoke), location operations/cascade in `src/db/operations.test.ts`, E2E in `e2e/tests/location-switcher.spec.ts` and `e2e/tests/settings/locations.spec.ts`.

### The location page: the name (both modes, since 2026-12-07)

Owner request 2026-12-07: "move name input from edit dialog to settings page. remove the
edit button in the list view and location page top bar. add a save button to location
page top bar instead." The pattern is in the design guide, *Patterns › Forms*, *Save in
the top bar*.

| Part | What |
|---|---|
| top bar | Back (`settings.locations.people.back`), the stored name as the `h1` (no `capitalize`), and **Save** (`TopBarSaveButton`, `components/shared/`; the Info tab portals it into the layout's `saveSlot`). Since 2026-12-10 the name is an `EntitySwitcher` (`kind="location"`, see *The title switcher* below) |
| the field | `LocationNameField` (`components/location/LocationNameField`), the first block of the page: label `common.nameLabel`, placeholder `settings.locations.namePlaceholder`. It is the only input of its `<form>`, so Enter saves |
| Save off | while the TRIMMED name equals the stored name, while the field is empty (it shows `validation.required` under it, named by `aria-describedby`), and while a save runs (a spinner) |
| Save | `useUpdateLocation().mutateAsync({ id, updates: { name: trimmed } })`. Then the page stays. The heading shows the new name at once (`savedName`, kept until the list read again holds it). A failure: `showSaveError` (the usual toast; none offline), and the field keeps what was typed |
| Back with a change | `useDetailLeaveGuard` + `UnsavedChangesDialog`, the same as the tag, vendor, recipe and shelf pages. The dialog's Save runs the same `save`, then goes Back |
| who gets the field and Save | cloud: `isOrganizerAt(id)` (the server asks `organizer`), and not on the no-access screen. Everyone else sees the name field READ ONLY (`LocationNameField readOnly`) and no Save, since 2026-12-09 (design guide *Read only, never hidden*; the name was in the heading only before). The no-access screen shows no field (`showFields`). Local: every location, the default "My Home" too |
| local mode | `LocalLocationPage`: the same frame with no people, no Leave, no danger zone. An id no location has redirects to the list. Until 2026-12-07 every local URL redirected to the list (decision T41) |

Both modes share the layout (`$id.tsx`) and one block of fields, `LocationInfoFields` in `$id/index.tsx`. The title shows the name just saved at once through the layout's `savedName`. The local and the cloud
`updateLocation` trim the name too, so in local mode the page's own trim cannot be told
apart by a test (measured); the cloud test reads the variables the page sends.

Removed on 2026-12-07: the Rename pencil in this page's top bar and on each list row, the
two rename `AddNameDialog`s, and the keys `settings.locations.renameTitle` and
`settings.locations.renameLabel`. `AddNameDialog` stays for **Add**.

Tests: `$id/index.test.tsx` (local: Save off until a change, the trimmed save, Enter, an empty
name, the default location, a failed write, Back with and without a change, an unknown
id), `$id/index.cloud.test.tsx` (*the name*: an organizer saves the trimmed name, an empty name
sends nothing, a refused rename keeps the field, an owner with no role gets no field and no
Save; and a participant gets neither), `$id/index.stories.test.tsx` (`OrganizerView` has the
field, `ParticipantView` not), `index.stories.test.tsx` (`LocalLocationPage`),
`components/location/LocationNameField/` (stories and smoke tests). E2E:
`e2e/tests/settings/locations.spec.ts` (*user can rename a location*, both modes) and the
local scans in `a11y.spec.ts` (light with Save on, dark with the field error).

### The people page of one location (cloud, households H5c task H.5)

`/settings/household/locations/$id` (`$id.tsx` layout, `$id/index.tsx` Info tab). Plan:
`docs/global/permissions/2026-11-19-households-plan-h5c.md`, Task H.5. Server fields:
`locationPeople`, `setLocationRole`, `removeLocationRole`, `leaveLocation` in
`apps/server/src/schema/location.graphql`. Hooks: `hooks/useLocationPeople.ts`
(`hooks/CLAUDE.md`).

**Local mode has no people** (decision T41): its page shows the name only (above).
It is a household detail page, so it is full-screen on every screen size
(`isFullscreenPage`), with its own **Back to locations** button. Since 2026-11-30 it is a
button that follows the one Back rule (`useAppNavigation('/settings/household/locations')`,
`lib/backTarget.ts`, design decision 10): it returns to the page the user opened it from,
and with no history to the Locations list. Before, it was a fixed link to the list. The
navigation after **Leave** still goes to the list: that is not a Back.

Top to bottom: Back and the location name (as stored, no `capitalize`; `people.unnamed`,
"Location", when the name is not known: a member with no role, an unknown id, or a failed
`GetHouseholdLocations`), and **Save** for an organizer of the location (since 2026-12-07; a Rename button before); the name field (organizer only); the **No organizer** note; **People**; **Add person**;
**Leave location**; the **Danger zone** with **Remove all items** (organizers only, households
H6 task J.7).

| Who | Sees |
|---|---|
| household owner or manager | every location's page, also one with No access (owner decision O24-A). A role picker with all three roles and Remove on every row but their own (their own row has the picker only; they use Leave). Add person with all three roles. The No organizer action sentence |
| location organizer who is a household `member` | the people. On a participant or viewer row: a picker with participant and viewer, and Remove. On an organizer row, their own included: nothing (Review Focus 1). Add person with participant and viewer. The name field and Save. Leave |
| location participant or viewer | the people and roles, and Leave (O24-A). No picker, Remove, Add person, name field or Save |
| anyone else (a household `member` with no role there) | "You do not have access to this location." (`people.noAccess`) and Back. Decided by `locationPeople`'s `FORBIDDEN` |

- **Which control shows comes from `usePermissions().canChangeRole`**, the shared rule
  `canChangeLocationRole` (decision T33). The picker lists the current role plus every role
  the rule allows (`roleChoices` in `components/location/LocationPeopleList`); with no other
  role allowed, the role is plain text. The server checks every write.
- **No organizer** (`hasOrganizer: false` on the `GetHouseholdLocations` row): the title
  `settings.locations.noOrganizer` and `people.noOrganizerNote` for everyone who sees the
  page (O26-A); `people.noOrganizerAction` only for an owner or manager.
- **A role change** shows the picked role at once, and the picker is disabled until the
  change and its reads are done (`pendingRoles`). Before the review of H.5 the picker jumped
  back to the old role until the list was read again, and a second pick could be sent.
- **Add person** shows when the caller may give at least one role. It lists the household
  members (`HouseholdMembers`, read only then) who are not on the people list, in the members
  list's order (T43). With nobody left: `people.noOneToAdd`, and no button. When
  `HouseholdMembers` fails: `people.membersLoadError` and Retry, not silence. The dialog's
  Person select starts on the placeholder `people.choosePerson`.
- **Leave location** shows when `roleAt(id) !== null` (the switcher's list). The only
  organizer's confirm adds `people.leaveOnlyOrganizer` (O25-A). After the leave an owner or
  manager stays on the page, and focus moves to the **People** heading (the Leave button
  is gone); anyone else goes to the list.
- **Remove all items** (households H6 task J.7, decision T55) is in a **Danger zone**
  section at the bottom (`components/location/LocationDangerZone`). It shows to an
  ORGANIZER of this location only (`usePermissions().canRemoveAllItems`), whatever the
  household role: an owner or manager with no role here does not see it. It shows only when
  the page knows the location's stored name, because the confirm asks the person to type it
  exactly (case and spaces). It deletes the stock rows and cart rows of this location; the
  location, its carts, people, roles, logs and the catalog stay. A refused remove keeps the
  dialog open with `common.deleteFailed` inside it. The hook (`useRemoveAllLocationItems`)
  reads every active list again and marks no lost location. Tested in
  `$id/index.cloud.test.tsx` (*Remove all items*) and the component's own test.
- **States**: the people loading → `LoadingSpinner`; `errorCode === 'FORBIDDEN'` → no access
  (the CODE, not `isError`: after a leave, or a live event after someone else removed the
  caller, Apollo keeps the old rows next to the error; pinned by "user who loses their role
  in another tab sees no access, and no old names"); any
  other failed read → `people.loadError` and **Retry** (`people.retry`).
- **Errors**: a refused write shows one toast, `people.error`, through `showSaveError` (none
  offline). A remove or leave the server answers `false` (already gone, decision T38) shows
  nothing. While a remove or leave runs, its button is replaced by `people.removing` /
  `people.leaving` in an `<output>`. After a Remove, focus moves to the **People** heading.
- **Nothing else of the location is read** (Review Focus 4): the page sends
  `LocationPeople`, and the household-wide `GetHouseholdLocations` and `HouseholdMembers`. An
  owner with No access sees names and roles, never stock, carts or logs.
- **Names render in the server's order** (organizers first, then by name, decision T39).
  The page does not sort again.
- Tests: `$id/index.cloud.test.tsx` (the real route tree, real Apollo hooks and the REAL
  `usePermissions`, through `MockedProvider` with a spy link that records every operation;
  every fixture holds two organizers, a participant, a viewer and a location the caller has
  no role on), `$id/index.test.tsx` (local mode: the name page), `components/location/LocationPeopleList/` and
  `components/location/AddLocationPersonDialog/` unit tests. Stories: `OwnerView`,
  `OrganizerView`, `ParticipantView`, `NoOrganizer`, `NobodyToAdd`. **Axe scans and E2E**:
  `e2e/tests/location-people.spec.ts` (cloud, households H5c task H.8), because
  `a11y.spec.ts` runs in `local` and `pwa` only, where this page does not exist. Its tests 8
  and 9 scan, light and dark, this page with No organizer, Add person, the Remove and Leave
  confirms, the name links on the list and the Members page's "No location roles" mark. Its
  tests 1 to 7 cover the page in two browsers on real SQL (see `e2e/CLAUDE.md`).

### Description (notes plan PR 6)

The location page has a Description field under `LocationNameField`. The top bar Save sends it
in the same `updateLocation`, only when it changed (`updates.description`; blank clears). A
person who cannot rename the location sees it read only, with
`common.descriptionReadOnly`, the empty description too (since 2026-12-09; before, only when
there was one). The Locations list shows it as a muted line under the name (and in
the drag overlay). Tests: `$id/index.test.tsx` (*description (local mode)*), `$id/index.cloud.test.tsx`
(*description (cloud)*: the organizer sends it with the name, a rename alone sends none, a
participant reads it), `$id/index.stories.test.tsx` (`ParticipantView`).

### The Items tab (location items tab plan, PR W2)

`$id/items.tsx`, the second tab of the location page (row 2: Info · Items). Every item of
the household; a tick means "stocked at THIS location". Design:
`docs/features/locations/2026-12-18-location-items-tab-design.md`, sections 3 to 5. What a
role sees: design guide `patterns/permissions.mdx`, *Who may do what*.

- **Read the location of the page, never the active one.** Data: `useItemsAtLocation(id)`
  (`hooks/useLocationItems.ts`); a tick is `isStockedHere`.
- Ticks are a draft (`useItemTickDraft`). Save is in the layout's slot (`useLayoutTabSave`
  with `useLocationLayout()`), so the layout's leave guard counts the draft.
- **Save writes once:** `useSetLocationItems` (local `setLocationItems` in one Dexie
  transaction; cloud the `setLocationItems` mutation). Never a loop of single writes.
- **A removal asks first** (`RemoveLocationItemsDialog`). `save()` then answers only when the
  confirm closes, so the unsaved dialog's Save waits for it. The cart counts use the same
  location filter as the delete (`parseCartId`).
- **The groups follow the SAVED list**, not the draft, so a row does not jump under the finger.
- No role at the location: the layout shows no tabs row, and `/items` redirects to Info.
- Create opens `NewItemDialog` with `catalogOnly: true`; the new item enters the draft ticked.

Tests: `$id/items.test.tsx` (local: tick and Save, the confirm, Cancel, Select all, the
leave dialog), `$id/items.roles.test.tsx` (participant, viewer, no role, organizer),
`$id/items.stories.test.tsx`, `components/location/RemoveLocationItemsDialog/`. E2E:
`e2e/tests/settings/locations.spec.ts` (*location Items tab*, local and cloud) and three scans
in `a11y.spec.ts`.

### The title switcher (since 2026-12-10)

Owner request 2026-12-10: "Settings > location page: add a dropdown switcher to the top
bar, like the Settings > shelf page." The rule is in the design guide, *Patterns › Entity
Switcher*.

| Part | What |
|---|---|
| rows | the location pages the person can open from Settings › Locations: `useHouseholdLocations()` sorted by `useLocationSort().sorted`, kept where `usePermissions().canOpenLocationPage(id)`. A household owner or manager gets every location, "No access" ones too (O24-A); a household `member` only the locations where they hold a role. Local mode: every location |
| names | as stored (`normal-case`). The current row shows the page's own name (`savedName` after a save) |
| plain title | while the name is not known, and when the location is not one of the rows (the no-access screen) |
| a pick | `useDetailLeaveGuard().switchTo`: with an unsaved name or description the **Unsaved changes** dialog asks first; the switch replaces the history entry, so Back still goes to the list |
| state | the layout keys `LocationLayoutProvider` by the id, so the typed name, the saved name and the people's pending state start clean on the next location |

Tests: `titleSwitcher.test.tsx` (local: order, the check mark, the switch and Back, the
unsaved dialog and the clean field), `$id/index.cloud.test.tsx` (*title switcher*: an owner with
No access sees every location, a member only theirs, the no-access screen has no switcher).
E2E: `e2e/tests/entity-switcher.spec.ts` (local and cloud, with axe scans light and dark).
