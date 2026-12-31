# Routes: Settings layout, people and names pages, cascade deletion

> Full reference for part of `apps/web/src/routes/settings/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Settings layout

Since households phase H1, every settings page except `/settings` itself lives under `/settings/household`
(plan: `docs/global/permissions/2026-10-31-households-plan.md`).

| Route | File | What it shows |
|---|---|---|
| `/settings` | `settings/index.tsx` | Desktop: `<Navigate to="/settings/household">`. Mobile: a top bar with the title only, no Back (design guide `patterns/back-navigation.mdx`, *A page with a Back button has no bottom bar on a phone*), then an accordion with three items: household, `account`, `preferences` (since MCP plan PR 3a; two items before, household and "Preferences"). All items start open (`defaultValue={['household', 'account', 'preferences']}`; since 2026-12-04, owner request; before that only the household item did), and the user can close each one. Nothing saves that choice (no `localStorage`, no URL), so every visit starts with all three open. The household item, labelled by `HouseholdLabel`, holds one `SettingsNavCard` link per page of `visibleHouseholdSettingsPages` (`lib/householdSettingsPages.ts`): General, Locations, Shelves, Vendors, Recipes, Tags and Missing names in local mode (7). Cloud mode adds **Members**, second, and **Activity**, last (9 in all). Activity needs `usePermissions().canReadActivity`, which is true for every household role since 2026-12-09. Cloud mode also ends the list with **Switch to…** (`HouseholdSwitcher variant="card"`, households H7 task L.4), for every household role; it is a button that opens a dialog (since 2026-12-10; a menu before), not a link. The account item (👤, labelled by `AccountLabel`: the Clerk name in real cloud mode, else "Account") holds `AccountPanel`: the account details card and the access tokens card in cloud mode (MCP plan PR 3b), then the data mode card. The preferences item (⚙ `Settings2`, "Preferences") holds `PreferencesPanel`: theme and language. |
| `/settings/household` | `settings/household/index.tsx` | A **Go back** icon on mobile only (`lg:hidden`, `useAppNavigation('/settings')`, since 2026-11-23), title "General" (`settings.household.general.label`, the label of its own sidebar link, in both modes, since 2026-11-23; it was `HouseholdLabel` before), then `HouseholdNameCard` (cloud only), `AddFromTemplateCard` (not for a `member`), `ExportCard`, `ImportCard` and, for the cloud owner only, `HouseholdDangerZone` (households H6 task J.7: Clear household, Delete all locations, Delete household, each confirmed by typing the household name exactly as stored) |
| `/settings/household/members` | `settings/household/members.tsx` | Cloud only (local mode: `<Navigate to="/settings/household">`). Every person and their household role; Invite, open invites, role control, Remove and Leave by role. See *The Members page* below. |
| `/settings/household/activity` | `settings/household/activity.tsx` | Cloud only (local mode: `<Navigate to="/settings/household">`). The household activity log, read only for every household role (since 2026-12-09; owner or manager before). See *The Activity page* below. |
| `/settings/household/template` | `settings/household/template.tsx` | Both modes. Opened from General, not in the sidebar. See *Add from template* below. |
| `/settings/household/names` | `settings/household/names.tsx` | Both modes. **Missing names** (catalog templates plan PR T3): every catalog row with a name in one language only, in both directions, with the template proposal. See *The Missing names page* below. |
| `/settings/household/{locations,shelves,vendors,recipes,tags}` | `settings/household/<section>/index.tsx` | The five list pages. Each has its own Back button on mobile only (`lg:hidden`). |
| `/settings/household/<section>/<id>…` | detail pages | Full-screen on every screen size |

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

**The title of a household settings page is a switcher on a phone**: design guide `patterns/entity-switcher.mdx`, *Where it is*. General, Members, Locations, Shelves, Vendors, Recipes, Tags, Missing names and Activity render `HouseholdPageTitle` inside their `<h1>` (`components/CLAUDE.md`). Add from template has a plain title. The rows come from `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`), the one list the sidebar and the mobile accordion read too. Tests: `household/pageTitleSwitcher.test.tsx`; E2E `e2e/tests/entity-switcher.spec.ts`.

**The bottom bar and Back on a phone:** design guide `patterns/back-navigation.mdx`, *Mobile and desktop* and *A page with a Back button has no bottom bar on a phone*. In code: `isFullscreenPage` and `isSettingsRootPage` (`lib/layoutRules.ts`).

**Switch to… stays on the settings page** (cloud, since 2026-11-23, owner request). A switch or a Create new on a settings page loads that page again in the new household. A page below a section (`/settings/household/<section>/<id>…`) goes to the section's list page instead, because its id is a row of the old household; the switcher is not on those pages today, so this rule is only a safe default. See `useMyHouseholds` in `hooks/CLAUDE.md`.

On desktop the sidebar switches to `HouseholdSidebar` on `/settings/household` and on every
`/settings/household/<section>` page (`isHouseholdSettingsPage`). The account card and data mode are in `AccountPanel`, theme and language in
`PreferencesPanel`. Desktop shows them in the sidebar's user views (the 👤 Account and
⚙ Preferences buttons). Which pages are full-screen is
decided by `isFullscreenPage(pathname, { desktop, search })` in `src/lib/layoutRules.ts`. See
`components/CLAUDE.md` (`Navigation`, `Sidebar`) for the full table.

### The Access tokens page (cloud, 2026-12-28)

`/settings/access-tokens` (`routes/settings/access-tokens.tsx`, a layout with `LayoutInnerPages`
and a `DetailTabs` row) has two tab routes: `access-tokens/index.tsx` (Active, the default) and
`access-tokens/revoked.tsx` (Revoked). Each renders `ConnectedAccessTokenList` with its `view`
(entry in `components-app-shell.md`). The tokens are the person's, not the household's, so the
page is not under `/settings/household` and is not in `HOUSEHOLD_SETTINGS_PAGES`. It opens from
the link row in the Account panel (`AccountPanel`, desktop sidebar and phone `/settings`).

- Local mode has no tokens: the layout redirects to `/settings`.
- Phone: full screen with Back (`isFullscreenPage`: every page below `/settings`). Desktop: the
  main sidebar. Back level 5 (`lib/backTarget.ts`); both tabs are one page (`isSamePage`).
- Revoked also holds the expired tokens: neither works any more, and the server's "open" (the
  limit of 20) counts neither.
- Tests: `routes/settings/access-tokens.test.tsx` (default tab, the revoked token not in Active,
  the Revoked tab, the local redirect); stories `access-tokens.stories.tsx` (`ActiveTab`,
  `RevokedTab`); E2E `account-tokens.spec.ts`.

### Add from template (catalog templates plan PR T2, 2026-12-12)

Design `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 6.4 and 7;
plan section *PR T2* and its *As built*. `/settings/household/template`
(`settings/household/template.tsx`), opened from the **Add from template** card on General
(`components/settings/AddFromTemplateCard`).

| Rule | Detail |
|---|---|
| Who | local: always. Cloud: household `owner` or `manager` (the bulk imports ask `manager`). A `member` gets no card; the URL shows `addFromTemplate.managersOnly` |
| Overview menu (owner decision 2026-12-25) | `TemplateOverview` with `moreRows`: Items, Vendors, **Emergency packs** (`step 'packs'`) and **Nutrients** (`step 'nutrients'`), each a row with a one-line summary; each view is a `TemplateSectionView` with Back to the overview. The pack settings return to `packs`; the tag conversion's Back and its end return to `nutrients`. The stock box stays on the overview, and is gone while a pack is in use. What people see: design guide `patterns/add-from-template.mdx` |
| Steps | overview (the rows, the stock box) → the pickers and views → **Preview** → **Add** with a progress bar → a summary with **Go to Pantry** and **Open stores**. Nothing is written before Add |
| Pickers | the onboarding browsers. An item the household has is "Already added" and cannot be picked; a template store the household has starts ticked and says "In the household"; each store shows its link count |
| The stock box | OFF by default here (owner answer Q5), ON in onboarding. It names the active location. Cloud: shown only for `participant` or above there; Preview waits while the location list loads (`useTemplateStockTarget`) |
| Store links | a picked store that matches a household store with no links gives it the template links; links are never replaced. The preview lists those stores |
| Writes | one plan (`planTemplateAdd`, `lib/addFromTemplate.ts`), written by `useRunTemplatePlan`: Dexie in local, the bulk imports plus `updateVendor` in cloud. A failure shows `addFromTemplate.error` on the preview; Add again writes only what is still missing |
| Emergency packs (plan PR T4) | **Go bag** / **Home stockpile** (`TemplatePackStart`) (in the Emergency packs view) → `TemplatePackSettings` → Next ticks every `packItems(...)` row in `packKeys` (apart from `itemKeys`; a row unticked before stays unticked) and the view shows `TemplatePackSummary`; its **Items in the pack** row opens `step 'packItems'`, `TemplateItemsBrowser` with `onlyKeys` (the pack rows) and `householdKeys`. The overview row says "Go bag, 2 people, 18 items"; the stock box stays (owner round 3, 2026-12-25). Where: `packWhere` in the page: the active location (home only, `stockTarget` ready), the location a failed run made (`madeLocation`), an existing visible location with the typed name that the person may stock (`packLocationTarget`), else `newLocationName`. A parent for a new pack location (sub-locations PR W4): `parentTargets` (`newLocationParents` with its `null` "None" row, the default; only when `canMakePackSubLocation`: cloud an organizer of a top location, local always) feed the form's optional Parent location field; the form gives `where: 'new'` and `parentId`, `packLocationTarget` reuses a same-name location only inside that parent, and the plan gets `newLocationParentId` / `newLocationParentName`. A location the run creates gets `PACK_LOCATION_WARNINGS` right after (`warningsAt` in the plan, sent again by a second Add). The plan then stocks every ticked pack row there (`packItemKeys`, `packAt`; household items too, except those stocked at the pack location already: `alreadyStocked` from `useStockedItemIdsAt`, and Preview waits for it), with `packStockTarget` targets; the Items view picks go to `stockAt` as without a pack. The preview and the done screen count each place apart. The writers create the location first (local `createLocation`, cloud the `CreateLocation` mutation) and call `onLocationCreated`; the page keeps the id and moves the plan there (`planAtLocation`), and the error line then names the location (`addFromTemplate.pack.errorLocationMade`). The Items view always passes `addedKeys`. What people see: design guide `patterns/emergency-packs.mdx`. Tests `household/template.pack.test.tsx`, `lib/emergencyPack.test.ts`, `lib/addFromTemplate*.test.ts` |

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
- **Section headings (owner request 2026-12-07).** Two `h2` sections, each a region named by its heading (design guide `patterns/forms.mdx`, *Section headings*): **Current members** (`settings.household.members.currentMembers`, 「目前的成員」), a `SectionHeading` with `lineAbove={false}` because it is first, shown while the list loads too; then **Open invites**, with the dashed line above. The invites heading is a plain `h2` with `sectionHeadingClassName()`, not `SectionHeading`, because focus moves to it after a Revoke and `SectionHeading` takes no ref. Tests: `members.cloud.test.tsx`, *section headings*.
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

### Cascade Deletion

Deleting a tag, tag type, vendor, recipe, shelf or location also cleans up what points at it:

- **Delete tag** → removes tag from all item `tagIds` arrays (+ bumps `updatedAt`). Its child tags move to the top level, or are deleted too with `deleteChildren: true` (`useDeleteTag`, `deleteTag`)
- **Delete tag type** → deletes all child tags (which cascade to items), then deletes the type
- **Delete vendor** → removes vendor from all item `vendorIds` arrays (+ bumps `updatedAt`), and deletes its carts and cart items at every location, and its notes
- **Delete recipe, delete shelf** → deletes its notes
- Each of them also deletes the row's rejected template name proposals (local: `deleteNameProposalRejectionsOf`)
- **Delete location** → deletes that location's `ItemStock` rows, its `inventoryLogs`, its carts + cart items, and its notes; in local mode the location flagged `isDefault` cannot be deleted. Cloud has no default location (households task 3.12): any location can be deleted, the household's last one too since households H5 task F.7 (before, the server refused it with `LAST_LOCATION`). Global `Item`s survive — see `settings/household/locations/CLAUDE.md`

**Local mode:** Cascade logic lives in `src/db/operations.ts` (`deleteTag`, `deleteTagType`, `deleteVendor`, `deleteRecipe`, `deleteShelf`, `deleteLocation`). The hooks (`useDeleteTag`, `useDeleteTagType`, `useDeleteVendor`) also invalidate the `['items']` query cache after deletion.

**Cloud mode:** Cascade is handled server-side in the GraphQL resolvers (`apps/server/src/resolvers/tag.resolver.ts`, `vendor.resolver.ts`). The item links, the notes and the rejections go by `ON DELETE CASCADE`; a vendor's carts are deleted by the resolver. No extra client-side cleanup needed.

**Count helpers** for confirmation dialogs: `getItemCountByTag`, `getItemCountByVendor`, `getTagCountByType` in `src/db/operations.ts`; corresponding hooks `useItemCountByTag`, `useItemCountByVendor`, `useTagCountByType`.

### The Missing names page (catalog templates plan PR T3)

Design `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, section 8;
plan PR T3 and its *As built (PR T3)*. Both modes.

What people see and why (who decides, rejected texts, the name rules): design guide
`patterns/ai-suggestions.mdx`. This section holds the code rules only.

| Part | Rule |
|---|---|
| The list | `missingNames` (`lib/missingNames.ts`): items, each item's two units, tags, tag types, vendors, recipes, shelves (not the system shelf). Both directions, whatever the app language |
| Proposals | from the template only (`useTemplate()`), matched by `templateMatchKey`; units by the one-time fill rule ("piece" and "bunch" get none). A TW unit name of two table rows (罐: can, jar; 把: bunch, piece) gets BOTH EN names (`proposal` + `moreProposals`, read with `templateProposals`; owner request 2026-12-31): each is a line with its own **Use**, the field starts empty, so "Approve all shown" skips it, and Reject stores a rejection for each text. A proposal equal to the existing name is dropped, except for vendors. Nothing is stored |
| AI suggestions (cloud, plan PR M2) | the stored suggestions (`useNameSuggestions('pending')`) join the lines (`withSuggestions`). The field starts with the AI text, else the template text. Every proposal is a visible line with its source ("Proposal: 鮮奶 · AI: {name}", "AI" for a gone account, "Template"; one line for the same text), so the page reads at a glance (owner clarification of #636). A proposal whose text is not in the field has a **Use** button (`missingNames.useAiLabel` / `useTemplateLabel`), also when it is the only one and the person typed something else. A suggestion that arrives live after the person typed in that field (`newSuggestion`, kept by `id:text` per line) gets a **New** badge on its line, and the field names that line in its `aria-describedby`; the field keeps the typed text. No dropdown on this page: that is for the single name fields (plan PR M2c). A member gets no field and no button: the proposals show as text lines |
| Approve | fills ONLY the empty language (`useApproveMissingNames`). Local: the row's existing update hook with `newNames`. Cloud: ONE `applyNames` for every line, template proposals included, with `suggestionId` for a line that holds a suggestion. "Approve all shown" saves the shown lines that have a text; at most 500 per click in cloud (`approveBatch`, one call). Fills that someone else made first: "N names were filled by someone else in the meantime." |
| Reject | empties the field and STORES the rejected template proposal (plan PR M2b, both modes: cloud `rejectNameProposals`, local Dexie v27); in cloud it also rejects the stored suggestion (`rejectNameSuggestions`). The line stays. A stored rejection hides that text (row, field, language, trimmed text) on this page and in the Info tab dropdown until someone restores it; no template proposal shows before the rejections have loaded |
| Waiting / Rejected (both modes since plan PR M2b; cloud only before) | a filter above Kind. Rejected lists the rejected AI suggestions (cloud) and the rejected template proposals whose language is still empty (`rejectedSuggestions`, `rejectedProposals`): the text, who sent it or "From the template", who rejected it and when, and for an owner or manager **Restore** (`restoreNameSuggestions` / `restoreNameProposals`) and, for an AI suggestion only, **Delete forever** with a confirm (`deleteNameSuggestions`; `RejectedSuggestionLine`). A Restore that answers 0 says why. No expiry text: since plan PR M1b a rejected suggestion is kept until someone deletes it |
| Filters | kind and language (Missing TW / Missing EN), toggle buttons with `aria-pressed`; page state, not URL state |
| Who | a household `member` sees both lists and the proposals read only, with `settings.catalogReadOnly` (only when the role is known): no field, no list, no Approve, no Restore |
| While a write runs (form lock plan task 5, 2026-12-15) | Approve, Approve all, Reject, Reject all, Restore and Delete forever run through the page's `lock.run`. A `FormLockProvider` wraps the action row and the list (not the filters): every name field is read only (it was disabled, so the focus was lost) and every button of the list is off. `MissingNameLine` has no `busy` prop now |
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

### The Suggested links page (cloud, vendor links plan PR V2b)

Design `docs/global/catalog-templates/2026-12-17-vendor-links-design.md`, sections 4.7 and
4.8; plan PR V2b and its *As built (V2b)*. Cloud only: the route
(`routes/settings/household/link-suggestions.tsx`) moves to `/settings/household` in local
mode, like Members.

| Part | Rule |
|---|---|
| The list | `useLinkSuggestions('pending' \| 'rejected')` (`hooks/useLinkSuggestions.ts`), grouped by vendor in the order of `sortRowsByName`. A heading per vendor, `normal-case`, with its count. A suggestion whose vendor is not in `useVendors()` yet waits for it |
| A row | `LinkSuggestionLine`: the AI title with "(Title written by the AI)", the kind label (an unknown kind is "Other site"), the host in bold (`linkHost`, so an international domain shows in its `xn--` form) as a link that opens a new tab with `rel="noopener noreferrer"`, the full address as text, who sent it, and on Rejected when. This is the one read-only place that shows an address (design 4.8) |
| Add, Add all shown | `acceptLinkSuggestions` with the row's id, or every SHOWN id in one call (the hook splits at 500). The status line says how many were added and why any were skipped: the store has 10 links (the suggestion stays), the store had the address (it is gone), or the suggestion was gone |
| Reject, Restore, Delete forever | `rejectLinkSuggestions`, `restoreLinkSuggestions` (0: "the store has this link now"), `deleteLinkSuggestions` with a confirm (`DeleteButton`) |
| `?vendor=<id>` | shows one vendor, with "Only the links for {vendor}." and a **Show all stores** link. The vendor Info tab line opens the page with it |
| Waiting / Rejected | `FilterGroup` (shared with Missing names), page state |
| Who | a `member` sees both lists with `ReadOnlyNote` and no button. The buttons also wait for the role, like Missing names |
| While a write runs | every write runs in the page's `lock.run`; the filter stays free |
| Sidebar and phone card | after Missing names, cloud only, with `LinkSuggestionsCount` (waiting suggestions, hidden at 0) |
| Vendor Info tab | `VendorLinkSuggestionsNote` above the Links field, through `VendorInfoForm`'s `aboveLinks` slot: "{{count}} suggested links wait for review." and **Review**. Nothing at 0, nothing in local mode |

Tests: `link-suggestions.cloud.test.tsx` (real Apollo through `MockedProvider`; every write
by its variables, the vendor filter, the 10-link message, the member, the sidebar count, the
Info tab line), `LinkSuggestionLine.stories.test.tsx`,
`VendorLinkSuggestionsNote.stories.test.tsx`, `FilterGroup.stories.test.tsx`. Fixtures
`src/test/linkSuggestionFixtures.ts`. E2E `e2e/tests/mcp-link-suggestions.spec.ts` (cloud: a
suggestion sent through `/mcp` shows live, Add appends to the vendor, Reject, Restore, Delete
forever, the Info tab line, the member; axe light and dark).
