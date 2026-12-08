# Brainstorming: descriptions and notes

Date: 2026-12-07 (round 1 and the review), 2026-12-08 (round 2: the new model; round 3: its review). Owner: ETBlue. Design: [`2026-12-07-notes-design.md`](2026-12-07-notes-design.md)
(same folder).

## The request

Family members leave each other sticky notes on the fridge, or write on a whiteboard by
the entrance. The owner wants the same in the app: a place to pass information to the
other people of the household.

Three kinds of note:

- a **cart note** (for example "Buy the brand with the blue lid"),
- a **location note** (for example "The freezer is broken, do not stock frozen food"),
- a **household note** (for example "Grandma visits on Saturday").

Every reader sees when each note was last updated, and who updated it. A reader is a
person in the app, or an AI agent that reads the household through the read-only MCP
endpoint (`/mcp`). The agent must take the notes into account when it gives suggestions.

## Questions and answers

| # | Question | Options | Owner's answer |
|---|---|---|---|
| 1 | What shape does a note have? | **One board each**: one note per place, like a small whiteboard. **Several sticky notes**: a list of notes per place | **One board each.** An empty text means "no note" |
| 2 | Who may write a note? | **Same as the place**: the people who may already change that place. **Everyone who can read**. **Managers only for the household note** | **Same as the place.** Cart and location notes: location `participant` or `organizer`. Household note: every household member (`member` and up). A location `viewer` only reads |
| 3 | Local mode too, or cloud only? | **Both modes**. **Cloud only** | **Both modes.** The main session had recommended cloud only, because notes are for families, and the agent reads cloud data only. The owner chose both |
| 4 | Where do notes show? | Settings only; where the person acts only; both | The owner's words: "both settings and where user acts. just that in where user acts, the note should be collapsed by default. there should be a hint in the UI that there is a note to read, and user can open the note in place to read, and then close the note to save UI space on mobile" |
| 5a | What is the hint that a note is there? | **Icon + new dot**: a note icon in the top bar, with a dot when a note changed since the person last opened it. **One-line strip**: the first line of the note under the top bar | **Icon + new dot** |
| 5b | Does the household note also show where the person acts? | **Yes, same hint**. **Settings only** | **Yes, same hint** |
| 6a | What happens to the cart note at checkout? | **Ask at checkout**: a checkbox in the checkout confirm. **Always keep**. **Always clear** | **Ask at checkout.** The checkbox "Clear the cart note" is checked by default; the person may keep the note |
| 6b | How long may a note be? | 280, **1000**, 5000 characters | **1000 characters**, plain text with line breaks, no formatting |
| 7a | How are notes stored? | **A: columns** on the existing `Household`, `Location` and `Cart` rows. **B: one `Note` table** | **A: columns.** B was rejected: a `Note` row can be left behind ("orphan") on every delete path of its place, and it needs a unique index per place |
| 7b | (Owner's own addition) Where in Settings are cart notes edited? | — | "cart is by vendor, so cart note could be edited in vendor settings page". The vendor's settings page lists one cart note per location |

### Review of the design (2026-12-07, after the first draft)

| # | Question (design section 15) | Owner's answer |
|---|---|---|
| 8 | Q1–Q8: panel order household → location → cart; a 📝 mark on each Shopping list cart card; the Pantry vendor view shows that vendor's cart note; delete confirms say when notes go; **Cancel** on a cart keeps the note; `list_locations` also returns the household note; rename `CartItemAdder` to `PersonRef`; a cart note may move the location in the "Last updated" sort | **All proposals accepted.** For the rename: PR #559 is merged but not deployed, and no web document or fragment names the type, so the rename goes into notes PR 1 |
| 9 | Q9: cart notes on the vendor page as a new **Cart notes** tab (proposed), or a section of the Info tab? | **The Info tab**, saved with its top-bar Save and covered by its unsaved-changes guard. This changes the proposal. The hard part: the vendor name needs `manager`, but a cart note needs location `participant`, so a household `member` who is a participant must be able to save the cart notes while the name stays read-only; a manager who is a viewer at a location sees that note read-only |
| 10 | (Owner's own addition) More kinds of note? | **Recipe notes and shelf notes**: one note per recipe and per shelf, same three columns, both modes, backups and import |
| 11 | Who writes recipe and shelf notes? | **Catalog editors only** (household `owner` or `manager`); every member reads. This differs from the household note, which every member writes. The owner chose it |
| 12 | Where do recipe and shelf notes show? | Where the person acts, in the same closed note button + dot pattern: the recipe note on Cooking (for that recipe) and on the Pantry recipe view; the shelf note on the Pantry shelf view. Edited and saved in the recipe and shelf **Info tab** (top-bar Save) |
| 13 | Recipe and shelf notes in the MCP? | **Yes**, when the MCP gets recipe and shelf tools. Checked: no tool reads recipes or shelves, and the MCP plan plans none, so it is a known gap for now (design G7, open question Q10) |

## Decisions of 2026-12-07 (round 1 and the review)

On 2026-12-08 the owner changed the concept (round 2, below). The "Status" column says
which decisions still hold. A replaced decision is kept here, so the reason for the change
stays visible.

| # | Decision (2026-12-07) | Why (then) | Status on 2026-12-08 |
|---|---|---|---|
| N1 | One note per place. Empty text = no note | Answer 1. A whiteboard, not a pile of sticky notes | **Holds** for notes. The places changed (D-N1 in the design) |
| N2 | Approach A: three columns on `Household`, `Location` and `Cart` | Answer 7a. A note lives and dies with its place | **Replaced on 2026-12-08.** Location × vendor, shelf and recipe notes have no row of their own to carry a column. Notes move to a `LocationNote` table; descriptions are a column on each row |
| N3 | Writers: participant+ for cart and location notes, member+ for the household note | Answer 2 | **Partly replaced on 2026-12-08.** Notes: participant+ still holds. The household note is gone; the household gets a description, edited by whoever may edit the household name |
| N4 | Notes in both modes | Answer 3 | **Holds**, for notes and descriptions |
| N5 | Collapsed where the person acts, AND editors in Settings (cart notes on the vendor page) | Answers 4, 5a, 5b, 7b | **Replaced on 2026-12-08.** Notes are shown and edited ONLY where the person acts. Settings shows descriptions, never notes |
| N6 | Checkout shows the cart note and "Clear the cart note", checked by default | Answer 6a | **Replaced on 2026-12-08.** Shown, but **unchecked** by default: the same note is also the Pantry vendor view's note |
| N7 | At most 1000 characters, plain text with line breaks | Answer 6b | **Holds**, for notes and descriptions |
| N8 | The MCP returns notes in the existing tools and tells the agent to follow them | The request | **Holds**, plus descriptions |
| N9 | Live updates for notes | Every shared change does this | **Holds**; the kinds are picked again |
| N10 | Server first, then web | Root `CLAUDE.md` rule | **Holds** |
| N15 | Review answers Q1–Q8 accepted | Answer 8 | **Partly replaced.** Still holds: the 📝 mark on cards, the Pantry vendor view shows the cart note (now the same note), delete confirms warn, **Cancel** keeps the note, a note does not need to move the "Last updated" sort. Gone: the household note and the panel order with it |
| N16 | Cart notes saved in the vendor Info tab | Answer 9 | **Replaced on 2026-12-08.** Notes are never edited in Settings |
| N17 | `CartItemAdder` becomes `PersonRef` in PR 1 | Answer 8 | **Holds** |
| N18 | Recipe and shelf notes, written by catalog editors, edited in the Info tabs | Answers 10 to 13 | **Replaced on 2026-12-08.** A recipe and a shelf get a DESCRIPTION (catalog editors, Settings only). Notes are location × recipe and location × shelf, written by participant+ where the person acts |

## Round 2 (2026-12-08): descriptions and notes

### The owner's words

> "for household, location and catalog, it's description rather than note, and description
> requires the same permission to view/edit like catalog name. for cart (location based),
> grouped pantry (location x shelf/vendor/recipe), flat list pantry (location), there are
> notes viewed and edited at where user act, which cannot be accessed via non-location
> based pages (e.g. household catalog settings)"

> "all notes can be edited in place by location organizer and participant, while
> descriptions can only be edited in the settings page. catalog descriptions should be
> visible in the list view, e.g. settings > shelves page"

### Questions and answers

| # | Question | Owner's answer |
|---|---|---|
| 14 | Which catalog rows get a description? | Item, vendor, recipe, shelf, and also "**Yes, tags and tag types**". Plus the household and each location |
| 15 | Do descriptions carry an author and a time? | "**No time; agent reads**": no author, no time; the MCP agent reads them |
| 16 | The cart note and the Pantry vendor view note at the same location: one note or two? | "**One shared note**". The cart note IS the location × vendor note |
| 17 | Where does the location note show? | "**All location pages**": Pantry (flat list and group views), Shopping (cart list and cart pages), Cooking, above the narrower note |
| 18 | The location × recipe note: the Pantry recipe view only, or also that recipe's card on Cooking? | "**Yes, same note**": both show the same note |
| 19 | Checkout: show the note, and is "Clear the note" checked? | "**Shown, unchecked**" |
| 20 | Q11 (📝 on group cards) | Keep the proposal: a 📝 on the shelf, vendor and recipe group cards and on cart cards when that location × group has a note |
| 21 | Q12 (in-place editing of the household and location notes in Settings) | Moot: those notes are gone |
| 22 | Q10 (`list_recipes` MCP tool) | Stays a later idea |
| 23 | Storage | The owner's earlier approach A (columns) does not fit location × entity notes. The design proposes a `LocationNote` table for notes and a column for descriptions, **for the owner to confirm** |

### Decisions of round 2

The design (`2026-12-07-notes-design.md`, now titled "descriptions and notes") holds the
full list: C1–C6 (shared), D1–D10 (descriptions), L1–L13 (notes). The new ids do not reuse
the old N-ids above. In short:

| Decision | Why |
|---|---|
| Two features in one design: **descriptions** (lasting text about a thing, Settings only) and **notes** (short messages for the people at a location, where they act only) | Answers 14 to 19 and the owner's words |
| Descriptions: same view and edit rights as the name; no author, no time; shown in Settings lists as a muted second line and on the detail page | The owner's words, answer 15 |
| `Item.note` becomes the item description, keeping its column and field name | The GraphQL field `note` is selected by deployed web bundles; keeping it needs no migration and no shim. **Replaced on 2026-12-08 (round 3, answer 25):** the item gets a real `description` field |
| Notes: location, location × vendor (= the cart note), location × shelf, location × recipe; participant+ writes; viewer reads | The owner's words, answers 16 to 18 |
| Notes in a `LocationNote` table; descriptions in columns | Answer 23 (to confirm) |
| Checkout "Clear the note" unchecked | Answer 19 |

## Round 3 (2026-12-08): review of "Design: descriptions and notes"

| # | Question (design section 15) | Owner's answer |
|---|---|---|
| 24 | Q1 storage, Q3 the 📝 button for participant+, Q4 tag descriptions, Q5 item descriptions in the Settings Items list only, Q6 no household description in local mode | **Yes** to all five, as proposed |
| 25 | (Owner's own change) The item description kept the field name `note` (D4 of round 2) | "can we align the field name of item description with other entries? to avoid confusion in the future". So `Item` gets a real `description` column, GraphQL field, input field, Dexie field and backup key, like the other seven |
| 26 | Q2: notes for "No vendor" (proposed: yes), "Unsorted" and "Not added to recipe" (proposed: none) | **Changed: "All with notes".** Each of the three gets one note per location, like any vendor, shelf or recipe |
| 27 | The other main choices | Approved as written |

### Decisions of round 3

| Decision | Why |
|---|---|
| Storage confirmed: description columns, and the `LocationNote` table for notes (approach A replaced) | Answer 24 |
| The 📝 button shows always for a participant or organizer, and for a viewer only when a note exists | Answer 24 (Q3) |
| A tag's description shows on its own page; a tag type's under its heading on Settings › Tags | Answer 24 (Q4) |
| The item description shows as a second line in the Settings Items list only | Answer 24 (Q5) |
| No household description in local mode | Answer 24 (Q6) |
| `Item.description` in three releases: release 1 adds the column with one backfill `UPDATE` from `note` and keeps `note` as a mirror (both written, `description` wins, the GraphQL `note` reads the same text); release 2 moves the web, Dexie (a new version copies and deletes `note`) and backups (import accepts both keys); release 3 drops `note` after a server log of its use has been silent for 7 days | Answer 25, made safe by the root `CLAUDE.md` rule *Changing the GraphQL schema* (deployed bundles select `Item.note`) and the *Catalog names* mirror pattern |
| Target keys `vendor:none`, `shelf:none`, `recipe:none`. The No vendor cart and the Pantry "No vendor" view share `vendor:none`. The `recipe:none` note shows on the Pantry "Not added to recipe" view only: Cooking has no matching card | Answer 26 |
| No open question is left | — |
