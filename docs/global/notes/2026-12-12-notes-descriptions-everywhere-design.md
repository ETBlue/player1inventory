# Design: vendor, shelf and recipe notes in Settings, and descriptions in the notes panel

Date: 2026-12-12. Status: ✅ Deployed: PR A (#625), PR B (#624) and gap G4 (#630) in release #632 (merge `6e26e798`, 2026-12-13). The owner answered Q1–Q4 on 2026-12-12, section 8. Since the answer to Q2 the Settings Notes tab covers shelves and recipes too. Owner request:
2026-12-12. Branch: `docs/notes-descriptions-everywhere`, on `develop` at `61d688cc`.
Brainstorming log:
[`2026-12-12-brainstorming-notes-descriptions-everywhere.md`](2026-12-12-brainstorming-notes-descriptions-everywhere.md).
Plan: [`2026-12-12-notes-descriptions-everywhere-plan.md`](2026-12-12-notes-descriptions-everywhere-plan.md).

Earlier work on the same problem (newest first):

- 2026-12-12 links: two rows per link, the address as a real link when read only (catalog
  templates plan PR L2d, #620) —
  [`../catalog-templates/2026-12-10-catalog-templates-design.md`](../catalog-templates/2026-12-10-catalog-templates-design.md).
- 2026-12-10 the notes panel follow-ups: top bar panels lie over the page, the notes button
  toggles, headings name the location, empty and filled icons (release #585) —
  `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and Cooking*.
- 2026-12-09 gap G7 closed: `notesDeletedWith(kind, id)` counts notes at every location of
  the household (notes design, 10.6).
- 2026-12-08 descriptions and notes (all 8 PRs deployed by release #591) —
  [`2026-12-07-notes-design.md`](2026-12-07-notes-design.md). Decisions D9 (no descriptions
  on Pantry, Shopping and Cooking) and L4 (notes only where the person acts).

This design changes two decisions of the notes design:

| Decision | Before | After (this design) |
|---|---|---|
| **D9** | Pantry, Shopping and Cooking do not show descriptions | **Reversed** (owner, 2026-12-12). The notes panel on those pages shows the description of each place it is about, and a vendor's links |
| **L4** | Notes show and are edited only on Pantry, Shopping and Cooking, never on a Settings page | **Narrowed** (owner, 2026-12-12). Three Settings pages also show notes: the vendor, shelf and recipe pages show that row's note at every location the person can see, and a participant or organizer can edit it there |

---

## 1. Goals

Two small additions, both owner requests of 2026-12-12:

1. **Vendor, shelf and recipe notes in Settings.** On Settings › Vendors › a vendor, a
   person sees the note about that vendor (target `vendor:<id>`) from every location they
   can see, and edits it where their location role allows. Since the owner's answer to Q2
   (2026-12-12), Settings › Shelves › a shelf (`shelf:<id>`) and Settings › Recipes › a
   recipe (`recipe:<id>`) get the same **Notes** tab.
2. **Descriptions in the notes panel.** On Pantry, Shopping and Cooking, the notes panel
   also shows what the household wrote about the place: its description, and for a vendor
   its links.

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | to see on the vendor page what each location wrote about Costco | know what every location needs from that shop, in one place |
| location participant or organizer | to edit my location's Costco note from the vendor page | update it while I am already looking at the vendor |
| location viewer | to read the Costco note of my location on the vendor page, with no edit button | know what the others want, without a way to change it by mistake |
| household owner or manager | the same Notes tab on a shelf page and a recipe page | see what each location wrote about "Top shelf" or "Curry" in one place |
| the person who goes shopping | to see the vendor's description ("bring the membership card") and its links (the online shop, the store list) in the cart page's notes | have everything about the shop in one place while I shop |
| a cook | to see the recipe's description on the Cooking recipe card's notes | follow the household's lasting tips while I cook |
| a person at a location | to see the location's own description in its notes | remember what the place is for |
| local mode user | the same, on this device | use the app the same way in both modes |
| app coder (a person or an AI agent) | no new server query, no new live kind, no new schema | change the web only, in one release |

## 2. What the user gets

### Before and after

#### App UI (household owner, manager, member with a location role)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Settings › Vendors › a vendor | two tabs, **Info** and **Items** | a third tab, **Notes**: one card per location the person has a role at, each with that location's note about the vendor |
| Settings › Recipes › a recipe | **Info** and **Items** | plus **Notes**, the same as the vendor's, for `recipe:<id>` |
| Settings › Shelves › a shelf | **Info** and **Filters** (filter shelf), **Info** and **Items** (selection shelf), **Info** only (system shelf) | plus **Notes** on every shelf type, for `shelf:<id>` |
| The **Notes** tab, location participant or organizer | — | ✎ on the card, or **Add a note** when that location has none; the same editor as the notes panel, the same "someone changed this note" check |
| The **Notes** tab, location viewer | — | the note only, with "You can read this note, but not change it." A location with no note is not listed for a viewer |
| The **Notes** tab, a person with no location role (an owner or manager with "No access" everywhere) | — | one line: notes belong to locations, and they can read the notes of locations where they have a role |

#### App UI (location organizer, participant, viewer)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Notes panel, every top bar panel | the location note | plus the location's description, after all the notes and one separator (4.4; it said "above the note" until 2026-12-12) |
| Notes panel on a cart page and on the Pantry vendor view | location note, then the vendor note | the vendor card also shows the vendor's description and its links (each address is a real link that opens in a new tab) |
| Notes panel on the Pantry shelf view and recipe view | location note, then the shelf or recipe note | that card also shows the shelf's or recipe's description |
| Cooking recipe card notes | the recipe note | plus the recipe's description |
| "No vendor", "Unsorted", "Not added to recipe" panels | the "none" note | no change: a "none" group has no row, so it has no description |
| Notes button, location viewer | shown only when a note exists | shown when a note OR a description (or vendor link) exists |
| Notes button icon and dot | filled when a note exists; a dot when a note is new | no change: filled and the dot still mean "a note", never "a description" |
| Shopping list, group views, checkout confirm | location note; card marks; the cart note | no change |

#### Frontend code (developer)

| Where | Before | After |
|---|---|---|
| `hooks/useNotesPanel.tsx` | `NotesPlace = { target, heading }` | `NotesPlace` gains an optional `about: { description?, links? }`. The page fills it from the row it already reads |
| `components/notes/NotesPanel` | note cards | the note cards, then one separator, then a `NoteAbout` block per place (4.4). `NoteCard` is unchanged (it held the block in the first version of PR B) |
| `components/shared/` | `LinksField` shows read-only links inside a form | a small read-only `LinkList`, shared by `LinksField` read only and `NoteAbout`, so a link opens the same way in both |
| `routes/settings/household/vendors/$id/notes.tsx`, `recipes/$id/notes.tsx`, `shelves/$shelfId/notes.tsx` | — | three new routes, each a thin wrapper of the generic `TargetNotesList`; one `LocationNoteRow` per location, each reading `useLocationNotes(location.id)` |
| `apollo/liveUpdates.ts` (`QUERIES_BY_KIND`) | — | no change: `LocationNotes` already refetches on `NOTE`, `GetVendors` / `GetShelves` / `GetRecipes` on `CATALOG`, `GetLocations` on `LOCATION` |

#### Server and data (developer)

| Where | Before | After |
|---|---|---|
| GraphQL, resolvers, Prisma, MCP | — | **no change** |

## 3. What the developer gets

- **No server change.** The vendor page reads `locationNotes(locationId)` once per location
  (the query the panel already uses), and the panel reads descriptions and links from rows
  the pages already load. So both PRs are web only, in one release, with no deploy order.
- **One rule for "who may edit a note" stays in one place:** the server's
  `setLocationNote` (`participant`). The web reads the role per location with
  `usePermissions().canEditLocation(id)`.
- **One way to show a read-only link** (`LinkList`), used by the vendor Info tab and the
  notes panel.
- Cost: one more tab on the vendor, shelf and recipe pages; each Notes tab makes one small
  request per location (section 4, V1); the notes panel gets one more optional input.

---

## 4. Decisions

### 4.1 The Notes tab on the vendor, shelf and recipe pages (request 1)

The table says "vendor"; V9 extends every row to shelves and recipes unchanged.

| # | Decision | Rejected, and why |
|---|---|---|
| V1 | **The web asks each location** with the existing `locationNotes(locationId)` query, through `useLocationNotes(location.id)`, in one row component per location. No server change | **A new server query `notesForTarget(target)`** with `locationIdsWithRole(ctx, 'viewer')`: one request instead of N, but it needs a server-first release (two releases), a new entry in `QUERIES_BY_KIND.NOTE`, a resolver, its tests, its role filter, and a second read path in local mode anyway. A household has few locations (the app is for families), each answer is at most a few dozen short notes, and every answer is cached and shared with the panel. If a household with many locations makes this slow, the server query can come later with no web change outside the hook |
| V2 | **Which locations:** the locations the person has a role at, from `useLocations()` (the switcher list), in the person's own order. A `NOTE` event reaches exactly these people (`shouldDeliver`), so the page stays live | **Every location of the household** (`useHouseholdLocations()`, with "No access" rows): the server refuses `locationNotes` without a role (L7), so the rows would only show an error or a lock. An owner or manager with no role somewhere learns the notes exist only through the delete confirm count (G7), as today |
| V3 | **A location with no note:** shown with **Add a note** for a participant or organizer there; not shown for a viewer there. When nothing is shown at all, one line says "No location has a note for Costco yet." | **Always show every location, empty ones as "No note"**: noise for a viewer, who cannot add one |
| V4 | **Editing:** the same `NoteCard` and `NoteEditor` as the panel, saved with `useSetLocationNote()` and `baseUpdatedAt`; `NoteChangedError` keeps the draft and shows the new note; `TextTooLongError` as today. The save is bound to the row's location id, fixed when the row renders. A save marks the saved note seen (`markNotesSeen`), like the panel | **A form with one Save for all locations**: the top-bar Save of the Info tab would then save notes and catalog fields together, but they have different rights and different "changed" rules |
| V5 | **Who:** `usePermissions().canEditLocation(location.id)` (participant or organizer) shows ✎; anyone else reads, with `notes.readOnly` only for a KNOWN viewer (`roleAt(id) === 'viewer'`). Local mode: one person, every location, always editable | — |
| V6 | **A tab, not a section in the Info tab** (owner, Q1, answered 2026-12-12). Route `vendors/$id/notes.tsx`, label **Notes**. The Info tab has the top-bar Save and the unsaved-changes guard; a note saves on its own. Mixing the two on one tab would make people think the top-bar Save saves the note | **A section under Links on the Info tab**: one less tap, but the two Save rules would sit side by side |
| V7 | **The heading of each card names the location** ("Note for Costco at Home": the existing `notes.vendor` key with `NoteHeading`). Never "here" | — |
| V8 | **Viewing the tab does not mark notes seen.** The "new" dot belongs to the notes button on the location pages; a person who reads the note in Settings and then opens Pantry still sees the dot once | **Mark seen on view**: also fine, but it would add `noteSeen` writes to a page with no notes button, and a person who scrolls past a card has not read it |
| V9 | **Vendors, shelves and recipes** (owner, Q2, answered 2026-12-12: "yes, in scope now"). One generic `TargetNotesList({ target, name })` serves all three; each page adds one route and one tab link (section 5.1). The "none" groups (No vendor, Unsorted, Not added to recipe) have no Settings page, so their notes stay on Pantry and Shopping only. Tags, tag types and items have no notes (L1) | **Only vendors** (the first version of this design): the owner asked for all three |
| V10 | **Live updates:** `NOTE` refetches `LocationNotes`; nothing new | — |

### 4.2 Descriptions and links in the notes panel (request 2)

| # | Decision | Rejected, and why |
|---|---|---|
| P1 | **Replaced on 2026-12-12 by the owner's order (section 4.4).** Built first, in the first version of PR B (#624): **each note card shows the description of its own place, above the note** (`NoteAbout`). The card heading stays the note heading. The description has a small muted label, **Description**, so nobody mistakes it for the note | **A separate "About" card at the top of the panel**: two cards for one place, and with two places (location, then vendor) the reader must match them up |
| P2 | **The location card shows the location's description too**, on every top bar panel (owner, Q3, answered 2026-12-12: yes) | **Only catalog rows** (the owner's words were "household-level info"): the location description is the same kind of lasting text, and leaving it out would need a rule the reader cannot see |
| P3 | **Vendor links**, read only, under the vendor's description: the kind (or the custom title) and the address as a real link that opens in a new tab, the same as `LinksField` read only since PR L2d (one `LinkList` component). "Other links" (a kind this app does not know) are listed too | **Links as icon buttons** ("Open the online shop"): shorter, but the person cannot see which address they open |
| P4 | **"None" groups show nothing extra:** `vendor:none`, `shelf:none`, `recipe:none` have no row | — |
| P5 | **An empty description shows nothing**, no label, no "No description" line. Same for an empty link list | — |
| P6 | **Long text is folded:** a description over 3 lines shows 3 lines (`line-clamp-3`) and a **Show more** / **Show less** button (`aria-expanded`), only when it really overflows. The note itself is never folded | **Always the full text:** up to 1000 characters pushes the note out of view on a phone. **Cut to one line like the Settings lists:** too short to read in the place where it is useful |
| P7 | **The notes button for a viewer** shows when a note OR an about block has something (`hasContent`). For a participant or organizer the button is always there, as today | **Button only when a note exists**: a viewer could never read a vendor's description on Shopping |
| P8 | **The filled icon and the "new" dot still mean "a note"** (owner, Q4, answered 2026-12-12: a description alone does not fill the icon). A description has no author and no time (D8), so it has no dot; and a filled icon on every vendor with a description would hide the one signal that someone left a note | **Filled when a description exists**: the icon would be filled almost everywhere |
| P9 | **Where the data comes from:** the page that builds the places passes `about` from the row it already reads: `useLocations()` (location), `useVendors()` (vendor, with `links`), `useShelves()`, `useRecipes()`. `useNotesPanel` does not read catalog rows itself | **`useNotesPanel` reads the rows by target**: hides four more queries inside a hook that the Cooking card calls once per recipe |
| P10 | **Who may read:** every person with a location role is a household `member` (a location role counts only while the `HouseholdMember` row exists, decision H18), and catalog reads ask `member`. So every person who sees the panel may read the descriptions | — |
| P11 | **Live updates:** a vendor, shelf or recipe description or link change publishes `CATALOG`, which refetches `GetVendors`, `GetShelves`, `GetRecipes`; a location description publishes `LOCATION`, which refetches every active query. The page rebuilds `about`, and an open panel shows the new text at once. A description has no draft in the panel, so nothing is lost | — |
| P12 | **The checkout confirm** shows the cart note only, no description (it is a confirm, not a place to read) | — |
| P13 | **The MCP is unchanged:** it already returns vendor, location and household descriptions (notes design, section 8) | — |

### 4.4 The order in the panel (owner, 2026-12-12, after the review of #624)

The owner reviewed the first version of PR B, where each note card held its own place's
description. Decision, from the top of the panel ("location" means the ACTIVE location):

| # | Shows | Notes |
|---|---|---|
| 1 | the location's own note (target `location`) | as before |
| 2 | the shelf, vendor or recipe note of that location, when the page is about one | the cart note IS the vendor note (`vendor:<id>`, or `vendor:none` on the No vendor cart), so it is here |
| 3 | ONE full-width separator | `h-px bg-accessory-default`, the panel's side padding undone (`-mx-4`), `aria-hidden`; the same token as the link separator of #620. Only when a note card AND a description show |
| 4 | the location's description | `NoteAbout`, its own block, a `<section>` named by its `h3` "About My Home" (`notes.about.heading`) |
| 5 | the shelf, vendor or recipe description, then the vendor's links | the same block, "About Costco" |

Rules kept from 4.2: the 3-line fold with Show more / Show less (P6); an empty description
shows nothing (P5); a description alone does not fill the icon and adds no "new" dot (P8);
a viewer gets the button when a note, a description or a link exists (P7); the read-only
line shows only when a note shows. The "none" groups have no row, so no description (P4).

Choices made with it (not asked of the owner):

| Question | Chosen | Rejected, and why |
|---|---|---|
| What heads a description block, now that it is not under a note heading? | "About {name}" / 「關於{name}」 (a heading per place) | the old small label "Description": with two places in one list, the reader could not tell whose description it is. "Description of {name}" reads wrong for a vendor with only links |
| A viewer with no note at all | only the descriptions, with no separator above them | a separator with nothing above it separates nothing |
| A participant with no note | the note cards still show (Add a note), so the separator shows too | — |
| Where the viewer's read-only line goes | after the notes, before the separator | after the descriptions: it is about the notes |

### 4.3 D9 reversed: the reason

D9 (2026-12-08) kept descriptions out of Pantry, Shopping and Cooking because those pages
"have notes", and to keep the lists short on a phone. The owner found that the person who
shops or cooks is the one who needs the lasting facts too ("bring the membership card",
the store list link), and that going to Settings for them is too far. The panel is closed
by default (L10), so showing descriptions inside it costs no space on the page. Pantry,
Shopping and Cooking still show no description OUTSIDE the panel: list cards, group cards
and cart cards do not change.

---

## 5. Web

### 5.1 The Notes tab on the vendor, shelf and recipe pages

All three detail pages already have the row-2 tab layout (`DetailTabs` in
`LayoutInnerPages`' `tabs`, checked 2026-12-12). So each page adds one `DetailTab` link and
one child route; no page needs a new layout.

| Page | Tabs today | Change |
|---|---|---|
| `routes/settings/household/vendors/$id.tsx` | Info · Items | plus **Notes** (`settings.vendors.tabs.notes`); new child route `vendors/$id/notes.tsx` |
| `routes/settings/household/recipes/$id.tsx` | Info · Items | plus **Notes** (`settings.recipes.tabs.notes`); new child route `recipes/$id/notes.tsx` |
| `routes/settings/household/shelves/$shelfId.tsx` | Info · Filters (filter shelf), Info · Items (selection shelf), Info only (system shelf) | plus **Notes** on EVERY shelf type (`settings.shelves.tabs.notes`); new child route `shelves/$shelfId/notes.tsx`. A system shelf goes from one tab to two. The entity switcher's `switchTo` keeps `/notes` for every shelf (today it keeps `/filters` and `/items` only when the next shelf has that tab, else it opens Info) |

| Part | What |
|---|---|
| each `notes.tsx` | `<TargetNotesList target={{ kind, id }} name={displayName(row)} />` with `kind` `vendor`, `recipe` or `shelf` |
| `components/notes/TargetNotesList` (new) | reads `useLocations()`; one `LocationNoteRow` per location; the empty line (V3) and the no-role line (section 2) |
| `LocationNoteRow` (inside `TargetNotesList`) | `useLocationNotes(location.id)`; `NoteCard` with the heading of its kind (`notes.vendor`, `notes.shelf`, `notes.recipe`, each names the row and the location), `canEdit = canEditLocation(location.id)`, `onSave` bound to `location.id`; returns `null` for a viewer with no note; a small error line when its read fails (the other rows still show) |

The tab has no unsaved-changes guard: an open editor keeps its draft only while it is
open, the same as the panel. Leaving the tab with an open editor drops the draft (known
gap, the same as the panel today). The detail layouts' leave guard
(`useDetailLeaveGuard`) watches only the Info tab's dirty state, so the Notes tab does not
change it.

The Settings › Shelves list's "Unsorted" row is not a link, so `shelf:none` has no Notes
tab; nor do `vendor:none` and `recipe:none` (V9).

### 5.2 The notes panel

| Part | What |
|---|---|
| `NotesPlace.about?: { description?: string; links?: Link[] }` | filled by each page (P9) |
| `NotesPanelEntry.about` | passed through to `NoteCard` |
| `NotesPanel` | since 4.4: the note cards (a viewer: only those with a note), then one separator when notes and descriptions both show, then `NoteAbout` per place with content. (Until 4.4 `NoteCard` rendered `NoteAbout` above the note.) |
| `NoteAbout` (new, `components/notes/NoteAbout`) | the **Description** label and the folded text (`whitespace-pre-wrap break-words line-clamp-3`, Show more / Show less); `LinkList` for links |
| `LinkList` (new, `components/shared/LinkList`) | a compact read-only list: per link, the label (`linkLabel`, or the custom title) and the address. The address is `LinkAddress`, moved out of `LinksField.tsx` (today a private function there): an `https://` address is `<a target="_blank" rel="noopener noreferrer">` with the sr-only `links.opensNewTab`, anything else plain text. `LinksField` keeps its own two-row read-only layout and imports the same `LinkAddress` |
| `useNotesPanel` | `hasContent` for the viewer button rule (P7); `hasNote` (the icon) unchanged (P8) |

Pages that pass `about` (the places of `routes/CLAUDE.md`, *Notes on Pantry, Shopping and
Cooking*):

| Page | Location card | Narrower card |
|---|---|---|
| Pantry list, group views, Shopping list, Cooking | location description | — |
| Pantry vendor view, cart page | location description | vendor description and links (none for `vendor:none`) |
| Pantry shelf view | location description | shelf description (none for `shelf:none`) |
| Pantry recipe view | location description | recipe description (none for `recipe:none`) |
| Cooking recipe card | — | recipe description |

### 5.3 A11y

- The Notes tab (vendor, shelf, recipe): an `h2` "Notes for Costco" (visually hidden is fine, the tab names it);
  each card keeps its `NoteHeading`.
- `NoteAbout`: the label is text, not a heading, so the panel's heading order does not
  change. **Show more** is a `button` with `aria-expanded` and `aria-controls` the text.
- `LinkList`: a `<ul>` with `aria-label` "Links of Costco"; each link names its address and
  says it opens in a new tab.
- Colours: design tokens only (`text-foreground-muted` for the label;
  `colorTokens.guard.test.ts`).
- `e2e/tests/a11y.spec.ts`: the vendor, shelf and recipe Notes tabs (light, dark, 390×844) and a cart page
  panel with a description and links.

### 5.4 i18n (EN and TW drafts)

The name rule: never "here" or "this location"; name the location
(`locales.test.ts` guards it).

| Key | EN | TW |
|---|---|---|
| `settings.vendors.tabs.notes`, `settings.recipes.tabs.notes`, `settings.shelves.tabs.notes` | Notes | 便條 |
| `settings.notes.heading` | Notes for {{name}} | {{name}}的便條 |
| `settings.notes.none` | No location has a note for {{name}} yet. | 還沒有任何據點有給{{name}}的便條。 |
| `settings.notes.noLocations` | Notes belong to locations. You can read the notes of the locations where you have a role. | 便條屬於據點。你可以看你有角色的據點的便條。 |
| `settings.notes.loadError` | Could not load the note of {{location}}. | 無法載入{{location}}的便條。 |
| `notes.about.description` | Description | 說明 |
| `notes.about.showMore` | Show more | 顯示更多 |
| `notes.about.showLess` | Show less | 收合 |
| `notes.about.linksOf` | Links of {{name}} | {{name}}的連結 |

The four `settings.notes.*` keys are shared by the three pages (one component). The card headings reuse `notes.vendor`, `notes.shelf`, `notes.recipe` and `notes.location`. The TW texts are drafts for
the owner.

---

## 6. Tests

| Area | Tests |
|---|---|
| `TargetNotesList` | a note at a location that is NOT the active one shows (so "reads the active location only" fails); two locations, participant at one and viewer at the other: ✎ only on the first, `notes.readOnly` only on the second; a viewer location with no note is not listed; a participant location with no note shows Add a note; a save at the second location sends ITS id; `NOTE_CHANGED` keeps the draft; the empty line; the no-role line; one row's failed read leaves the others; the same component with a `shelf` and a `recipe` target picks the right key and heading |
| Shelf and recipe routes | the Notes tab link on every tab, on a filter, a selection and a system shelf; the shelf entity switcher keeps `/notes` |
| `NoteAbout`, `LinkList` | empty description and no links render nothing; a long text shows Show more, a short one does not (the overflow is measured, so the test mocks `scrollHeight`); each link has `target="_blank"` and `rel="noopener noreferrer"`; the custom title shows for a custom link |
| `useNotesPanel` | a viewer with a description and no note sees the button; the icon stays "empty" with only a description; the dot never shows for a description |
| Pages | the cart page shows the vendor's description and links; the No vendor cart shows none; the shelf and recipe views; the Cooking card; two vendors with different descriptions, so "the wrong row" fails |
| Live | `refetchForKinds(client, ['CATALOG'])` updates an open panel's description |

Mutation checks: the plan lists them per task.

## 7. Known gaps

- **G1. N requests on each Notes tab** (V1): one `LocationNotes` request per
  location. Fine for a family; a server query can replace it later. **Follow-up:** issue
  [#629](https://github.com/ETBlue/player1inventory/issues/629) (server query first, then
  the web; see the plan, *Follow-ups*).
- **G2. An owner or manager with no role at a location** does not see its notes on the
  vendor page (L7 holds).
- **G4. Leaving the Notes tab with an open editor drops the draft**, like the panel.
  **Closed 2026-12-12** (branch `fix/notes-unsaved-draft-guard`, #630, deployed in release #632): `NoteDraftGuard` asks
  first on the Notes tab and in the notes panel (a tab, Back, a link, the switcher, closing
  the panel, the page close or reload). **A change of the active location asks too since
  2026-12-13** (branch `fix/notes-draft-location-switch`): `ActiveLocationProvider` asks the
  blockers registered with `useLocationSwitchBlocker` before the person's own switch, and
  the panel's `NoteDraftGuard` registers one while a draft is unsaved. Cancel keeps the
  location; Discard switches. The app's own move off a lost location does not ask.
  **Closed 2026-12-13** (branch `fix/notes-draft-cancel-goback`): after Cancel on the app's
  Back, a later Back may go to the fallback page. `goBack` now saves the cut history only when
  its push lands (`docs/global/bugs/2026-12-13-bug-goback-after-cancel.md`).
- **G5. The checkout confirm shows no description** (P12).

## 8. Open questions for the owner (all answered 2026-12-12)

| # | Question | Recommendation | Owner's answer (2026-12-12) |
|---|---|---|---|
| Q1 | Vendor notes: a third tab **Notes**, or a section at the end of the **Info** tab? | A tab | ✅ **A tab** (V6) |
| Q2 | Should the shelf and recipe Settings pages get the same Notes tab? | Later, if asked | ✅ **Yes, in scope now** (V9, section 5.1) |
| Q3 | Should the location card of every panel show the location's description? | Yes | ✅ **Yes** (P2) |
| Q4 | Should a description alone make the notes button look filled? | No | ✅ **No** (P8) |
