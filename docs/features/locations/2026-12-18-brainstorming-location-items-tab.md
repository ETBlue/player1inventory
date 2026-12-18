# Brainstorming: the location Items tab, and drafts on the Settings Items tabs

Date: 2026-12-18. Owner: ETBlue.

Design: [`2026-12-18-location-items-tab-design.md`](2026-12-18-location-items-tab-design.md).
Plan: [`2026-12-18-location-items-tab-plan.md`](2026-12-18-location-items-tab-plan.md).

## The request

> "can we allow user to add existing household items in bulk for a new location in the same
> household?"

## Questions asked and the owner's answers

| # | Question | Answer |
|---|---|---|
| 1 | Where does the person pick the items? | "how about an item list in the location settings page (as a tab), similar to what we have for vendor or tag?" |
| 2 | What does the list look like? | "plain list + the typical item list toolbar we have in other catalog settings page" |
| 3 | What state does a newly added item start in at the location? | Empty, settings kept (the recommended answer): quantity 0, the item's settings stay, nothing goes into a cart |
| 4 | Who may add items at the location? | Participant and up (the recommended answer): the same rule as "Add to {location}" today. It is a stock write, not a catalog write. Others see the ticks disabled |
| 5 | Should a tick save at once? | "do not add/remove immediately. let user tick/untick everything before clicking on the save button at the right of the top bar. follow the existing draft protection policy in design guide for the edit action in tabs. apply the draft feature (instead of sending request immediately on tick) for all tickable item list in settings. include these pages as the target of the draft protection rule in design guide" |

| 6 (Q1) | When Save unticks items, show a confirm? | Confirm every removal (the recommended answer) |
| 7 (Q2) | Who may untick a saved item? | Keep `organizer` (the recommended answer) |
| 8 (Q3) | Should Create in the search tail stock the new item at the location? | Yes, through the draft (the recommended answer) |
| 9 (Q4) | A household owner or manager with no role at the location? | No Items tab (the recommended answer) |

Answers 6–9 were given on 2026-12-18, after the design was written (PR #674). Q5 ("Select all
shown" on all five Items tabs) was not asked: it stays the default, and the owner may change it
in the W2 review.

## Decisions

| Topic | Decision | Why |
|---|---|---|
| Place | The location page gets tabs: Info (today's page) and Items (new) | Answer 1. The tag, vendor, recipe and shelf pages already have this layout |
| The list | `ItemCard` with `showStock={false}` and a checkbox; the `ItemListToolbar` of the other Items tabs; Select all shown | Answer 2 |
| A tick | A draft. Save in the top bar writes it. Leaving with a draft opens the unsaved changes dialog | Answer 5 |
| Scope of drafts | All five tickable item lists in Settings: tag, vendor, recipe (ticks and amounts), selection shelf, location | Answer 5, "all tickable item list in settings". A search found no other such list (design section 2) |
| The draft model | The one of the item page's Tags, Vendors and Recipes tabs (`useRelationDraft`) | It already handles live updates and a row created from the tab |
| The write | One mutation, one transaction per Save. Three new mutations: `setLocationItems`, `setTagItems`, `setVendorItems` | Root `CLAUDE.md`: "A write to several rows is atomic in both modes … Never a loop of mutations." The tag and vendor tabs write one item per call today |
| Added item | The copy-on-add of "Add to {location}": on-hand 0, active, the per-location target, refill point and due date copied from another location | Answer 3, and one rule for both ways of adding. Target and refill point live on `ItemStock`, per location, not on `Item` |
| Who removes | `organizer`, as "Remove from {location}" today (decided 2026-12-18, Q2) | A removal deletes other people's logs (owner decision 2026-11-11) |
| Release order | Server first, then the web | The web sends new mutations |

## Open questions

None. Q1–Q4 are decided (2026-12-18). Q5 is a default the owner may change in the W2 review.
