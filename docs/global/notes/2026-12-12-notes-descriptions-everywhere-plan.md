# Plan: vendor notes in Settings, and descriptions in the notes panel

Date: 2026-12-12. Status: 🔲 Pending (no code yet; waits for the owner's review of the
design). Design:
[`2026-12-12-notes-descriptions-everywhere-design.md`](2026-12-12-notes-descriptions-everywhere-design.md).
Brainstorming log:
[`2026-12-12-brainstorming-notes-descriptions-everywhere.md`](2026-12-12-brainstorming-notes-descriptions-everywhere.md).

## Releases and PRs

**No server change, so no server-first release.** Both PRs change only `apps/web` (plus
docs and E2E). They do not depend on each other and can merge in any order. They ship in
the next normal release from `develop` to `main`.

| PR | Branch (suggested) | Contents | Size (code only, about) |
|---|---|---|---|
| A | `feature/vendor-notes-tab` | The vendor **Notes** tab (design 4.1, 5.1) | 300 lines |
| B | `feature/notes-panel-descriptions` | Descriptions and vendor links in the notes panel (design 4.2, 5.2); reverses D9 | 450 lines |

If the owner answers Q1 with "a section in the Info tab", PR A changes only task A.2 (the
section goes under Links in `VendorInfoForm`'s page, outside the form). If Q3 or Q4 get a
different answer, PR B changes only task B.4 or B.3.

**Gate tier.** Both PRs touch `apps/web/src/i18n/**`, which `scripts/gate.mjs` counts as
shared, so `pnpm gate` runs the **full** gate for both. Run heavy commands only through the
lock (`pnpm gate:*`). Finish each PR with `pnpm gate`.

**Every task brief** asks for the five-section report, "what the plan got wrong", and (for
UI) before and after screenshots in the scratchpad, with full paths.

---

## PR A: the vendor Notes tab

### Task A.1 `TargetNotesList`

Files: `apps/web/src/components/notes/TargetNotesList/` (`TargetNotesList.tsx`, `index.ts`,
`.stories.tsx`, `.stories.test.tsx`, `.test.tsx`).

- Props: `target: NoteTarget` (only `{ kind: 'vendor', id }` is used now; the type allows
  shelf and recipe for later, V9), `name: string` (the display name, for the headings).
- Reads `useLocations()`. For each location, a `LocationNoteRow` that calls
  `useLocationNotes(location.id)` and finds the note by `noteTargetKey(target)`.
- `canEdit = usePermissions().canEditLocation(location.id)`. `showReadOnly =
  roleAt(location.id) === 'viewer'`.
- A viewer row with no note returns `null`. A participant row with no note shows
  `NoteCard` with no note (Add a note).
- `onSave` is bound to `location.id` when the row renders; it calls
  `useSetLocationNote().setNote`, then `markNotesSeen(location.id, [saved])`, then the
  `notes.saved` / `notes.cleared` toast.
- The heading: `NoteHeading` with `notes.vendor` (names the vendor and the location).
- The empty line (`settings.vendors.notes.none`) when no row shows. The no-role line
  (`settings.vendors.notes.noLocations`) when `useLocations()` has loaded and is empty.
- A row whose read failed shows `settings.vendors.notes.loadError`; the other rows still
  show.

Tests (`TargetNotesList.test.tsx`, local mode through Dexie, and one cloud file with
`MockedProvider` if the role fixtures need it). Fixtures follow the location rule: a note
for the vendor at a location that is NOT the active one, a note for ANOTHER vendor at the
same location, and a second location.

| Test | Proves |
|---|---|
| user sees the vendor's note of every location, also one that is not the active location | reads each row's location |
| user does not see a note about another vendor | the target key filter |
| location participant sees Edit at one location, and a viewer at the other sees the read-only line and no Edit | per-location rights |
| a viewer location with no note is not listed; a participant location with no note shows Add a note | V3 |
| user can save a note at the second location, and the write names that location | the save binding |
| a changed note keeps the draft and shows the new note | `NoteChangedError` handling |
| the empty line, the no-role line | V3, the no-role case |
| one row's failed read shows its error line and the other rows still show | row independence |

Mutation checks (each must go red, then restore):

1. Read `useActiveLocation().activeLocationId` instead of `location.id` in the row.
2. Pass `canEdit={true}` for every row.
3. Remove the "viewer with no note returns `null`" branch.
4. Bind `onSave` to the first location's id.
5. Drop the `noteTargetKey(target)` lookup and show the first note of the location.

### Task A.2 The route and the tab

Files: `routes/settings/household/vendors/$id.tsx` (third `DetailTabs` link),
`routes/settings/household/vendors/$id/notes.tsx` (new), its `.stories.tsx`,
`.stories.test.tsx` and `notes.test.tsx`; `i18n/locales/en.json`, `tw.json` (keys of design
5.4, the `settings.vendors.*` ones).

- The page title stays the vendor name. The tab has an `h2` with
  `settings.vendors.notes.heading` (visually hidden).
- No unsaved-changes guard on this tab (design 5.1).
- `routeTree.gen.ts` is generated; check it is committed the way the other routes are.

Tests: the tab link shows on all three tabs and goes to `/settings/household/vendors/<id>/notes`;
the tab renders `TargetNotesList` with the vendor's display name (EN and TW);
`locales.test.ts` stays green (it also guards "here" and "this location").

Mutation check: remove the tab link: the tab test goes red.

### Task A.3 E2E

`e2e/tests/settings/vendors.spec.ts` (in the cloud list; runs in `local` and `cloud`):

- **user can write a vendor note on the vendor Notes tab and see it in the cart page
  notes** (local and cloud).
- **user sees the vendor's notes of two locations, and edits only where they are a
  participant** (cloud only: two locations, the person is a participant at one and a viewer
  at the other; set the roles through the E2E helpers used by `notes.spec.ts`).
- **user sees a note written on the cart page in another browser appear on the vendor
  Notes tab, live** (cloud only, two browsers: `addHouseholdMember`, `newUserContext`).

`e2e/tests/notes.spec.ts`: add the vendor Notes tab to its accessibility test (light and
dark, 390×844), or `a11y.spec.ts` for `local`.

Run: `pnpm gate:e2e e2e/tests/settings/vendors.spec.ts e2e/tests/notes.spec.ts
e2e/tests/a11y.spec.ts --project=local`, then the first two with `--project=cloud`.

### Task A.4 Docs

- `apps/web/src/routes/settings/household/vendors/CLAUDE.md`: the Notes tab.
- `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*: one line that
  the vendor Settings page shows the same notes (L4 narrowed).
- Root `CLAUDE.md`, *Notes (cloud)*: one sentence for the vendor Notes tab.
- Design guide *Patterns › Notes* (`apps/design/src/content/docs/...`): where notes show.
  This adds the `apps/design/**` tier (`pnpm design:build`).
- `docs/INDEX.md`: the row's status.

Screenshots (scratchpad, full paths in the report): the vendor page before (two tabs) and
after (the Notes tab) at 390 px, EN and TW; a participant card with Edit and a viewer card
with the read-only line; dark mode once.

---

## PR B: descriptions and links in the notes panel

### Task B.1 `LinkList` (refactor first, no behaviour change)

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

### Task B.2 `NoteAbout`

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

### Task B.3 The panel takes `about`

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

### Task B.4 The pages pass `about`

Files (every user of `useNotesPanel` / `NotesPlaces`):
`components/pantry/PantryListView.tsx`, `ShelfGroupView.tsx`, `VendorGroupView.tsx`,
`RecipeGroupView.tsx`, `VendorDetailView.tsx`, `ShelfDetailView.tsx`,
`RecipeDetailView.tsx`, `routes/shopping/index.tsx`, `routes/shopping/$vendorId.tsx`,
`routes/cooking.tsx`.

- One helper, `aboutOf(row)` in `lib/noteAbout.ts`: `{ description, links }` from a vendor,
  shelf, recipe or location row (`undefined` for no row).
- The location card: `aboutOf(activeLocation)` on every page (Q3).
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

### Task B.5 E2E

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

### Task B.6 Docs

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

## Done when

- Both PRs merged into `develop` with `pnpm gate` green and the E2E files above green in
  `local` and `cloud`.
- Every mutation above was run and went red, and the report says so.
- The open questions Q1 to Q4 of the design are answered (or the recommendation stands).
