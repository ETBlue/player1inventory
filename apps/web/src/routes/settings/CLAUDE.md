### Settings layout

Since households phase H1, every settings page except `/settings` itself lives under `/settings/household`
(plan: `docs/global/permissions/2026-10-31-households-plan.md`).

| Route | File | What it shows |
|---|---|---|
| `/settings` | `settings/index.tsx` | Desktop: `<Navigate to="/settings/household">`. Mobile: the bottom bar (Settings tab active) and a top bar with the title only, no Back (since 2026-12-05, owner request: it is one of the four bottom bar tab pages; from 2026-11-23 to then it was full-screen with a **Back** icon), then an accordion with three items: household, `account`, `preferences` (since MCP plan PR 3a; two items before, household and "Preferences"). All items start open (`defaultValue={['household', 'account', 'preferences']}`; since 2026-12-04, owner request; before that only the household item did), and the user can close each one. Nothing saves that choice (no `localStorage`, no URL), so every visit starts with all three open. The household item, labelled by `HouseholdLabel`, holds six `SettingsNavCard` links, seven in cloud mode: **Members** is second there (households H5b task G.9). Cloud mode has an eighth, **Activity**, after Tags (households H6 task J.6, `usePermissions().canReadActivity`; for every household role since 2026-12-09, owner or manager before). Cloud mode also ends the list with **Switch to…** (`HouseholdSwitcher variant="card"`, households H7 task L.4), for every household role; it is a button that opens a dialog (since 2026-12-10; a menu before), not a link. The account item (👤, labelled by `AccountLabel`: the Clerk name in real cloud mode, else "Account") holds `AccountPanel`: the account details card and the access tokens card in cloud mode (MCP plan PR 3b), then the data mode card. The preferences item (⚙ `Settings2`, "Preferences") holds `PreferencesPanel`: theme and language. |
| `/settings/household` | `settings/household/index.tsx` | A **Go back** icon on mobile only (`lg:hidden`, `useAppNavigation('/settings')`, since 2026-11-23), title "General" (`settings.household.general.label`, the label of its own sidebar link, in both modes, since 2026-11-23; it was `HouseholdLabel` before), then `HouseholdNameCard` (cloud only), `ExportCard`, `ImportCard` and, for the cloud owner only, `HouseholdDangerZone` (households H6 task J.7: Clear household, Delete all locations, Delete household, each confirmed by typing the household name exactly as stored) |

**The household name (households H3a task 3.13).** In cloud mode the 🏠 sidebar link, the
household sidebar heading (next to the Back icon, on desktop) and the mobile accordion
trigger all show the household's name. Local mode has no household and keeps "My data"
(`settings.household.title`); cloud mode shows "My data" too while the name loads. All three
render `HouseholdLabel` (see `components/CLAUDE.md`). The household page's own `<h1>` showed
it too until 2026-11-23; it now says "General", like the other household pages, which title
themselves with their sidebar label. The name is shown as stored, with no
`capitalize`. Only the household `owner` can rename it, in `HouseholdNameCard`; the server
checks the role too (`renameHousehold`, `apps/server/src/resolvers/household.resolver.ts`).
Tests: `settings/household/index.cloud.test.tsx` (the page title is "General", not the
name; the name card and the sidebar heading show the name with no `capitalize`); the local
tests stay in `index.test.tsx` and `settings/index.test.tsx`.
| `/settings/household/members` | `settings/household/members.tsx` | Cloud only (local mode: `<Navigate to="/settings/household">`). Every person and their household role; Invite, open invites, role control, Remove and Leave by role. See *The Members page* below. |
| `/settings/household/activity` | `settings/household/activity.tsx` | Cloud only (local mode: `<Navigate to="/settings/household">`). The household activity log, read only for every household role (since 2026-12-09; owner or manager before). See *The Activity page* below. |
| `/settings/household/names` | `settings/household/names.tsx` | Both modes. **Missing names** (catalog templates plan PR T3): every catalog row with a name in one language only, in both directions, with the template proposal. See *The Missing names page* below. |
| `/settings/household/{locations,shelves,vendors,recipes,tags}` | `settings/household/<section>/index.tsx` | The five list pages. Each has its own Back button on mobile only (`lg:hidden`). |
| `/settings/household/<section>/<id>…` | detail pages | Full-screen on every screen size |

**The title of a household settings page is a switcher on a phone** (since 2026-12-10, owner request: "Settings > General / Members / …: add a dropdown switcher to the top bar page title too"). General, Members, Locations, Shelves, Vendors, Recipes, Tags and Activity render `HouseholdPageTitle` inside their `<h1>` (`components/CLAUDE.md`): on a phone it opens the other pages of the household sidebar group, from `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`), the one list the sidebar and the mobile accordion read too. On desktop it is plain text. Tests: `household/pageTitleSwitcher.test.tsx`; E2E `e2e/tests/entity-switcher.spec.ts`.

**On mobile every page BELOW `/settings` is full-screen since 2026-11-23** (owner request): no bottom bar, and a Back icon in the page's own top bar. `/settings` itself shows the bottom bar and has no Back since 2026-12-05 (`isSettingsRootPage`). See the table of which Back goes where in `components/CLAUDE.md`, *Navigation*.

**Switch to… stays on the settings page** (cloud, since 2026-11-23, owner request). A switch or a Create new on a settings page loads that page again in the new household. A page below a section (`/settings/household/<section>/<id>…`) goes to the section's list page instead, because its id is a row of the old household; the switcher is not on those pages today, so this rule is only a safe default. See `useMyHouseholds` in `hooks/CLAUDE.md`.

On desktop the sidebar switches to `HouseholdSidebar` on `/settings/household` and the five
list pages. The account card and data mode are in `AccountPanel`, theme and language in
`PreferencesPanel`. Desktop shows them in the sidebar's user views (the 👤 Account and
⚙ Preferences buttons). Which pages are full-screen is
decided by `isFullscreenPage(pathname, { desktop, search })` in `src/lib/layoutRules.ts`. See
`components/CLAUDE.md` (`Navigation`, `Sidebar`) for the full table.

### Add from template (catalog templates plan PR T2, 2026-12-12)

Design `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 6.4 and 7;
plan section *PR T2* and its *As built*. `/settings/household/template`
(`settings/household/template.tsx`), opened from the **Add from template** card on General
(`components/settings/AddFromTemplateCard`).

| Rule | Detail |
|---|---|
| Who | local: always. Cloud: household `owner` or `manager` (the bulk imports ask `manager`). A `member` gets no card; the URL shows `addFromTemplate.managersOnly` |
| Steps | overview (the item and store rows, the stock box) → the pickers → **Preview** → **Add** with a progress bar → a summary with **Go to Pantry** and **Open stores**. Nothing is written before Add |
| Pickers | the onboarding browsers. An item the household has is "Already added" and cannot be picked; a template store the household has starts ticked and says "In the household"; each store shows its link count |
| The stock box | OFF by default here (owner answer Q5), ON in onboarding. It names the active location. Cloud: shown only for `participant` or above there; Preview waits while the location list loads (`useTemplateStockTarget`) |
| Store links | a picked store that matches a household store with no links gives it the template links; links are never replaced. The preview lists those stores |
| Writes | one plan (`planTemplateAdd`, `lib/addFromTemplate.ts`), written by `useRunTemplatePlan`: Dexie in local, the bulk imports plus `updateVendor` in cloud. A failure shows `addFromTemplate.error` on the preview; Add again writes only what is still missing |

Mobile: full-screen with its own Back (`lg:hidden`, `useAppNavigation('/settings/household')`); desktop: the household sidebar and its Back. Level 5
for Back (`lib/backTarget.levels.test.ts`). It is not in the household sidebar: it is a
step from General, not a list. Tests `household/template.test.tsx`, stories
`template.stories.tsx`; E2E `e2e/tests/catalog-templates.spec.ts` (local, cloud) and
`a11y.spec.ts`.

### The Members page (cloud, households H5b task G.9)

Plan: `docs/global/permissions/2026-11-18-households-plan-h5b.md`, Task G.9. Server fields: `apps/server/src/schema/household.graphql`.

| Household role | Sees |
|---|---|
| owner | every person; on every other row the role menu (`member` ↔ `manager`, and **Transfer ownership…** as its last option since issue #542) and Remove; **Invite someone** (member or manager); every open invite with Copy link and Revoke; `ownerCannotLeave` on their own row instead of Leave |
| manager | every person; Remove on `member` rows; Leave on their own row; Invite (member only, O3-A); the `member` invites, Copy link and Revoke |
| member | every person and role, each person's e-mail and "Waiting for {name} to accept" with no Cancel (both since 2026-12-09, read only); "No location roles" without the link (since 2026-12-09); Leave on their own row; no invites (O13-A, kept: an invite link is a key to join) |

- The rights come from `usePermissions()` (`canManageMembers`, `isHouseholdOwner`); which ROW gets which button is `memberActions` in `components/household/MemberList`. The server checks every write.
- An owner who is the only person sees the `alone` note: joining another household through an invite deletes this one when it holds no data (decision T21). The page cannot see whether the household holds data.
- Errors: one toast, `settings.household.members.error`; none for an `OfflineWriteError`.
- A revoke that answers `false` refetches the list and shows no message.
- Leave and Remove cannot be confirmed twice while one runs: "Leaving…" / "Removing…" replace the button (review of G.9). After a Remove focus moves to the page heading, after a Revoke to the **Open invites** heading, because the button that had focus goes away.
- A failed invites read shows `invitesLoadError`, not "No open invites.".
- **"No location roles"** (households H5c task H.6, owner decision O28-A): every caller sees `noLocationRoles` on the row of a person with `hasLocationRole: false` (a person who joined with no location role, O14-A). Only an owner or manager (`canManageMembers`, passed as `MemberList`'s `canGiveLocationRole`) also gets the link **Give a location role** (`giveLocationRole`) to Settings › Locations; the role is given on a location's page with **Add person**. Until 2026-12-09 a member saw no mark; the design guide rule *Read only, never hidden* changed it (audit `docs/global/ui-polish/2026-12-09-readonly-and-create-dialogs-audit.md`).
- Leave: see `useLeaveHousehold` in `hooks/CLAUDE.md`.
- **Ownership (households H6b task K.7).** Hooks: `hooks/useOwnershipOffers.ts`. Components: `MemberList` (`components/CLAUDE.md`).

  | Who | Sees |
  |---|---|
  | owner (`canTransferOwnership`) | **Transfer ownership…** in the role menu of every other row (a button in row 2 until issue #542). It asks first: "Offer {household} to {name}? You become a manager when they accept." After it, that row says "Waiting for {name} to accept" with **Cancel**, and no row offers a transfer (one offer at a time; `GetHousehold.pendingTransfer`). A Cancel that answers `false` (the person answered first) shows the toast `ownership.gone`. A refused write shows `members.error`. Focus moves to the page heading after either |
  | everyone, when `GetHousehold.hasOwner` is `false` | "This household has no owner." above the list |
  | a person with an open offer for THIS household | **Become the owner** above the list, described by the text above it: the "no owner" note for a hand-over, `ownership.banner.transfer` for a transfer. `MyOwnershipOffers` holds offers of every household, so the page filters by `householdId`. A dismissed offer ("Not now") counts, also after a decline that left nobody else (owner decision O42-A). Toasts: `ownership.accepted`, `ownership.gone` (`isOfferGoneError`), `ownership.failed`; none for an `OfflineWriteError` |
  | the last live person | the Leave confirm says `lastLeaveWarning`: leaving deletes the household and everything in it (owner decision O37-A). "Last" is "only me in `householdMembers`", which lists live accounts only, the same rule as the server's `leaveHousehold` |
  | everyone with Leave | Leave shows but cannot be pressed until the server has answered `householdMembers` in this visit (`useHouseholdMembers().isFromServer`; households H6b task K.7b, owner decision O48). The first list may be the cache restored from IndexedDB; if the last other person left since, that list would hide `lastLeaveWarning` while the server deletes the household. Offline, Leave stays off; a leave could not be sent then anyway |

  The page has no Decline and no Not now: a person answers no from the banner (`OwnershipOfferBanner`).
- Mobile: full-screen (no bottom bar) since 2026-11-23, like every settings page; the page has its own Back button (`lg:hidden`).
- **Section headings (owner request 2026-12-07).** Two `h2` sections, each a region named by its heading, in the form section heading look (design guide *Forms › Section headings*): **Current members** (`settings.household.members.currentMembers`, 「目前的成員」), a `SectionHeading` with `lineAbove={false}` because it is first, shown while the list loads too; then **Open invites**, with the dashed line above. The invites heading is a plain `h2` with `sectionHeadingClassName()`, not `SectionHeading`, because focus moves to it after a Revoke and `SectionHeading` takes no ref. Tests: `members.cloud.test.tsx`, *section headings*.
- **Row layout (owner request 2026-12-07).** Each `MemberList` row has two rows below `lg`, the same in EN and TW: row 1 the name and the role (text or the role control), row 2 the notes ("cannot leave", "No location roles", "Waiting for …") and the buttons. See `MemberList` in `components/CLAUDE.md`.
- Tests: `members.cloud.test.tsx` (the real route tree, real Apollo hooks, `MockedProvider`; every fixture holds all three roles), `members.test.tsx` (local mode), `components/household/MemberList/MemberList.test.tsx` (every caller × row pair), `lib/copyText.test.ts`. Stories: `Owner`, `Manager`, `Member`, `WithOpenInvites`, `InviteDialogOpen`, `OwnerSeesNoLocationRoles`, `MemberSeesNoLocationRoles` (since 2026-12-09), and since K.7 `OwnerWaitingForAccept`, `NoOwnerBecomeOwner`, `LastPersonLeaves` (`CloudRolePage`'s `ownership` prop sets `hasOwner` and `pendingTransfer`). The axe scans (light and dark) belong to G.10's cloud spec, because `a11y.spec.ts` does not run in cloud. Since households H6b task K.8, `household-ownership.spec.ts` scans the waiting row and the transfer confirm (light and dark). The "no owner" note with **Become the owner** is not scanned yet.

### The Activity page (cloud, households H6 task J.6)

Plan: `docs/global/permissions/2026-11-20-households-plan-h6.md`, Task J.6. Hook: `useHouseholdActivity` (`hooks/CLAUDE.md`). List: `ActivityList` (`components/CLAUDE.md`).

| State | What shows |
|---|---|
| `errorCode === 'FORBIDDEN'` (since 2026-12-09 only a server from before that date refuses, for the few minutes of a deploy; a member or a demoted manager until then), OR `roleKnown && !canReadActivity` (never true in cloud since 2026-12-09) | `noAccess` and a link back to `/settings/household`. The old rows are NOT shown. Read from `errorCode`, never `isError`: after a demote Apollo keeps the old rows and `isError` stays `false`. The role check was added in the J.6 review: rows from an earlier manager session can stay in the Apollo cache (stored in IndexedDB), and `cache-and-network` showed them until the FORBIDDEN arrived, or for good when offline. A role still loading does not hide the rows; the server decides |
| loading | the spinner |
| any other error, or no data | `loadError` and **Retry** (`refetch`) |
| rows | `ActivityList`, then **Load more** while `hasMore`, off while `isLoadingMore`. A failed page shows `loadMoreError` (role `status`) and the rows stay; **Load more** tries again |
| no rows | `empty`: "Nothing has happened in this household yet." |

- After "Load more", focus moves to the first new row, because the button may be gone (end of the log). An empty page moves focus to the page heading.
- The sidebar and the mobile accordion list the page only for `canReadActivity`. The server is the real check.
- Mobile: full-screen (no bottom bar) since 2026-11-23, like Members; its own Back button (`lg:hidden`).
- Tests: `activity.cloud.test.tsx` (the hook replaced, each state), `activity.test.tsx` (local mode), `components/household/ActivityList/ActivityList.test.tsx` (every action, tw word order, fallbacks), `components/global/Sidebar/HouseholdSidebar.activity.test.tsx`, `routes/settings/index.activity.test.tsx`. Stories (real route, real hook): `Owner`, `Empty`, `Loading`, `NoAccess`, `LoadError`. The axe scans (light and dark) belong to J.8's cloud spec, because `a11y.spec.ts` does not run in cloud.

### The unsaved-changes dialog on the detail pages (since 2026-11-25)

Design: `docs/global/ui-polish/2026-11-25-unsaved-dialog-save-design.md`. The tag, vendor,
recipe and shelf detail layouts (`settings/household/{tags,vendors,recipes}/$id.tsx`,
`shelves/$shelfId.tsx`) show `UnsavedChangesDialog` when the user leaves the Info tab with
edits, by a tab or Back: **Cancel** (`neutral-outline`), **Discard** (`destructive-outline`),
**Save** (`primary`).

- **The dialog's Save goes where the user pressed. The page's own Save stays** (since
  2026-12-07, issue #540; from 2026-11-25 to then the page's own Save went back, through
  `onSaved={goBack}` and the shelf page's `handleSave`). The three InfoForms still take
  `onSaved`, called only after their own Save; the pages no longer pass it. The dialog
  uses the form's `SaveControl` (`hooks/useSaveControl.ts`), which runs the same
  `submit()` and never navigates.
- Save is off while the name is empty (the field error) or a save runs. A failed save shows
  the usual `showSaveError` toast and the dialog stays open.
- Tests: `settings/household/unsavedDialogSave.cloud.test.tsx`, 6 tests × the 4 pages (the
  tab, Back, a held write, a failed write, an empty name, Cancel and Discard).

### Save in the top bar on the detail pages (since 2026-12-07, issue #540)

The Info tab of a tag, vendor, recipe and shelf page has its Save in the top bar (row 1),
like the item page and the location page (design guide, *Patterns › Forms*, *Save in the
top bar*). Before, a full-width Save sat under the form and went back after a save.

| Rule | Detail |
|---|---|
| Where | each layout (`{tags,vendors,recipes}/$id.tsx`, `shelves/$shelfId.tsx`) renders an empty slot, `<div ref={setSaveSlot} className="contents" />`, in `toolbarEnd` (after the shelf type badge). It is the last control of row 1; the tabs are in row 2 since 2026-12-07 (below), so they do not move when the person switches tab. The Info tab portals `TopBarSaveButton` into it; the other tabs leave it empty |
| The slot | `saveSlot` / `setSaveSlot` on `useTagLayout`, `useVendorLayout`, `useRecipeLayout`, `useShelfLayout` (the same pair as `useItemLayout`) |
| The forms | `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm` take `saveSlot?`. With it, Save is portalled to the top bar and the form has no Save of its own. Without it (the Add Tag dialog, tests, stories), the old full-width Save stays |
| Enter | `TopBarSaveButton` gets the form's id (`form`, from `useId()`), so it is `type="submit"` for the form. Each form has more than one text field (the **Other languages** fold), and a browser submits on Enter only when the form has a submit button; a portalled button counts only through the `form` attribute. user-event does NOT see such a button (it looks only inside the `<form>`), so Enter is checked in E2E, not in Vitest |
| Off | the form's `canSave`: nothing changed, the name is empty (the field error), or a save runs (it spins). A household `member` gets no Save |
| Spins | from the moment the form starts a save until `onSave` settles. `TagInfoForm`, `VendorInfoForm` and `RecipeInfoForm` keep their own `saving` flag (`busy = isPending \|\| saving`): `isPending` turns on one task late (TanStack Query tells React in a `setTimeout`), and the baseline moves at once, so for that moment Save was off and not spinning, and looked done before the write started (bug `docs/global/bugs/2026-12-07-bug-save-looks-done-before-it-starts.md`). The shelf page does not need it: it moves its baseline only after the save |
| After a Save | the page stays and Save is off again. So each form moves its "saved" baseline on a save: `TagInfoForm` now also moves the type and parent baselines (they never moved before, hidden by the old go-back); `VendorInfoForm` keeps its own `saved` map instead of comparing with the `vendor` prop; the shelf page keeps `savedNames` until the stored shelf shows them (like the location page's `savedName`) |
| Leave with changes | unchanged: `useDetailLeaveGuard` and `UnsavedChangesDialog` (above) |

Tests: `tags/$id.test.tsx`, `vendors/$id.test.tsx`, `recipes/$id.test.tsx`,
`shelves/$shelfId/index.test.tsx` (Save in row 1, page stays, Save off after a save; a
save whose list is not read again for vendor and shelf; a type change for tag), the
`InTopBar` stories of the three forms, and each form's *user sees Save spinning from the
moment they save* test. E2E: `e2e/tests/settings/{tags,vendors,recipes,shelves}.spec.ts`
(Save, then Enter, page stays). They wait with `expectSaveDone(page)`
(`e2e/helpers/saveDone.ts`): ONE locator for "off and not spinning". Two assertions in a
row can pass at two moments, one before the save spins and one while it spins.

### The tabs in row 2 (since 2026-12-07)

The tag, vendor, recipe and shelf pages show their tabs in row 2, under the top bar, the
same as the item page (owner request 2026-12-07; design guide, *Patterns › Detail Page
Top Bar*). Until then the tabs were small icon links at the right end of row 1, after Save.

| Rule | Detail |
|---|---|
| Row 1 | Back, the `EntitySwitcher` title, the shelf type badge (shelves only), the Info tab's Save slot (`toolbarEnd`) |
| Row 2 | `DetailTabs` (`components/shared/DetailTabs`) as `LayoutInnerPages`' `tabs`: Info · Items (tag), Info · Items · Notes (vendor, recipe, selection shelf), Info · Filters · Notes (filter shelf), Info · Notes (system shelf). **Notes** since 2026-12-12 (notes descriptions plan PR A; see *The Notes tab* below) |
| Names | the `<nav>` is `settings.{tags,vendors,recipes,shelves}.tabsLabel` ("Tag sections", TW 標籤分頁, …). Each tab's accessible name is its visible text, `settings.*.tabs.info` / `.items` / `.filters` ("Info", "Items", "Filters"; TW 基本資訊, 品項, 篩選條件). Until 2026-12-07 these keys held `aria-label`s such as "Tag info tab". Find a tab with `within(nav).getByRole('link', { name: 'Items' })`: a bare "Items" link can also match elsewhere |
| The shelf badge | stays in row 1: it says what the shelf is, like the title, and row 2 holds only tabs |
| Leave guard | each tab's `onClick` is `guard.onTabClick` (`useDetailLeaveGuard`), as before |

Tests: `settings/household/detailTabsRow2.test.tsx` (the 4 pages, both shelf types: the
row, its order, Info open, not in row 1, Save in row 1, the badge in row 1),
`settingsTexts.tw.test.tsx` (TW names), `DetailTabs.stories.test.tsx`.

### The Notes tab (vendor, recipe and shelf pages, since 2026-12-12)

Design `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md` (4.1, 5.1);
plan `docs/global/notes/2026-12-12-notes-descriptions-everywhere-plan.md`, PR A. Decision L4
of the notes design is narrowed: these three Settings pages show notes too.

| Part | What |
|---|---|
| Routes | `vendors/$id/notes.tsx`, `recipes/$id/notes.tsx`, `shelves/$shelfId/notes.tsx`. Each renders `TargetNotesList` (`components/notes/`) with `{ kind, id }` and `useDisplayName()(row)` |
| Tab | the last `DetailTab` (`StickyNote` icon, `settings.{vendors,recipes,shelves}.tabs.notes`). On a shelf it is OUTSIDE the type branches, so every shelf type has it; a system shelf has Info · Notes |
| Which locations | `useLocations()` (only locations with a role). Each row reads `useLocationNotes(location.id)`, its OWN location, never the active one |
| Rights | ✎ or **Add a note** for `canEditLocation(id)`; `notes.readOnly` under the card for `roleAt(id) === 'viewer'`; a location with no note and no edit right is not listed |
| Empty | `settings.notes.none` when no row shows; `settings.notes.noLocations` when the person has no location role |
| Save | bound to the row's location; marks the saved note seen (`markNotesSeen`); the `notes.saved` / `notes.cleared` toast. No top-bar Save. Viewing does not mark notes seen (V8) |
| Unsaved draft (gap G4, since 2026-12-12) | `TargetNotesList`'s `onUnsavedChange` gives the route the names of the locations with a draft that differs from the saved note; the route renders `NoteDraftGuard` (`components/notes/`) with them. It blocks EVERY route change (`useBlocker`: a tab, Back, a link, the entity switcher, the browser's Back) and the page close or reload (`beforeunload`), and shows `UnsavedChangesDialog` with `notes.unsavedTitle` and `notes.unsavedOne` / `unsavedMany`, Cancel and Discard, no Save. It is NOT the layout's `useDetailLeaveGuard`: that guard covers only the tabs, Back and the switcher. Since 2026-12-13 a held Back saves no cut history until its push lands, so after Cancel a later Back works as before (`docs/global/bugs/2026-12-13-bug-goback-after-cancel.md`) |
| Switcher | the shelf `switchTo` keeps `/notes` for every next shelf (`keepsTab`) |

Tests: `components/notes/TargetNotesList/TargetNotesList.test.tsx` (local Dexie, roles through
`test/rolePermissions.ts`), the three `notes.test.tsx` beside the routes, `detailTabsRow2.test.tsx`;
E2E `e2e/tests/settings/notes-tabs.spec.ts` (local and cloud). Known gap (design G1, issue
#629): one `LocationNotes` request per location. A memory history runs no blocker for
`history.back()`, so the browser's Back is tested only in E2E.

### The entity switcher in the title of a detail page (since 2026-12-05)

Design `docs/global/navigation/2026-12-05-entity-switcher-design.md`. The title of a tag, vendor, recipe or shelf page (`LayoutInnerPages`' `title`) is an `EntitySwitcher` with the rows of its list page, in the same order: tags by `tagListGroups` (types by name, a child under its parent, one group per type), shelves by `settingsShelfRows` (the list's own order; no Unsorted, it has no page), vendors and recipes by `sortRowsByName`.

- **A pick keeps the tab** (Info, Items, Filters, Notes). A shelf has a Filters tab only when it is a filter shelf and an Items tab only when it is a selection shelf; when the new shelf lacks the tab, the switch opens its Info tab. Every shelf has Notes (since 2026-12-12), so Notes is always kept.
- **The leave guard is shared**: `useDetailLeaveGuard` (`hooks/CLAUDE.md`). With unsaved changes on the Info tab a pick opens `UnsavedChangesDialog` first, the same as a tab or Back. The switch navigates with `replace: true`, also after the dialog, so Back still goes to the list.
- **Each layout is keyed by its id** (`<TagLayoutProvider key={id}>` and the same for the other three), so the form, the dirty state and the Items tab start clean on the new row. Search and filters are URL params and are dropped.
- Vendor names show as stored (`normal-case`). Until this change the vendor page's title had the `capitalize` of `LayoutInnerPages`' `h1`, so "iHerb" showed as "IHerb".

### The name field on the detail pages (catalog names PR 5, 2026-12-01)

The tag, vendor and recipe Info tabs, the tag type edit dialog and the shelf Info page show
the name as a `LocalizedNameField` (`components/CLAUDE.md`): the app-language name first,
the other language folded under **Other languages** (closed; the summary shows the other
name). The dirty check compares the whole map, so an edit in the fold alone opens the
unsaved-changes dialog. Save sends the whole map in `newNames`. On the shelf page the main
input keeps `aria-label="Shelf name"`, and its fold inputs are named "Name (…)".

The create dialogs (Add Tag, New Tag Type, New Vendor, New Recipe, Add Shelf) and the four
Items tabs' create from search show the app-language field only (`fold={false}`), and the
new row stores the typed text under the app language. A household `member` sees every
input read only; the fold can still be opened. Tests: `routes/settings/household/catalogNames.form.test.tsx`,
`routes/catalogNames.create.test.tsx`; E2E axe scan of the tag page with the fold open in
`e2e/tests/a11y.spec.ts`.

### The Items tabs are global assignment pages

Settings entities (tags, vendors, recipes, shelves) are **global**, and so are the
four `…/$id/items` assignment tabs that attach items to them. Since issue #247
part 2 those tabs neither read nor write the active location's stock.

Three rules, all four tabs alike
(`settings/household/{tags,vendors,recipes}/$id/items.tsx`, `settings/household/shelves/$shelfId/items.tsx`):

1. **No stock is rendered.** Each passes `showStock={false}` to `ItemCard`,
   which suppresses all four stock-derived renderings — the quantity text
   (which carries the unit as a trailing word), the `ItemProgressBar`, the
   **severity card tint** and the **inactive dimming**. The last two are styling rather than content and are
   exactly what a partial gate misses: a card still tinted red or still dimmed
   is still leaking one location's state onto a global page. See
   `components/CLAUDE.md`.

2. **Two buckets, not four.** Rows are ordered *assigned, then unassigned*, each
   keeping the toolbar's sort order. There is deliberately **no** active/inactive
   split: "inactive" is the per-location "Active here" switch (`ItemStock.isActive`),
   per-location like the target, which stayed on `ItemStock` after
   the v16 field move (see `src/db/CLAUDE.md`), so it has no global meaning here.
   Worse, `useItems()` joins the **active** location, so an item stocked only
   elsewhere arrives zeroed and a bare `isInactive()` would sink it — the
   `stockId` trap documented in `lib/quantityUtils.ts`. Removing the bucketing
   removed four instances of that trap; do not reintroduce `isInactive` on these
   pages.

3. **Create-from-search creates globally and stocks nowhere.** Typing a name
   that matches nothing offers `+ Create "<name>"`; the new item lands in the
   catalog attached to this entity, with **no `ItemStock` row in any location**.
   **Since 2026-12-04 Create opens Add Item** (`NewItemDialog`, search Create
   design `docs/features/items/2026-12-04-search-create-add-item-design.md`), with
   the typed name and the template suggestions. Each tab passes a `context`:
   `catalogOnly: true` (the dialog calls `useCreateItem({ catalogOnly: true })`),
   and its own part. The tag tab passes `tagIds: [tagId]` (checked and fixed in
   the tag menu, sent in the create); the vendor tab `vendorIds: [vendorId]`
   (sent in the create; Add Item has no vendor field); the recipe tab
   `consumable: true` (the switch is fixed on, a recipe refuses a non-consumable
   item) and an `onSuccess` that appends a `RecipeItem`; the shelf tab an
   `onSuccess` that appends to `shelf.itemIds`. A `note` line under the title
   says where the item goes. A failed item create keeps Add Item open with its
   own message; a failed follow-up write (recipe, shelf) shows the save toast,
   with the dialog closed, so Create cannot make a second item. Until that date
   the four tabs created inline with no dialog (and the tag and vendor tabs
   wrote the relation with a second `updateItem`). The created item
   is an intentional **orphan** — already a supported state: `getAllItems`
   surfaces it with `ZERO_STOCK` and no `stockId`, `getStockedItems` (and
   therefore the pantry) excludes it, and the Add combobox finds it.

   Field values are identical on all four tabs, and **none of them passes
   `consumeAmount` at all**. The shelves-vs-others divergence (shelves `0`, the
   other three `1`) was reconciled by *deletion*: every interactive create path
   omits the field so the single default in `createItem` (`db/operations.ts`)
   governs, with the cloud resolver
   (`apps/server/src/resolvers/item.resolver.ts`) matching it.

   **The default is `1` (designer ruling, 2026-08-24).** It was briefly `0`
   (ruling of 2026-08-23, commit `6302ee97`): a brand-new item was created
   *unconfigured* so `ItemForm`'s `consumeAmount > 0` validation opened it on
   "Must be greater than 0." as a "still needs setting up" signal. Having hit
   that validation in practice the designer reversed it — a new item must be
   **valid by nature**, so both defaults are now `1` and a fresh item opens
   clean. Keep it in exactly those two places; do not reintroduce a literal
   `consumeAmount` at any call site to express it.

   **`ItemForm`'s `consumeAmount > 0` validation stays** — 0 is still a legal
   stored value (set explicitly, restored from a backup, or carried by an item
   created while the 0 default was live) and still means "no step size", shown
   honestly. See `routes/items/CLAUDE.md`.

   One knock-on lives on the recipes tab: it attaches the new item with
   `defaultAmount: newItem.consumeAmount || 1`. `defaultAmount: 0` means
   "optional, unchecked" in cooking, so without the `|| 1` an ingredient
   carrying a 0 would silently do nothing. Redundant for the new default, but
   still load-bearing for a 0 from any other source. The `|| 1` matches the
   sibling `handleToggle` path, which already had it.

**The select-existing asymmetry stays closed.** Until the tags/vendors/recipes tabs
went inline they mounted `NewItemDialog`, whose *select-existing* path stocks the
chosen item in the active location via `useAddItemToLocation()` — the one
remaining way a Settings page wrote location state. Since 2026-12-04 the tabs
mount the dialog again, but with a `context`, and a dialog with a context
**creates only**: an existing item is listed disabled, "Already exists"
(decision D7 of the search Create design). So no Settings tab reads or writes
`ItemStock` any more. The pantry's Add dialog (no context) still stocks on
select-existing, which is correct there.

### Catalog-only create is live in cloud too (PR 2)

The three rules above are fully mode-agnostic since cloud-locations PR 2. `catalogOnly`
skips the `ItemStock` write in **both** modes: no new GraphQL affordance was needed, because
`useCreateItem`'s cloud branch runs `createItem` and then simply omits the follow-up
`upsertItemStock` the pantry's Add flow performs. The obligation recorded here — "when cloud
gains `Location`/`ItemStock`, the tabs must not silently resume stocking every
Settings-created item in a default location" — is discharged, and pinned by a cloud test.

`useAddItemToLocation` also became dual-mode in PR 2, so the select-existing path would
write cloud stock as well. That does not change these tabs: since 2026-12-04 they mount
`NewItemDialog` with a `context`, which turns select-existing off (create only). The guard
is that prop, not a mode branch.

### The shelf list row shows a filter count

`settings/household/shelves/index.tsx`'s `SortableShelfRow` renders its `CardMetadata` as
`<type icon> N filters · M items` — the item count stays last, separated by the
muted `·` span idiom `components/shared/GroupCard/GroupCard.tsx` uses between its
own metadata segments. Strings on this page are hardcoded English, not i18n.

**The filter count is selected OPTIONS, not axes.** It comes from
`countSelectedFilters()` (`lib/shelfUtils.ts`) — `tagIds.length +
vendorIds.length + recipeIds.length`, plus 1 when the shelf has a Consumable rule
(since shelf consumable task B.1, decision C22), i.e. exactly the badges the user
toggled on the Filters tab, plus the rule. It is deliberately **not** `deriveFilterAxes().length`, which
collapses every tag of one tag type into a single axis and would report 2 where
three badges are lit. A filter shelf whose `filterConfig` is absent, `{}`, or
all-empty reads 0 and still renders "0 filters" — it is still a filter shelf.
Fields are normalised with `?? []` (not destructuring defaults) because a
restored backup can carry `null` on any of the three arrays; see
`matchesFilterConfig` for the same trap.

**Selection shelves omit the count entirely.** Membership there is manual, so a
"0 filters" would be noise rather than information. The virtual "Unsorted" row is
untouched. Plurals follow the surrounding style: `filterCount === 1 ? 'filter' :
'filters'`.

The pantry `ShelfList` / `GroupCard` surface is unrelated and unchanged — the
filter count lives only on the settings page row.

### Shelves list: the empty state and the Unsorted row (since 2026-12-03)

`/settings/household/shelves` shows the empty state ("No shelves yet") only when there is
no shelf AND no item, after both lists have loaded. Then the virtual **Unsorted** row would
only say "0 items", so it is left out. In every other case the Unsorted row shows last, as
before (also "0 items" when shelves exist and hold every item). For a household member the
empty state's text is the `settings.catalogReadOnly` note, so the separate note above the
list is not shown with it. Until 2026-12-03 `hasUnsorted` was always `true`, so the empty
state never showed. Bug doc: `docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md`.
Tests: `shelves/index.test.tsx` (*empty state*), `household/catalogReadOnly.test.tsx`,
`shelves/index.stories.test.tsx` (`Empty`), `household/settingsTexts.tw.test.tsx`, E2E in `e2e/tests/settings/shelves.spec.ts`.

### Shelves for a household member (cloud, households H5 task F.5)

There is no shelves `CLAUDE.md`, so the member rules are here. A household `member` gets no Add shelf, no delete and no drag handles on `/settings/household/shelves`, with the `settings.catalogReadOnly` note above the list. The shelf Info tab is read only with the `settings.catalogReadOnlyItem` note. The Items tab checkboxes are disabled. On a filter shelf's Filters tab every badge (tag, vendor, recipe) shows what is selected, is `aria-disabled`, is not in the Tab order, and a press writes nothing. The Consumable radio group shows the rule, turned off (`disabled`), and names the `settings.catalogReadOnlyItem` note above it in `aria-describedby` (since shelf consumable PR B task B.5); since task B.8 each radio names it too. No note shows while `usePermissions().roleKnown` is `false`. Tests: `routes/settings/household/catalogReadOnly.test.tsx`, `catalogDetailReadOnly.test.tsx`, `catalogItemsReadOnly.test.tsx`.

### Shelf filters tab: the Consumable rule (shelf consumable PR B, task B.5)

Design `docs/features/shelf/2026-12-01-shelf-filter-consumable-design.md`, decisions C17 to C21.

| Part | What |
|---|---|
| Consumable section | FIRST on the tab. A `RadioGroup` (labelled by its heading) with All, Consumable and Not consumable (`itemFilters.consumable.*`), each with a count from `filterItemsByConsumable` over `useItems()`. Saved at once. All is no rule |
| Recipes while Not consumable | the note `settings.shelves.filters.recipesNeedConsumable` under the heading. Each recipe badge names it in `aria-describedby`. An unselected badge is `aria-disabled` and faded, and `toggleRecipe` refuses to ADD. A selected badge (old data) can still be pressed to remove it |
| Not consumable with recipes chosen | `ClearRecipeFiltersDialog` asks first. Cancel writes nothing. Confirm writes ONE `filterConfig` with the rule and no `recipeIds` |
| while a save is in flight | every control is off (`updateShelf.isPending`; since task B.8, the B.5 review). Each save builds from the cached config, so a second press before the first save was read back would build from the old config and, in cloud, delete a rule just chosen |
| every save | `buildFilterConfig(shelf.filterConfig, patch)` (`lib/shelfUtils.ts`). The Info tab's rename uses `buildFilterConfig(shelf.filterConfig, {})`. A hand-made copy would drop the rule, and in cloud `toGqlFilterConfig` then sends `consumable: null`, which deletes it |

`AddShelfDialog` has the same rule: a `ConsumableFilterDropdown` after the recipe dropdown, the recipe dropdown turned off (`disabled`) with the same note, and the same question. Tests: `filters.test.tsx` (*consumable rule*), `$shelfId/index.test.tsx` (the rename keeps the rule), `components/shelf/AddShelfDialog/AddShelfDialog.test.tsx`.

### Shelf filters tab: the badges work with the keyboard (since 2026-12-03)

Each tag, vendor and recipe badge is a `Badge` (a `<div>`) with `role="button"` and
`aria-pressed`. For an owner or manager it has `tabIndex={0}`, and Enter or Space press
it (`pressOnEnterOrSpace`, `lib/pressKeys.ts`), the same as the item page's badges. It
stays in the Tab order while a save runs and while it is `aria-disabled` (a Not consumable
shelf's recipes): a browser moves the focus away from an element that leaves the Tab
order, so the badge just pressed would lose it. A member's badges are not in the Tab
order. Bug doc: `docs/features/shelf/2026-12-03-bug-filter-badges-keyboard.md`. Tests:
`filters.test.tsx` (*Filters Tab keyboard*), E2E in `e2e/tests/shelf-filter-consumable.spec.ts`.

### Shelf filters tab shows global counts

`settings/household/shelves/$shelfId/filters.tsx` renders ` (N)` after every tag, vendor
and recipe badge, so the user can see how many items each filter option selects.
The counts come from the map-shaped hooks `useTagItemCounts()`,
`useVendorItemCounts()` and `useRecipeItemCounts()` (`src/hooks/CLAUDE.md`) —
per-id helpers like `getItemCountByTag` are one async query each and cannot be
called in a badge loop.

**The tag count expands descendants.** The shelf tag filter selects a tag *and
all its descendants* (`lib/shelfUtils.ts`, `getTagAndDescendantIds`), so a
direct-assignment count would report 0 for a parent tag that in fact selects a
dozen items. `useTagItemCounts()` runs the same expansion; vendors and recipes
have no hierarchy and count plain membership.

These are **per-entity** counts ("how many items carry this tag"), not a preview
of the composed filter — whose real semantics are OR-within-tag-type,
AND-between-types.

### Cascade Deletion

Deleting a tag, tag type, or vendor automatically cleans up all item references:

- **Delete tag** → removes tag from all item `tagIds` arrays (+ bumps `updatedAt`)
- **Delete tag type** → deletes all child tags (which cascade to items), then deletes the type
- **Delete vendor** → removes vendor from all item `vendorIds` arrays (+ bumps `updatedAt`)
- **Delete location** → deletes that location's `ItemStock` rows, its `inventoryLogs`, and its carts + cart items; in local mode the location flagged `isDefault` cannot be deleted. Cloud has no default location (households task 3.12): any location can be deleted, the household's last one too since households H5 task F.7 (before, the server refused it with `LAST_LOCATION`). Global `Item`s survive — see `settings/household/locations/CLAUDE.md`

**Local mode:** Cascade logic lives in `src/db/operations.ts` (`deleteTag`, `deleteTagType`, `deleteVendor`). The hooks (`useDeleteTag`, `useDeleteTagType`, `useDeleteVendor`) also invalidate the `['items']` query cache after deletion.

**Cloud mode:** Cascade is handled server-side in the GraphQL resolvers (`apps/server/src/resolvers/tag.resolver.ts`, `vendor.resolver.ts`) using Prisma `deleteMany` / `updateMany` — no extra client-side cleanup needed.

**Count helpers** for confirmation dialogs: `getItemCountByTag`, `getItemCountByVendor`, `getTagCountByType` in `src/db/operations.ts`; corresponding hooks `useItemCountByTag`, `useItemCountByVendor`, `useTagCountByType`.

### Descriptions (notes plan PR 6)

Design `docs/global/notes/2026-12-07-notes-design.md` (D2, D5 to D9, 10.5); plan
`docs/global/notes/2026-12-08-notes-plan.md`, PR 6. The field is `DescriptionField`, the list
line `DescriptionLine` (`components/CLAUDE.md`).

| Page | Field | Saved by | Read only for |
|---|---|---|---|
| General (`HouseholdNameCard`, cloud) | under the name | the card's Save, now at the end of the card: `renameHousehold(name, { description })` | a manager or member: the name and the description read only, the empty description too (since 2026-12-09); the `ownerOnly` line covers both |
| location page | under `LocationNameField` | the top bar Save, in `updateLocation` | anyone who cannot rename (participant, viewer, an owner with no role): the name and the description read only, the empty description too (since 2026-12-09), with `common.descriptionReadOnly` |
| vendor, recipe, tag, shelf Info tabs | under the name (tag: after the parent) | the top bar Save, in the update mutation | a household `member` (`readOnlyHint={false}`: the page note says why) |
| tag type edit dialog | edit mode only (not New Tag Type) | the dialog's Save | a household `member` opens it with **View** (since 2026-12-09): title "Tag Type", every field read only, the `settings.catalogReadOnlyItem` note, a lone **Done** |

- **Sent only when it changed** (`useDescriptionDraft`), so a rename alone keeps the stored text.
  An emptied field sends `""`, which clears it in both modes.
- It is part of each page's dirty check, so the unsaved-changes dialog covers it.
- **While there is no unsaved edit, the field follows a newer stored text** (a refetch, a live
  event; review of #569). While the person is typing, their text is kept, and their Save
  overwrites the newer text (known gap). The household card is keyed on the name only, so a
  description saved on another device does not drop the owner's typing.
- A failed save puts the description back as an unsaved change on every page (the tag type
  dialog since the review: `onSave` returns `mutateAsync`'s promise).
- Over 1000 characters (the cleaned text) Save is off and the field says why.
- Ctrl+Enter or ⌘+Enter in the field runs the page's Save (since 2026-12-10; Enter alone is a
  new line). A disabled Save means nothing happens. Tests: `catalogDescriptions.test.tsx`,
  `locations/$id.test.tsx`.
- **List lines** (D7): Locations (row and drag overlay), Vendors, Recipes, Shelves
  (`SortableShelfRow`), the tag type heading in Settings › Tags (tags are badges and show
  none), and the four Items tabs (`ItemCard showDescription`). Pantry, Shopping and Cooking show
  no description (D9): the pantry `ShelfList` and `TagTypeSection` (the item Tags tab) are
  unchanged.
- **The empty value** (design guide *Read only, never hidden*, 2026-12-09): a read-only form shows every field, the empty description too; a list line leaves an empty description out.
- **The tag type edit dialog** has Cancel on the left and Save on the right, in the dialog footer
  (the dialog button rule; since #573 the form puts Save in the footer through `footerSlot`,
  and `onCancel` is gone). Read only (a member, View): a lone filled **Done** on the right,
  no Save.
- Tests: `catalogDescriptions.test.tsx` (4 pages), `catalogDetailReadOnly.test.tsx` (member),
  `descriptionLines.test.tsx` (the lists), `locations/$id.test.tsx` and `$id.cloud.test.tsx`,
  `HouseholdNameCard.test.tsx`, `TagTypeInfoForm.test.tsx`. E2E: `e2e/tests/descriptions.spec.ts`
  (local and cloud, with axe scans light and dark at 390×844).

### Name proposals on the Info tabs (catalog templates plan PR M2c)

An EMPTY language of a stored name gets a dropdown of its proposals under the input: the
pending AI suggestion (cloud) and the template proposal, each with its source. Where: the
item Info tab (name, package unit, measurement unit), the tag, vendor, recipe and shelf
Info tabs, and the tag type edit dialog. Each page calls `useNameProposals` with its row and
its SAVED map (`hooks/CLAUDE.md`, *Name suggestions*) and passes the result to the field or
to its template or unit hook. A click or Enter fills the input; the page's own Save saves.
A picked AI suggestion is saved like Approve on the Missing names page (owner decision
2026-12-13): the page's write leaves that language out, then `applyNames` fills it with the
suggestion id (`useNameProposalFills`), so the pending suggestion is deleted and
`NAMES_FILLED` is recorded.
Not in the create dialogs (no stored name), the quick edit or bulk edit dialogs, or for a
household member. A rejected template proposal is not offered (plan PR M2b). The plain list of the Missing names page is unchanged. Plan: *As built
(PR M2c)*. Tests: `household/nameProposals.cloud.test.tsx`.

### The Missing names page (catalog templates plan PR T3)

Design `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, section 8;
plan PR T3 and its *As built (PR T3)*. Both modes.

| Part | Rule |
|---|---|
| The list | `missingNames` (`lib/missingNames.ts`): items, each item's two units, tags, tag types, vendors, recipes, shelves (not the system shelf). Both directions, whatever the app language |
| Proposals | from the template only (`useTemplate()`), matched by `templateMatchKey`; units by the one-time fill rule ("piece" and "bunch" get none). A proposal equal to the existing name is dropped, except for vendors. Nothing is stored |
| AI suggestions (cloud, plan PR M2) | the stored suggestions (`useNameSuggestions('pending')`) join the lines (`withSuggestions`). The field starts with the AI text, else the template text. Every proposal is a visible line with its source ("Proposal: 鮮奶 · AI: {name}", "AI" for a gone account, "Template"; one line for the same text), so the page reads at a glance (owner clarification of #636). A proposal whose text is not in the field has a **Use** button (`missingNames.useAiLabel` / `useTemplateLabel`), also when it is the only one and the person typed something else. A suggestion that arrives live after the person typed in that field (`newSuggestion`, kept by `id:text` per line) gets a **New** badge on its line, and the field names that line in its `aria-describedby`; the field keeps the typed text. No dropdown on this page: that is for the single name fields (plan PR M2c). A member gets no field and no button: the proposals show as text lines |
| Approve | fills ONLY the empty language (`useApproveMissingNames`). Local: the row's existing update hook with `newNames`. Cloud: ONE `applyNames` for every line, template proposals included, with `suggestionId` for a line that holds a suggestion. "Approve all shown" saves the shown lines that have a text; at most 500 per click in cloud (`approveBatch`, one call). Fills that someone else made first: "N names were filled by someone else in the meantime." |
| Reject | empties the field and STORES the rejected template proposal (plan PR M2b, both modes: cloud `rejectNameProposals`, local Dexie v27); in cloud it also rejects the stored suggestion (`rejectNameSuggestions`). The line stays. A stored rejection hides that text (row, field, language, trimmed text) on this page and in the Info tab dropdown until someone restores it; no template proposal shows before the rejections have loaded |
| Waiting / Rejected (both modes since plan PR M2b; cloud only before) | a filter above Kind. Rejected lists the rejected AI suggestions (cloud) and the rejected template proposals whose language is still empty (`rejectedSuggestions`, `rejectedProposals`): the text, who sent it or "From the template", who rejected it and when, and for an owner or manager **Restore** (`restoreNameSuggestions` / `restoreNameProposals`) and, for an AI suggestion only, **Delete forever** with a confirm (`deleteNameSuggestions`; `RejectedSuggestionLine`). A Restore that answers 0 says why. No expiry text: since plan PR M1b a rejected suggestion is kept until someone deletes it |
| Filters | kind and language (Missing TW / Missing EN), toggle buttons with `aria-pressed`; page state, not URL state |
| Who | a household `member` sees both lists and the proposals read only, with `settings.catalogReadOnly` (only when the role is known): no field, no list, no Approve, no Restore |
| Sidebar | after Tags, with the count (`MissingNamesCount`, hidden at 0). The count reads the catalog only, never the template |

Tests: `lib/missingNames.test.ts`, `hooks/useMissingNames.test.tsx`,
`routes/settings/household/names.test.tsx` (local, real Dexie, read back; the member and the
manager), `names.cloud.test.tsx` (plan PR M2: real Apollo through `MockedProvider`; the AI
and template proposals as lines, Use, the source label, the New mark, Approve and Approve all through `applyNames`, Reject, the
Rejected list and Restore, the member), `names.stories.test.tsx` (the cloud member, and the
`WithSuggestions` stories), `components/settings/MissingNameLine/MissingNameLine.stories.test.tsx`,
`components/settings/RejectedSuggestionLine/RejectedSuggestionLine.stories.test.tsx`. Fixtures
`src/test/nameSuggestionFixtures.ts`. E2E `e2e/tests/missing-names.spec.ts` (local and cloud),
`e2e/tests/mcp-suggestions.spec.ts` (cloud: a suggestion sent through `/mcp` shows live,
with a New mark on its line when the person had typed; Use; Reject, Rejected, Restore,
Approve; axe light and dark) and two scans in `a11y.spec.ts`.
