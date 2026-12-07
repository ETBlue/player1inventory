# Brainstorming: notes (household, location, cart, recipe and shelf)

Date: 2026-12-07. Owner: ETBlue. Design: [`2026-12-07-notes-design.md`](2026-12-07-notes-design.md)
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

## Final decisions

The design turns these answers into decisions N1 to N18. In short:

| # | Decision | Why |
|---|---|---|
| N1 | One note per place. Empty text = no note | Answer 1. A whiteboard, not a pile of sticky notes. Simple to read on a phone |
| N2 | Three columns on `Household`, `Location` and `Cart`: the text, when it was updated, who updated it | Answer 7a. A note lives and dies with its place, so no delete path can leave one behind |
| N3 | Writers: participant+ for cart and location notes, member+ for the household note. Readers: everyone who can read the place | Answer 2. The same people who may already change that cart and stock |
| N4 | Notes in both modes: a new Dexie version, backups, and the local → cloud copy | Answer 3 |
| N5 | Collapsed where the person acts (icon + dot, open in place, close with ✕); full editors in Settings, including cart notes on the vendor's settings page | Answers 4, 5a, 5b, 7b |
| N6 | The checkout confirm shows the cart note and a "Clear the cart note" checkbox, checked by default | Answer 6a |
| N7 | At most 1000 characters, plain text with line breaks | Answer 6b |
| N8 | The MCP returns notes inside the existing tools, and tells the agent to read and follow them | The request: the agent must take the notes into account |
| N9 | A note change reaches the household's other open tabs (live updates) | Every shared change in the app does this today |
| N10 | Server first (release 1), then web (release 2) | The root `CLAUDE.md` rule: the web that calls a new mutation ships after the server that has it |
| N15 | The review answers to Q1–Q8 (answer 8) | The owner accepted the proposals |
| N16 | Cart notes in the vendor Info tab, one Save that sends the name and each changed note as separate mutations; each part keeps its own saved state | Answer 9. Separate mutations, so one stale note or one failed part does not block the rest, and each part keeps its own role check |
| N17 | `CartItemAdder` becomes `PersonRef` in notes PR 1 | Answer 8. One person type for "added by" and "updated by" |
| N18 | Recipe and shelf notes: catalog editors write, everyone reads; shown on Cooking and the Pantry recipe and shelf views; edited in the Info tabs | Answers 10 to 13 |

Main session choice, not asked: notes are **not** written to the household activity log.
The log records membership and role events, not content edits (a household rename, a stock
change and a cart change are not logged either).
