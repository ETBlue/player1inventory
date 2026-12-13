# Plan: vendor, shelf and recipe notes in Settings, and descriptions in the notes panel

Date: 2026-12-12. Status: ✅ Deployed: PR A (#625), PR B (#624) and gap G4 (#630) in release #632 (merge `6e26e798`, 2026-12-13). The owner answered Q1–Q4 on 2026-12-12
(design section 8). The answer to Q2 added the shelf and recipe Notes tabs to PR A. Design:
[`2026-12-12-notes-descriptions-everywhere-design.md`](2026-12-12-notes-descriptions-everywhere-design.md).
Brainstorming log:
[`2026-12-12-brainstorming-notes-descriptions-everywhere.md`](2026-12-12-brainstorming-notes-descriptions-everywhere.md).

## Releases and PRs

**No server change, so no server-first release.** Both PRs change only `apps/web` (plus
docs and E2E). They do not depend on each other and can merge in any order. They ship in
the next normal release from `develop` to `main`.

| PR | Branch (suggested) | Contents | Size (code only, about) |
|---|---|---|---|
| A | `feature/settings-notes-tabs` | The **Notes** tab on the vendor, recipe and shelf pages (design 4.1, 5.1) | 450 lines |
| B | `feature/notes-panel-descriptions` | Descriptions and vendor links in the notes panel (design 4.2, 5.2); reverses D9 | 450 lines |

**Why the shelf and recipe tabs go in PR A, not in a new PR.** The three pages share one
component (`TargetNotesList`) and the same four `settings.notes.*` keys. Each page adds only
a tab link and a thin route. Together they stay under the 800-line guide. In a separate
PR, the component would first merge with only one page using it.

**Gate tier.** Both PRs touch `apps/web/src/i18n/**`, which `scripts/gate.mjs` counts as
shared, so `pnpm gate` runs the **full** gate for both. Run heavy commands only through the
lock (`pnpm gate:*`). Finish each PR with `pnpm gate`.

**Every task brief** asks for the five-section report, "what the plan got wrong", and (for
UI) before and after screenshots in the scratchpad, with full paths.

---

## PR A: the Notes tab on the vendor, recipe and shelf pages

**Status: ✅ built 2026-12-12 on `feature/notes-settings-tabs` (#625); deployed in release #632 (merge `6e26e798`).**
What changed from the tasks below: the E2E tests are in a new file,
`e2e/tests/settings/notes-tabs.spec.ts` (in the cloud list), not in the three Settings spec
files; and the route stories share one helper, `src/test/notesTabStory.tsx`.

All three detail layouts already have the row-2 tabs (`DetailTabs` as
`LayoutInnerPages`' `tabs`; checked 2026-12-12): vendor Info · Items, recipe Info · Items,
shelf Info · Filters / Info · Items / Info only. So each page adds one `DetailTab` link and
one child route. No page needs a new layout.

### Task A.1 `TargetNotesList` ✅

Files: `apps/web/src/components/notes/TargetNotesList/` (`TargetNotesList.tsx`, `index.ts`,
`.stories.tsx`, `.stories.test.tsx`, `.test.tsx`); `i18n/locales/en.json`, `tw.json` (the
four shared `settings.notes.*` keys of design 5.4).

- Props: `target: NoteTarget` with an id (`vendor`, `shelf` or `recipe`; never a "none"
  target, never `location`), `name: string` (the display name, for the headings).
- Reads `useLocations()`. For each location, a `LocationNoteRow` that calls
  `useLocationNotes(location.id)` and finds the note by `noteTargetKey(target)`.
- `canEdit = usePermissions().canEditLocation(location.id)`. `showReadOnly =
  roleAt(location.id) === 'viewer'`.
- A viewer row with no note returns `null`. A participant row with no note shows
  `NoteCard` with no note (Add a note).
- `onSave` is bound to `location.id` when the row renders. It calls
  `useSetLocationNote().setNote`, then `markNotesSeen(location.id, [saved])`, then the
  `notes.saved` / `notes.cleared` toast.
- The heading: `NoteHeading` with the key of the target's kind (`notes.vendor`,
  `notes.shelf`, `notes.recipe`). Each names the row and the location.
- The empty line (`settings.notes.none`) when no row shows. The no-role line
  (`settings.notes.noLocations`) when `useLocations()` has loaded and is empty.
- A row whose read failed shows `settings.notes.loadError`; the other rows still show.
- Stories: vendor, shelf and recipe targets; participant and viewer; empty.

Tests (`TargetNotesList.test.tsx`, local mode through Dexie, and one cloud file with
`MockedProvider` if the role fixtures need it). Fixtures follow the location rule: a note
for the target at a location that is NOT the active one; a note for ANOTHER row of the same
kind at the same location; a note for a row of ANOTHER kind with the SAME id string (so a
key built from the id alone fails); a second location.

| Test | Proves |
|---|---|
| user sees the row's note of every location, also one that is not the active location | reads each row's location |
| user does not see a note about another vendor, nor a shelf note with the same id | the target key filter, kind included |
| location participant sees Edit at one location, and a viewer at the other sees the read-only line and no Edit | per-location rights |
| a viewer location with no note is not listed; a participant location with no note shows Add a note | V3 |
| user can save a note at the second location, and the write names that location and the target | the save binding |
| a changed note keeps the draft and shows the new note | `NoteChangedError` handling |
| a shelf target and a recipe target show the shelf and recipe headings | one component, three kinds |
| the empty line, the no-role line | V3, the no-role case |
| one row's failed read shows its error line and the other rows still show | row independence |

Mutation checks (each must go red, then restore):

1. Read `useActiveLocation().activeLocationId` instead of `location.id` in the row.
2. Pass `canEdit={true}` for every row.
3. Remove the "viewer with no note returns `null`" branch.
4. Bind `onSave` to the first location's id.
5. Drop the `noteTargetKey(target)` lookup and show the first note of the location.
6. Build the key as `vendor:${id}` whatever the kind (the shelf test goes red).

### Task A.2 The vendor Notes tab ✅

Files: `routes/settings/household/vendors/$id.tsx` (third `DetailTabs` link),
`routes/settings/household/vendors/$id/notes.tsx` (new), its `.stories.tsx`,
`.stories.test.tsx` and `notes.test.tsx`; `settings.vendors.tabs.notes` in both locales.

- The page title stays the vendor name. The tab has an `h2` with `settings.notes.heading`
  (visually hidden).
- No unsaved-changes guard on this tab (design 5.1).
- `routeTree.gen.ts` is generated; check it is committed the way the other routes are.

Tests: the tab link shows on all three tabs and goes to
`/settings/household/vendors/<id>/notes`; the tab renders `TargetNotesList` with
`{ kind: 'vendor', id }` and the vendor's display name (EN and TW); `locales.test.ts` stays
green (it also guards "here" and "this location").

Mutation check: remove the tab link (the tab test goes red).

### Task A.3 The recipe Notes tab ✅

Files: `routes/settings/household/recipes/$id.tsx` (third `DetailTabs` link; today Info ·
Items), `routes/settings/household/recipes/$id/notes.tsx` (new), stories, smoke test,
`notes.test.tsx`; `settings.recipes.tabs.notes`.

The same as A.2, with `{ kind: 'recipe', id }`. Tests: the tab link on both other tabs; the
right target and name.

Mutation check: pass `kind: 'vendor'` in the recipe route (the target test goes red).

### Task A.4 The shelf Notes tab ✅

Files: `routes/settings/household/shelves/$shelfId.tsx`,
`routes/settings/household/shelves/$shelfId/notes.tsx` (new), stories, smoke test,
`notes.test.tsx`; `settings.shelves.tabs.notes`.

- The tab link goes after the type's own tab, OUTSIDE the `shelf.type === 'filter'` and
  `shelf.type === 'selection'` branches, so every shelf type has it. A system shelf, which
  has only Info today, gets Info · Notes. Update the comment above `tabs` ("a system shelf
  only Info").
- The entity switcher: `switchTo` keeps `/notes` for every next shelf (add
  `tabSuffix === '/notes'` to `keepsTab`).
- `{ kind: 'shelf', id: shelfId }`.

Tests: the Notes link on a filter, a selection and a system shelf; the switcher keeps
`/notes` when it moves from a filter shelf to a selection shelf, and still opens Info from
`/filters` to a selection shelf.

Mutation checks: put the link inside the `filter` branch (the selection and system shelf
tests go red); drop the `/notes` case from `keepsTab` (the switcher test goes red).

### Task A.5 E2E ✅

All the files below are in the cloud list. Run them in `local` and `cloud`.

- `e2e/tests/settings/vendors.spec.ts`:
  - **user can write a vendor note on the vendor Notes tab and see it in the cart page
    notes** (local and cloud);
  - **user sees the vendor's notes of two locations, and edits only where they are a
    participant** (cloud only: participant at one location, viewer at the other; set the
    roles with the helpers `notes.spec.ts` uses);
  - **user sees a note written on the cart page in another browser appear on the vendor
    Notes tab, live** (cloud only, two browsers: `addHouseholdMember`, `newUserContext`).
- `e2e/tests/settings/recipes.spec.ts`: **user can write a recipe note on the recipe Notes
  tab and see it on the Cooking recipe card** (local and cloud).
- `e2e/tests/settings/shelves.spec.ts`: **user can write a shelf note on the shelf Notes
  tab and see it in the Pantry shelf view notes** (local and cloud), and **user sees the
  Notes tab on a filter shelf and a selection shelf**.
- Accessibility: the three Notes tabs in the accessibility test of `notes.spec.ts`, or in
  `a11y.spec.ts` for `local` (light, dark, 390×844).

Also run, for the pages the notes appear on and the tabs that changed: `notes.spec.ts`,
`shelves.spec.ts`, `cooking.spec.ts`, `shopping.spec.ts`, `settings-link-back.spec.ts`
(the detail tabs) and `entity-switcher.spec.ts` (the shelf switcher).

Run: `pnpm gate:e2e e2e/tests/settings/vendors.spec.ts e2e/tests/settings/recipes.spec.ts
e2e/tests/settings/shelves.spec.ts e2e/tests/notes.spec.ts e2e/tests/a11y.spec.ts
--project=local`, then the files in the cloud list with `--project=cloud`. Check the
selection with `--list` first.

### Task A.6 Docs ✅

- `apps/web/src/routes/settings/household/vendors/CLAUDE.md` and
  `apps/web/src/routes/settings/household/recipes/CLAUDE.md`: the Notes tab. Shelves have
  no `CLAUDE.md` of their own: write it in `apps/web/src/routes/settings/CLAUDE.md`.
- `apps/web/src/routes/settings/CLAUDE.md`, *The tabs in row 2*: Notes on the three pages
  (the table there lists the tabs of each page).
- `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*: one line that
  the vendor, shelf and recipe Settings pages show the same notes (L4 narrowed).
- Root `CLAUDE.md`, *Notes (cloud)*: one sentence for the Notes tabs.
- Design guide *Patterns › Notes* (`apps/design/src/content/docs/...`): where notes show.
  This adds the `apps/design/**` tier (`pnpm design:build`).
- `docs/INDEX.md`: the row's status.

Screenshots (scratchpad, full paths in the report): the vendor, recipe and shelf pages
before (their tabs) and after (the Notes tab) at 390 px, EN and TW; a system shelf with
its new second tab; a participant card with Edit and a viewer card with the read-only
line; dark mode once.

---

## PR B: descriptions and links in the notes panel

**Status (2026-12-12): ✅ built** on `feature/notes-panel-descriptions` (PR #624; deployed in
release #632, merge `6e26e798`). **2026-12-12, after the owner's review of #624:** the panel lists every note first, then one separator, then every description (design 4.4); `NoteCard` takes no `about` any more, `NoteAbout` is its own block headed "About {name}". What the build did differently from the tasks below:

- B.3: the location place of every top bar panel comes from one new hook,
  `useLocationNotesPlace()` (`hooks/useNotesPanel.tsx`), instead of each page building it
  and calling `aboutOf(activeLocation)` itself. So the "drop `about` on the location place"
  mutation lives in that hook.
- B.3: `NotesButton` takes `hasAbout` (not a `hasContent` from the hook). The viewer's
  `notes.readOnly` line shows only when a NOTE shows, not for a panel of descriptions only.
- B.4: `aboutOf(row, name)` takes the name the page shows (it names the link list).
- B.4: the `CATALOG` live test is a local test (`routes/shopping/notes.test.tsx`: the open
  panel shows a new description after `['vendors']` is read again); the cloud mapping
  `CATALOG` → `GetVendors` is unchanged and already tested in `apollo/liveUpdates.test.ts`.

### Task B.1 `LinkList` (refactor first, no behaviour change) ✅

Files: `components/shared/LinkList/` (new: `LinkList.tsx`, `index.ts`, stories, smoke test,
`.test.tsx`); `components/shared/LinksField/LinksField.tsx`.

- Move `LinkAddress` (today a private function at the end of `LinksField.tsx`) into
  `LinkList.tsx` and export it. `LinksField` imports it; its read-only layout does not
  change.
- `LinkList({ links, name })`: a `<ul aria-label={t('notes.about.linksOf', { name })}>`; per
  link, the label (the custom title, else `linkLabel(kind)`) and `LinkAddress`. "Other
  links" (unknown kind) are listed with `links.kinds.other`.

Tests: an `https://` address is a link with `target="_blank"` and `rel="noopener
noreferrer"` and the sr-only "(opens in a new tab)"; a non-`https` address is plain text;
a custom link shows its title; the existing `LinksField` tests and
`vendors/$id.links.test.tsx` stay green unchanged.

Mutation checks: drop `rel` (red); drop the `isLinkUrl` check (the plain-text test goes
red).

### Task B.2 `NoteAbout` ✅

Files: `components/notes/NoteAbout/` (new, with stories, smoke test and `.test.tsx`).

- Props: `description?: string`, `links?: Link[]`, `name: string`.
- Nothing at all when both are empty (P5).
- The `notes.about.description` label (`text-xs text-foreground-muted`), the text with
  `whitespace-pre-wrap break-words`, folded at 3 lines (`line-clamp-3`). Show more / Show
  less (`notes.about.showMore` / `showLess`) only when the text overflows (measure
  `scrollHeight > clientHeight` after layout; jsdom measures 0, so tests mock the two
  values).
- `LinkList` under the text.

Tests: empty renders nothing; a long text shows Show more and `aria-expanded="false"`, a
click shows the whole text and Show less; a short text has no button; links render.

Mutation checks: remove `line-clamp-3` (the fold test goes red); render the label when the
description is empty (red).

### Task B.3 The panel takes `about` ✅

Files: `hooks/useNotesPanel.tsx`, `components/notes/NotesPanel/NotesPanel.tsx`,
`components/notes/NoteCard/NoteCard.tsx`, their tests and stories.

- `NotesPlace.about?: { description?: string; links?: Link[] }`; passed to
  `NotesPanelEntry.about`, then to `NoteCard`, which renders `NoteAbout` above the note.
- `NotesPanel` keeps a viewer's entry when it has a note OR an about block with content.
- `useNotesPanel`: a new `hasContent` (a note, or an about block with content) decides
  whether a viewer gets the button (P7). `hasNote` (the filled icon) and the dot stay
  about notes only (P8).
- Stories: a panel with a location description, a vendor card with description and three
  links, a long description.

Tests (`useNotesPanel` and `NotesPanel` tests): a viewer with only a vendor description sees
the button and the card; the icon stays "empty" (`data-note-state="empty"`) with only a
description; no dot for a description; a participant's card shows the description above
the editor.

Mutation checks: use `hasContent` for `hasNote` (the "icon stays empty" test goes red);
keep the old viewer rule `shown.length > 0` (the viewer test goes red); drop `NoteAbout`
from `NoteCard` (red).

### Task B.4 The pages pass `about` ✅

Files (every user of `useNotesPanel` / `NotesPlaces`):
`components/pantry/PantryListView.tsx`, `ShelfGroupView.tsx`, `VendorGroupView.tsx`,
`RecipeGroupView.tsx`, `VendorDetailView.tsx`, `ShelfDetailView.tsx`,
`RecipeDetailView.tsx`, `routes/shopping/index.tsx`, `routes/shopping/$vendorId.tsx`,
`routes/cooking.tsx`.

- One helper, `aboutOf(row)` in `lib/noteAbout.ts`: `{ description, links }` from a vendor,
  shelf, recipe or location row (`undefined` for no row).
- The location card: `aboutOf(activeLocation)` on every page (owner, Q3: yes).
- The narrower card: the vendor (with links), shelf or recipe row the page already has;
  nothing for a "none" group (`vendor:none`, `shelf:none`, `recipe:none`).
- The Cooking recipe card: `aboutOf(recipe)`.

Tests: extend `components/pantry/pantryNotes.test.tsx`, `routes/shopping/notes.test.tsx`,
`routes/cooking.notes.test.tsx`. Fixtures: two vendors (and two shelves, two recipes) with
DIFFERENT descriptions, so "the wrong row" fails; a "none" group page shows no
description.

| Test | Proves |
|---|---|
| user sees Costco's description and links in the cart page notes, and not another vendor's | the vendor row |
| user sees no description on the No vendor cart's vendor card | P4 |
| user sees the shelf's description on the Pantry shelf view, and the recipe's on the recipe view and the Cooking card | shelf, recipe |
| user sees the location's description on the location card | P2 |
| an open panel shows a new vendor description after a `CATALOG` refetch (`refetchForKinds(client, ['CATALOG'])`) | P11 |

Mutation checks: pass the first vendor of `useVendors()` instead of the page's vendor (red);
map `vendor:none` to a vendor row (red); drop `about` on the location place (red).

### Task B.5 E2E ✅

`e2e/tests/notes.spec.ts` (local and cloud):

- **user sees the vendor's description and links in the cart page notes, and the link
  opens in a new tab** (check `target` and `href`, do not follow the link).
- **user sees the recipe's description on the Cooking recipe card notes.**
- **location viewer with no note sees the vendor's description in the notes** (cloud).
- The accessibility test of `notes.spec.ts`: a cart page panel with a description and
  links, light and dark, 390×844.

Also run (pages touched): `shopping.spec.ts`, `cooking.spec.ts`, `shelves.spec.ts`,
`vendors-group.spec.ts`, `recipes-group.spec.ts`, `settings/vendors.spec.ts` (the
`LinkAddress` move), `a11y.spec.ts`. `pnpm gate:e2e <files> --project=local`, then the
files in the cloud list with `--project=cloud`.

### Task B.6 Docs ✅

- Notes design D9: change the dated note to "reversed and built in PR B (#…)".
- Root `CLAUDE.md`, *Notes (cloud)*, the PR 6 paragraph: "Pantry, Shopping and Cooking
  show no description (D9)" becomes "… show descriptions only inside the notes panel (D9
  reversed 2026-12-12)".
- `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*: the about
  block, the viewer button rule, the filled icon rule.
- `apps/web/src/components/CLAUDE.md`: `LinkList`, `NoteAbout`.
- Design guide *Patterns › Notes*: descriptions in the panel (`pnpm design:build`).
- `docs/INDEX.md`: the row's status.

Screenshots: the cart page panel before and after (description and links) at 390 px, EN
and TW, light and dark; a long description folded and open; the Cooking card notes with a
recipe description; desktop once.

---

## Follow-ups

| Gap | What | State |
|---|---|---|
| G1 (design 7) | One `LocationNotes` request per location on each Notes tab. Fix: a server query such as `notesForTarget(target)` built on `locationIdsWithRole(ctx, 'viewer')`, released first; then `TargetNotesList` reads it, and the query joins `QUERIES_BY_KIND.NOTE` | 🔲 issue [#629](https://github.com/ETBlue/player1inventory/issues/629), milestone 1 |
| G4 (design 7) | An unsaved note draft was lost without a question on the Notes tab and in the panel | ✅ built 2026-12-12 on `fix/notes-unsaved-draft-guard` (`NoteDraftGuard`, #630); deployed in release #632 |
| G4, Back after Cancel | After Cancel on the app's Back, a later Back went to an older page or the fallback | ✅ fixed 2026-12-13 on `fix/notes-draft-cancel-goback` (`useAppNavigation` saves the cut when the push lands); #634, deployed in release #638 (merge `7f9224e7`, 2026-12-13) |
| G4, location switch | A switch of the active location dropped a panel draft without a question | ✅ built 2026-12-13 on `fix/notes-draft-location-switch` (`useLocationSwitchBlocker`); #631, deployed in release #638 (merge `7f9224e7`, 2026-12-13) |

## Done when

- Both PRs merged into `develop` with `pnpm gate` green and the E2E files above green in
  `local` and `cloud`.
- Every mutation above was run and went red, and the report says so.
- What was built matches the owner's answers to Q1–Q4 (2026-12-12, design section 8).
