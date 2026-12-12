# Brainstorming: vendor notes in Settings, and descriptions in the notes panel

Date: 2026-12-12. Owner: ETBlue. Design:
[`2026-12-12-notes-descriptions-everywhere-design.md`](2026-12-12-notes-descriptions-everywhere-design.md).
Plan: [`2026-12-12-notes-descriptions-everywhere-plan.md`](2026-12-12-notes-descriptions-everywhere-plan.md).
Earlier: [`2026-12-07-brainstorming-notes.md`](2026-12-07-brainstorming-notes.md) (the notes
feature, decisions D9 and L4).

## The request

The owner asked for two things:

1. **On the household vendor Settings page** (`/settings/household/vendors/<id>`), show the
   location notes about that vendor (target `vendor:<id>`), from every location.
2. **On the location pages** (Pantry, Shopping and Cooking), show the household-level
   information of the place a notes panel is about: its **description**, and for a vendor
   also its **links**.

## Questions and answers

| # | Question | Options | Owner's answer |
|---|---|---|---|
| 1 | On the vendor page, are the notes read only, or editable? | **Read only** everywhere. **Editable** where the person may edit notes | **Editable**, where the person may edit notes (location `participant` or above). Elsewhere read only |
| 2 | Which location pages show the description and links? | Pantry only; Shopping only; **all three** | **All three pages** (Pantry, Shopping and Cooking) |
| 3 | Where on those pages? | On the page (a line under the title, or on cards); **inside the notes panel** | **Inside the notes panel** |

## What this changes

Answer 3 reverses notes design decision **D9** ("Pantry, Shopping and Cooking do not show
descriptions", 2026-12-08). Answer 1 narrows decision **L4** ("notes only where the person
acts, never on a Settings page"). Both are recorded in the new design, section 4.3, and in
a dated note at D9 in the notes design.

## Decisions made in the design (not asked)

These follow from the answers. Each is in the design's decisions table, with the rejected
options. The ones the owner may want to change are the open questions below.

| Topic | Decision | Why |
|---|---|---|
| How the vendor page reads notes | The web asks each location with the existing `locationNotes(locationId)` | No server change, one release, the same live updates. A family has few locations |
| Which locations | The ones the person has a role at (`useLocations()`) | The server refuses `locationNotes` without a role (L7) |
| A location with no note | Add a note for a participant or organizer; hidden for a viewer | A viewer cannot add one |
| Location description in the panel | Yes, on the location card | One rule: each card shows the description of its place |
| "None" groups | Nothing extra | They have no row |
| Long description | Folded at 3 lines, Show more | Keeps the note in view on a phone |
| Notes button for a viewer | Shows when a note or a description exists | Else a viewer never sees a vendor description |
| Filled icon and dot | Still mean "a note" | A description has no author or time (D8) |

## Second round: the open questions (owner answers on PR #622, 2026-12-12)

| # | Question | Recommendation | Owner's answer (2026-12-12) |
|---|---|---|---|
| Q1 | Vendor notes: a third tab **Notes**, or a section at the end of the **Info** tab? | A tab | ✅ **A tab** |
| Q2 | Should the shelf and recipe Settings pages get the same Notes tab? | Later, if asked | ✅ **Yes, in scope now** |
| Q3 | Should the location card of every panel show the location's description? | Yes | ✅ **Yes** |
| Q4 | Should a description alone make the notes button look filled? | No | ✅ **No** |

**What changed:** Q2 widens request 1. Settings › Shelves › a shelf (`shelf:<id>`) and
Settings › Recipes › a recipe (`recipe:<id>`) get the same Notes tab as the vendor page,
with the same generic component (`TargetNotesList`). Every shelf type gets it, also a
system shelf, which had only an Info tab. They go in PR A (design V9 and 5.1; plan PR A).
The other three answers keep the recommendation, so nothing else changed.
