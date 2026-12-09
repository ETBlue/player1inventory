# Brainstorming: editing together (concurrent editing)

Date: 2026-12-09. Branch: `feature/concurrent-editing`, on `develop` at `24f853f2`.
Design: [`2026-12-09-concurrent-editing-design.md`](2026-12-09-concurrent-editing-design.md).
Plan: [`2026-12-09-concurrent-editing-plan.md`](2026-12-09-concurrent-editing-plan.md).

## The request (owner, 2026-12-09, word for word)

> "when more than 1 users edit the same data, show a hint that there's some one else
> touching the same field, and do "changed" check on save. when 1 user saves successfully,
> the saved data is shown in another user's edit UI as extra information"

And: "add to design guide and check consistency across the app".

So the request has three parts:

1. **A presence hint**: show that another person is editing the same thing.
2. **A changed check on save**: a save based on old data is refused, not written over.
3. **Their saved value as extra information**: after one person saves, the other person's
   edit page shows the saved value next to their own draft.

## Round 1: questions asked, owner answers

| # | Question | Owner answer |
|---|---|---|
| 1 | Which pages? Only names and descriptions, or every edit form? | **All edit forms**: every Settings edit page (household, location, item, vendor, recipe, shelf, tag, tag type), all their fields. Notes already have the changed check; they get the hint too |
| 2 | How exact is the hint? Per field, or per page? | **Per page or form**, for example "Ana is also editing this vendor.", shown when another person has the same edit page open. The design decides whether "open" or "open with unsaved changes" counts, and recommends one |
| 3 | Local mode too? | **Cloud only.** Local mode keeps "last save wins" |

## What the research found (before the design)

| Finding | Where | Why it matters |
|---|---|---|
| `TagType`, `Tag`, `Vendor` and `Recipe` have NO `updatedAt` column | `apps/server/prisma/schema.prisma` | a `baseUpdatedAt` check like the notes check needs a migration for four models |
| `Location.updatedAt` moves on EVERY stock, cart or log write | `publishChange` → `markDataUpdated` runs `location.updateMany({ data: { dataUpdatedAt } })`, and `updatedAt` is `@updatedAt` | a check on `Location.updatedAt` would refuse a rename every time someone ticks a cart row at that location |
| `Household.updatedAt` moves on EVERY household lock: `lockHousehold` is `household.update({ data: { updatedAt: new Date() } })` ("The cost: `Household.updatedAt` moves on every call"), used by role, member, location-delete and purge writes; also on `setStockFreshDays` and on owner changes | `lib/household.ts`, `household.resolver.ts`, `ownership.resolver.ts`, `lib/handover.ts` | false refusals of the household name card |
| `Shelf.updatedAt` moves on `reorderShelves` and `reorderShelfItems` | `shelf.resolver.ts` | false refusals of the shelf Info tab after someone drags the shelf list |
| `Item.updatedAt` moves on every item write, including a vendor or tag assignment from another page and `applyShelfFilterPicks` (it writes `consumable`) | `item.resolver.ts`, `itemBulk.resolver.ts`, `shelf.resolver.ts` | false refusals of the item Info tab |
| The four Settings Items tabs and the shelf Filters tab save at once, per press, and send a WHOLE list (`itemIds`, `items`, `vendorIds`, `tagIds`) built from the screen's copy | `routes/settings/household/*/$id/items.tsx`, `shelves/$shelfId/filters.tsx` | today two people pressing at once can silently drop each other's press (a lost update that exists now) |
| The item Stock tab sends the four quantities it loaded | `useUpdateItem` → `upsertItemStock` | today a Stock tab save can write back an old quantity over a checkout or a cook that happened while the tab was open (a lost update that exists now) |
| `useDescriptionDraft` already follows the stored text while the draft is clean, and keeps the draft while dirty; "their Save wins" is a written known gap | `apps/web/src/hooks/CLAUDE.md` | the UI half of this feature closes that gap |
| `NoteCard` (PR #570) keeps the draft on `NoteChangedError`, shows the stored note, and the next Save sends the time of the note now shown | `gh pr diff 570` | the same "refused once, then save again on purpose" rule is used here |
| The live socket has no heartbeat. A sleeping laptop leaves a half-open socket | `lib/wsServer.ts`, `apollo/client.ts` | presence needs a way to notice a dead tab |
| The activity log records no catalog edits | `recordActivity` callers | no existing record says WHO last changed a vendor |

## Decisions and why

| Id | Decision | Why |
|---|---|---|
| C1 | The changed check compares **fields**, not a row version: for each field the save sends, the stored value must still equal the value the form started from (`base`) | No migration, no list of side writers to keep in sync, no false refusals from stock, cart, sort or cook writes. A change by another person to a field this person did not send is kept, not refused |
| C2 | The check runs inside one transaction: lock the row (`SELECT … FOR UPDATE`), read, compare, write | The compare must hold until the write. A conditional `updateMany` cannot express relation fields (item tags, recipe items) or JSON that needs cleaning first |
| C3 | `base` is an OPTIONAL argument on each update mutation | The deployed web bundle sends none and keeps working (server first, root `CLAUDE.md`, *Workflow*) |
| C4 | A refusal is `BAD_USER_INPUT`, `reason: ROW_CHANGED`, `fields: [...]` (names only, no values) | Same shape as `NOTE_CHANGED`; the web refetches the values through the normal role-checked query |
| C5 | A field whose new value already equals the stored value never conflicts | Two people who made the same change are not in conflict |
| U1 | After a refusal or a live update, the draft stays, and each changed field shows the other value under it ("Ana saved: …") with **Use theirs** | The owner's "extra information" |
| U2 | The first Save that would replace someone else's value is refused once; the second Save replaces it on purpose | Same rule as notes (L9 and `NoteCard`). No extra dialog |
| U3 | Clean fields follow the stored value; dirty fields never change by themselves | The `useDescriptionDraft` rule, now for every field |
| P1 | Presence goes over the existing socket as a **subscription** whose lifetime is the presence (subscribe = here, end = gone) | Tab close and sign-out end it at once, with no extra message |
| P2 | A server ping every 30 s ends dead sockets in at most about 60 s | A sleeping laptop or a lost network must not show "Ana is editing" for hours |
| P3 | Presence is a separate in-memory registry, never a `ChangeKind` and never `publishChange` | It must not move `Location.dataUpdatedAt` and must not refetch anything |
| P4 | Recommended: the hint counts a person who has **unsaved changes**, not a person who only has the page open | Settings pages are also read pages. "Open" would show the hint every time two people look at the same vendor. See open question Q1 |
| P5 | A "saved" signal on the presence stream names the person who saved, so the field hint can say "Ana saved: …" | No new column. Falls back to "Someone saved: …" for a save made elsewhere (an import, an old bundle) |

## Rejected options

| Option | Why rejected |
|---|---|
| `baseUpdatedAt` on every model (the brief's first idea) | Four models have no `updatedAt`. On the four that have one, side writes move it (table above), so it would refuse saves for no visible reason. A new dedicated `revision` column fixes that, but then every writer of an edit-form field must bump it, which is one more list that nothing checks |
| A row-level `revision Int` column, bumped by form writers only | Same list problem, plus a migration on eight models. It also refuses when another person changed a DIFFERENT field, which the owner did not ask for |
| Per-field presence ("Ana is editing the name") | The owner chose per page. Per field also needs a message on every focus change |
| A confirm dialog before replacing their value | The notes feature does not use one; one more dialog for a rare case |
| A presence heartbeat mutation every 20 s over HTTP | More requests, and a closed tab is noticed only by a timeout. The subscription lifetime plus a socket ping is faster and cheaper |
| Author columns (`editedById`, `editedAt`) on eight models | A migration and every writer must set them. The "saved" signal (P5) gives the name for the common case. Kept as open question Q4 |

## Round 2: the owner's answers to Q1–Q12 (2026-12-09)

| # | Answer | What changed in the design |
|---|---|---|
| Q1–Q5, Q7–Q9, Q11, Q12 | as recommended | nothing |
| Q6 | **Changed.** (1) Tag › Items, Recipe › Items, Shelf › Items and Shelf › Filters get a Save in the top bar, with a draft and the unsaved-changes dialog, so the normal rules apply (changed check, "X saved: …", presence "editing"). (2) Vendor › Items: "can a tap send only the ticked item instead of the full list?" (3) The tag drag: refuse, reload, toast, as proposed | new design 5.6a and U12 (a list draft keeps added and removed ids and merges a new stored list); new design 5.3a, `setItemVendor(itemId, vendorId, assigned)`, a one-row write; U8 now covers only the tag drag; plan PR 5b (vendor tap and tag drag) and new PR 5c (list tabs with Save) |
| Q10 | later is OK, "remember to doc the todos" | the plan's *Later* section (L1–L6) and issue #575 |

### Why `setItemVendor` and not a change to `updateItem`

`updateItem(vendorIds)` today runs `itemVendor.deleteMany({ where: { itemId } })` and then
`createMany` with the list it got, so the list REPLACES every link. The smallest safe API is
a new mutation that writes one `(itemId, vendorId)` row: `createMany({ skipDuplicates: true })`
to assign, `deleteMany({ where: { itemId, vendorId } })` to remove. It needs no `base`,
because it cannot erase another person's change. It is not a breaking change: `updateItem`
stays. Rejected: `addVendorIds` / `removeVendorIds` on `UpdateItemInput` (more rules in a large
input) and `base` on the whole list (it would refuse a safe tap). The web sends the WANTED
state (`assigned`), never "toggle": a toggle undoes the other person's tap when both tap at
once.

### Why a list draft merges

With a Save, two people can each add a row to the same shelf. If the draft were a copy of
the list, the second Save would drop the first person's row, even after the alert. So the
draft keeps only what this person added and removed (as `useRelationDraft` does on the item
page), and a new stored list is merged into what the page shows.

## Round 3: the owner's answers to Q13 and Q14 (2026-12-09)

| # | Answer | What changed |
|---|---|---|
| Q13 | Vendor › Items becomes a draft with Save too, like the other four list tabs. A new design guide rule: **"A list of choices you edit (ticking items, filters) is a draft with a Save in the top bar, like a form. It never saves on each tap."** | `setItemVendor` (round 2) is **dropped**: the draft's Save sends `updateItem(vendorIds, base)` per changed item, the server refuses a stale list, and the merge rule U12 keeps the other person's vendor. No new mutation, nothing new in release R1. The old PR 5b ("vendor tap and tag drag") is gone; the tag drag moved to PR 5a; the list tabs PR is now 5b. Design 4.6 lists every place that saves on a tap today and whether it follows the rule |
| Q14 | Every place that creates an item from a search opens the SAME Add Item dialog as the other ways to create an item; no separate quick-create path. The link to the list is added to the draft and saved with the tab's Save; the dialog says "It will be added to this list when you save." | design 5.6a; plan task 5b.7. A separate branch adds the rule to the design guide and fixes today's app; PR 5b builds on it |

Why `setItemVendor` was kept in the log: a one-row write is still the smallest safe API if a
one-tap list is ever wanted again. Its rules (round 2) are: write one `(itemId, vendorId)`
row with `createMany({ skipDuplicates: true })` or `deleteMany`, send the wanted state
(`assigned`) and never "toggle", publish only when the count is above 0.

## Round 4: the owner's answers to Q15 and Q16 (2026-12-09)

| # | Answer | What changed |
|---|---|---|
| Q15 | As recommended: the Pantry search tail's Add to shelf / Apply vendor / Add to recipe stay one-press actions (an exception to the list rule), but send `base` with the list; a refusal reloads and shows the tag-drag toast | plan task 5a.12 is no longer conditional |
| Q16 | As recommended: Settings › Shelves drag-to-reorder stays an exception, no change now | plan *Later* L6, issue #575 |

## Open questions for the owner

None. Q1–Q16 are answered (design section 16).
