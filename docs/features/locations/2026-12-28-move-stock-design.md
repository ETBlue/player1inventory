# Move stock: design

Status: **approved** (written 2026-12-28; the owner answered MQ1 to MQ7 on 2026-12-29,
section 8). No question is open. Brainstorming log:
[`2026-12-29-brainstorming-move-stock.md`](2026-12-29-brainstorming-move-stock.md).

Owner request (2026-12-28): move an amount of an item's stock from one location to another
in one action, between every location the person can use, and keep the dates.

Earlier work: the sub-locations design listed "Move to another location" (Q39) as out of
scope ([sub-locations design](2026-12-25-sub-locations-design.md), section 1.3). This
design takes it in.

---

## 1. Goals

Today checkout always puts new stock in the root location (sub-locations W2b, PR #749).
People then move some of it to a bag by hand. "By hand" means two unrelated edits: lower the
amount at House, raise it at Go bag. No date comes along, so:

- in expiry "date" mode, Go bag shows no date, or an old one;
- in "days from purchase" mode, Go bag has no purchase log, so it has no expiry at all.

W2b also adds a "Take from" rule for cooking: places in expiry order, earliest first. That
rule only works when every place has the right date.

### 1.1 User stories

| As a | I want | So that I can |
|---|---|---|
| location participant | to move 2 bottles of water from House to House › Go bag in one step | fill my go bag after shopping without two edits |
| location participant | the moved stock to keep its expiry date at the target | trust the date I see in the bag |
| location participant | the moved stock to count "days from purchase" from the real purchase | not get a later expiry just because I moved it |
| location participant | to move stock between top locations too (House → Car, Car → Office) | keep one record when I carry things around |
| household member | to see the move in the item's log at both places | know where the stock went and who moved it |

### 1.2 Examples

| From | To | Why |
|---|---|---|
| House | House › Go bag (Dad) | fill the bag after checkout |
| House › Go bag (Dad) | Car | carry the bag's food to the car |
| Car | Office | move snacks to work |
| House (household A) | Grandma's (household B) | **not allowed**: another household (2.1) |

---

## 2. Rules

### 2.1 Who may move, and where to

| Rule | Value |
|---|---|
| Role at the source | `participant` or higher (MQ1: A). Same as a stock edit today |
| Role at the target | `participant` or higher (MQ1: A) |
| Sub-locations | the role on a sub-location is the role on its top location, as everywhere |
| Across top locations | allowed, when the person has the role at both tops |
| Across households | refused. An item belongs to one household's catalog, so the target must be in the same household (`BAD_USER_INPUT`, reason `OTHER_HOUSEHOLD`) |
| Source = target | refused (`SAME_LOCATION`) |
| Local mode | no roles. Every location can be a source or a target |

### 2.2 What moves

- **Packed and unpacked amounts, each on its own** (MQ6: A). The dialog shows the same two
  fields as the quick edit dialog for that item: packed packages, and the unpacked amount
  in the measurement unit. An item that is not tracked in packages shows one field. A move
  never opens a package.
- **Moving more than the source has is refused** (`NOT_ENOUGH_STOCK`). The web caps each
  field at the source's amount, so this only happens in a race.
- **Moving 0 is refused** (`NOTHING_TO_MOVE`). The Move button stays off until an amount
  is set.
- **The source may reach 0.** Its row stays, with its target, refill level and "Active
  here". Nothing is deleted. Its date stays as today's writers leave it.
- **Target quantity and refill level do not move.** They say how much a place *should*
  hold, which is a choice per place (a go bag wants 2, the house wants 10). The amount on
  hand is what moves.
- **Cart lines do not move.** A cart belongs to one location.
- **Groups (`ItemGroupStock`) are not touched.** A group row holds only a target and a
  refill level. The group's amount is computed from its members' stock, so the group
  amount at both places changes by itself.

### 2.3 The dates

**Date mode.** Each `ItemStock` row has its own `dueDate`.

**Days from purchase mode.** Expiry = the last purchase date at that place + N days. The
last purchase date is the newest `InventoryLog` row at that place with `delta > 0`
(`lastPurchaseDates` on the server, `getLastPurchaseDate` in local mode). The move writes
a log at the target (3.1) that carries the source's purchase date, so the target counts
from the original purchase, not from the move.

**When the target already holds the item with a different date, the dialog asks**
(MQ2: D). Three choices, each with the date it gives:

| Choice | Result at the target |
|---|---|
| **Keep the earliest** (picked at first) | the earlier of the two dates. Nobody eats food past its date because a newer date hid an older one. It matches the W2b "Take from" order (earliest first) |
| Keep {target}'s date | the target's date. The moved stock may be older than it says |
| Use the moved stock's date | the source's date. The target's own stock may be older than it says |

- "Keep the earliest" is picked at first, because it is the safe one. The person can pick
  another.
- In "days from purchase" mode the choice picks the **purchase date**. Each choice shows
  the expiry it gives, so the person compares expiry dates, not purchase dates.
- A missing date counts as later than any date. So "Keep the earliest" keeps the one date
  there is.
- The dialog does not ask when the two dates are the same, when the item tracks no expiry,
  or when the target holds 0 (next rule).

**When the target holds 0 of the item**, its old date means nothing: the moved stock's
date is used, and the dialog does not ask.

**The source keeps its own date.** The stock left behind has the same date as before.

### 2.4 Target row missing or inactive

**The target has never held the item** (no `ItemStock` row; MQ3: C). The dialog asks for
the target quantity and the refill level at the target, in the item's target unit, as the
Stock tab does. Both start at 0 ("no target"). The app does **not** copy them from another
place, as "Add to location" does: a go bag does not want the house's target. The new row is
active.

**The item is inactive at the target** ("Active here" off; MQ4, the owner's own answer).
Inactive items can hold stock; that is not a problem. The move works either way. The dialog
says so and lets the person choose:

- a line: "{item} is not active at {location}.";
- a checkbox: **Make {item} active at {location}**. It is off at first, so the place
  keeps the person's earlier choice unless they change it;
- under it, a hint of what "not active" means (2.6).

**The source** keeps its own "Active here" value. A move from an inactive place is allowed.

### 2.5 "Checked" warnings

`lastCheckedAt` (the W3 "Not checked" warning) is set at **both** places (MQ7: A). The
person handled the stock at both. Checkout and cooking set it the same way.

### 2.6 What "inactive with stock" means in the rest of the app

Checked in the code on 2026-12-29 (`develop` `0214277ee`, and PR #749 as it is today).

| Place | An inactive row that holds stock |
|---|---|
| Pantry, own view | shown in the "N inactive items" section at the bottom, dimmed, with its amount |
| Pantry, total view (W2) | its amount counts in the line's total. Its date and its status do **not** (`worstStatus` and the due dates in `lib/treeStock.ts` skip inactive places) |
| Location warnings (the `!` mark, S2 and W3) | the row counts for nothing (`locationWarnings` in `packages/types/src/quantity.ts`). **Stock that expires raises no Expiring warning** while the row is inactive. No Low stock or Not checked warning either |
| Shopping | never a need (`shoppingNeedOf` returns null). The cart page lists it in its inactive section |
| Cooking "Take from" (W2b, #749) | a place with stock is offered whether it is active or not (`cookingPlaceChoices`) |
| Groups | the member's amount still counts in the group amount at that place |

So the hint under the checkbox says the one thing a person can miss: an inactive place
gives no expiry warning. Nothing here needs a code change for this feature.

---

## 3. Data

### 3.1 The logs

A move writes two `InventoryLog` rows, one per place, with a new log kind `move`
(`logKey: 'move'`, added to `packages/types/src/inventoryLog.ts`).

| Place | `delta` | `quantity` | `logParams` |
|---|---|---|---|
| Source | − moved amount | the source's on-hand total after the move | `{ toLocationId, toLocationName }` |
| Target | + moved amount | the target's on-hand total after the move | `{ fromLocationId, fromLocationName, purchasedAt }` |

- The names are a snapshot, like the recipe names in a cooking log: a location may be
  renamed or deleted later. The log list shows "Moved 2 to Go bag" and "Moved 2 from House".
- `purchasedAt` is the purchase date the target counts from after the move, already picked
  by the rule in 2.3. It is set only when the item uses "days from purchase" and a date is
  known.
- No new column and no migration: `logKey` and `logParams` exist today in both modes.

### 3.2 How "days from purchase" reads the carried date

One shared pure function, `purchaseDateOfLog(log)` in `packages/types`:

- a `move` row with `purchasedAt` → that date;
- a `move` row without it → no purchase date (skip the row, look at older rows);
- any other row with `delta > 0` → `occurredAt`, as today.

`lastPurchaseDates` (server) and `getLastPurchaseDate` (local) both use it, so the two
modes stay the same. The **Purchased** sort uses the same date, so moved stock sorts by its
real purchase too.

The source's `move` row has `delta < 0`, so it never counts as a purchase.

M2 must check how an older web bundle shows a log row with an unknown `logKey` (not checked for this design). The purchase date in
cloud comes from the server, so an older bundle still shows the right expiry.

**Considered and dropped:** write the target log with `occurredAt` = the old purchase date.
`lastPurchaseDates` would need no change, but the log list would show the move weeks in the
past, out of order, and its `quantity` (a running total) would no longer match the rows
around it.

### 3.3 Activity log, live updates, backups

| Topic | Rule |
|---|---|
| Activity log (`HouseholdActivity`) | **no entry.** It records role and household changes, and the removal of items from a location; no write of stock amounts (checkout, cook, quick edit) writes one. The two inventory logs are the record. No new `ActivityAction`, so no migration |
| Live updates | one `publishChange(ctx, ['STOCK', 'LOG'], [{ locationId: from }, { locationId: to }])` after the commit. No `CART`, no `CATALOG`. Add `moveStock` to `publishes` in `live-publish.guard.test.ts` |
| Backups and imports | nothing new: inventory logs are in backups already, and `logKey` and `logParams` travel as data |
| Local mode | one Dexie transaction over `itemStocks` and `inventoryLogs`, the same rules, no roles. No new Dexie version |

---

## 4. Server

One new mutation. Additive only: no field changes, no `CLIENT_API_LEVEL` bump.

```graphql
input MoveStockInput {
  itemId: ID!
  fromLocationId: ID!
  toLocationId: ID!
  packedQuantity: Float!     # >= 0
  unpackedQuantity: Float!   # >= 0, at least one of the two > 0
  fromBaseUpdatedAt: String! # the source row the dialog showed
  toBaseUpdatedAt: String    # the target row the dialog showed; null = no row then
  dateChoice: MoveDateChoice # MQ2; left out = EARLIEST. Ignored when the dialog does not ask
  newTargetQuantity: Float   # MQ3; used only when the target row is created. Default 0
  newRefillThreshold: Float  # MQ3; used only when the target row is created. Default 0
  makeActive: Boolean        # MQ4; true turns "Active here" on at the target. Default false
}
enum MoveDateChoice { EARLIEST  TARGET  MOVED }
type MoveStockResult { from: ItemStock!  to: ItemStock! }
extend type Mutation { moveStock(input: MoveStockInput!): MoveStockResult! }
```

**Checks, all before the transaction** (a refusal writes nothing):

1. input shape (`BAD_USER_INPUT` with `reason`);
2. `participant` at both places, through `authz.ts`. Add one helper there that checks
   several locations in one query (`requireLocationsRole`), if no current helper does it;
   never a new membership query in the resolver;
3. both places in one household, and the item in that household (`requireLocationItems`).

**One transaction:**

1. update the source row: amounts down, `lastCheckedAt` now, **only where**
   `updatedAt = fromBaseUpdatedAt` and the source has enough;
2. update the target row: amounts up, the date from `dateChoice`, `isActive` true when
   `makeActive`, only where `updatedAt = toBaseUpdatedAt`. Or create it when
   `toBaseUpdatedAt` is null, with `newTargetQuantity` and `newRefillThreshold` (the
   unique `[itemId, locationId]` key catches a race);
3. write the two logs in one `createMany`.

The server works out the date from `dateChoice` with the dates it reads, never with a date
the web sends. If step 1 or 2 matches no row, the whole move fails with `STOCK_CHANGED`. The dialog then
follows the design guide *Patterns › Editing together*, rule 3: nothing is saved, the
dialog keeps the person's amounts, shows the new amounts with "Someone changed the stock of
{item}. Check it and move again.", and the person tries again. **No "last save wins".**

**Lock order.** Stock writes take no household lock today, and a move needs none: it changes
no role. But two moves in opposite directions at the same moment (House → Car and
Car → House) could each lock one row and wait for the other. So the transaction always
writes the two rows **in order of `locationId`**, whichever is the source.

---

## 5. Web

### 5.1 Where the Move action lives (MQ5: A)

| Place | Phone and desktop |
|---|---|
| The Pantry quick edit dialog (`QuickUpdateDialog`) | a **Move…** button below the picked place's fields. With the W2 "Places" buttons, the source is the picked place |
| The item page, Stock tab | a **Move…** button on each location page of the pager. The source is that location |

Both open the same **Move stock** dialog. The button is hidden where the person is only a
`viewer` at the source, or when the source holds 0. Select mode gets no bulk move for now.

> **Changed 2027-01-01 (owner request):** the stock can also move INTO the picked place.
> The button now also shows where the picked place holds 0, when another place holds some.
> See section 9.

### 5.2 The dialog

| Field | Notes |
|---|---|
| From | the source, as its path ("House › Go bag"). Fixed |
| To | a select of every location where the person is `participant` or higher, as tree paths, without the source. Local mode: every location |
| Packed / Unpacked | steppers, as in the quick edit dialog, each capped at the source's amount. A **Move all** link fills both |
| Date choice | only when the target holds the item with a different date (2.3): three radio buttons, each with the date it gives, "Keep the earliest" picked at first. Otherwise one line with the date the target gets, for example "Go bag will have 2027-01-05." Hidden when the item tracks no expiry |
| Target and refill level | only when the target has never held the item (2.4): two number fields, both 0 at first |
| Active | only when the item is inactive at the target (2.4): the line, the checkbox (off at first) and the hint |
| Buttons | **Cancel**, **Move** |

### 5.3 Copy (name the locations, never "here")

| Key | en | tw |
|---|---|---|
| title | Move {{item}} | 移動{{item}} |
| button | Move… | 移動… |
| to | Move to | 移到 |
| all | Move all | 全部移動 |
| dateResult | {{location}} will have {{date}}. | {{location}}的日期會是 {{date}}。 |
| dateAsk | {{location}} already has {{item}} with another date. Which date should it keep? | {{location}}已經有{{item}}，日期不同。要用哪個日期？ |
| dateEarliest | Keep the earliest ({{date}}) | 用較早的日期（{{date}}） |
| dateTarget | Keep {{location}}'s date ({{date}}) | 用{{location}}的日期（{{date}}） |
| dateMoved | Use the moved stock's date ({{date}}) | 用移過去的日期（{{date}}） |
| newRow | {{item}} is new at {{location}}. Set its target and refill level. | {{item}}第一次放到{{location}}，請設定目標數量和補貨門檻。 |
| inactive | {{item}} is not active at {{location}}. | {{item}}在{{location}}暫時沒在用。 |
| makeActive | Make {{item}} active at {{location}} | 在{{location}}改為使用中 |
| inactiveHint | While it is not active, {{location}} shows no expiry or low stock warning for it. | 暫時沒在用時，{{location}}不會為它顯示到期或低庫存警告。 |
| changed | Someone changed the stock of {{item}}. Check it and move again. | 有人改了{{item}}的庫存，請確認後再移動一次。 |
| logOut | Moved {{amount}} to {{location}} | 移了 {{amount}} 到{{location}} |
| logIn | Moved {{amount}} from {{location}} | 從{{location}}移來 {{amount}} |

TW uses 據點 for location and 子據點 for sub-location (sub-locations N8). The design guide
gets the dialog in *Patterns › Dialog* and the log texts in *Voice & Tone*.

---

## 6. Round trips

Production has a slow link from the server to the database, so the count of SQL queries
that wait for each other matters more than the total.

| Step | Queries in a row |
|---|---|
| Roles at both places, one query (cached per request) | 1 |
| The two stock rows, the item's expiry mode, and both purchase dates: sent at the same time, outside the transaction | 1 |
| Transaction: BEGIN, source update, target update or create, `createMany` logs, COMMIT | 5 |
| **Total** | **about 7** |

Reading the purchase dates outside the transaction is safe: a checkout or a count at either
place changes that row's `updatedAt`, so the guard in step 1 or 2 refuses the move. A test
counts the queries in a row, like the one added in #748.

---

## 7. PR split and order

| PR | What | Size | Where it fits |
|---|---|---|---|
| **M1 server** | `moveStock`, `purchaseDateOfLog` in `packages/types`, `lastPurchaseDates` uses it, the `move` log kind, guard tests | ~500 | right after W2b merges. Server only, so it may run **beside BE-W** (web only; the files cannot overlap) |
| **M2 web** | the dialog, the two buttons, local mode (`moveStock` in `db/operations.ts` with the same rule), the cloud hook, log texts, en and tw, design guide | ~700 | after BE-W merges, before W3 |

New owner order: W2b → M1 (beside BE-W) → BE-W → M2 → W3 → W4 → vendor categories web →
groups web.

**Releases.** The web needs the server first: M1 goes out in one release, M2 in a later
one, after Railway shows M1 active. If M1 merges before the next release, it can join it.

---

## 8. Owner answers (2026-12-29)

| # | Question | Answer |
|---|---|---|
| MQ1 | Which role is needed to move? | **A.** `participant` at both places |
| MQ2 | The target already has the item with a different date. Which date wins? | **D.** Ask each time in the dialog (2.3). "Keep the earliest" is picked at first |
| MQ3 | The target has never held the item. What target and refill level does it get? | **C.** Ask in the dialog (2.4). Both start at 0 |
| MQ4 | The item is inactive at the target. | **The owner's own answer.** Inactive items can hold stock. The dialog says the item is inactive and lets the person choose to make it active or keep it inactive. The move works either way (2.4, 2.6) |
| MQ5 | Where is the Move button? | **A.** The quick edit dialog and the item's Stock tab. Bulk move later |
| MQ6 | How does the person enter the amount? | **A.** Packed and unpacked fields, as in quick edit |
| MQ7 | Does a move count as "checked"? | **A.** Yes, at both places |

The earlier owner rules stay: stock can move between all locations the person can use, not
only into sub-locations, and the expiry date and the purchase date go with the stock.

---

## 9. Move into the picked place (owner request 2027-01-01)

The owner asked: "in the quick edit dialog, allow user to move from as well as move to
active location". Until then the picked place was always the source.

| Part | Decision |
|---|---|
| The control | two buttons joined in one row at the top of the dialog: **Out of `{place}`** and **Into `{place}`** (TW 從`{place}`移出 / 移進`{place}`). They name the place, never "here". Always shown; a direction that is not possible is off, with a line that says why (round 2) |
| Into | **Move from**: a select of the other places that hold some of the item, where the person is `participant` or higher (local: every place), as tree paths. **To** is the picked place, fixed |
| Default | **Out of**, when it is possible, as before. Else **Into** |
| The button | shows when at least one direction is possible; hidden only when none is. Its accessible name says which: "Move {item} from / into / into or out of {place}" |
| Everything else | the same, with source and target swapped: the caps, the date choice, the new-place fields, the inactive box, the race guard (`fromBaseUpdatedAt` is the row of the real source), the roles |
| Server | no change: `moveStock` already takes any from and to |
| Where | the quick edit dialog and the item Stock tab (the dialog is shared) |

The rules people see are in the design guide, *Components › Dialog*, *The move stock dialog*.

**Owner review round 2 (2027-01-01):**

| Ask | Done |
|---|---|
| When My Home holds 0, still show the switch, with "Out of" off | both buttons always show; the one that is not possible is off (native `disabled`), with a muted line that says why, named in its `aria-describedby`. The same rule for "Into" |
| Show the location card in the select, so the name does not show twice | the "Move from" and "Move to" select fields show the picked place's card (path, amount, bar); the separate card under the select is gone |


**Owner review round 3 (2027-01-02):**

| Ask | Done |
|---|---|
| "Move from" should start on the first place with stock, not empty | "Move from" shows the first place in its list (tree order, the places that hold some) until the person picks one. It is worked out on each render (`shownOtherId`), not stored, so it also shows when the rows arrive late, and a person's pick always wins. A direction press clears the pick, so "Move from" starts on its first place again. "Move to" still starts empty |
| Center the caret in the location select | the card trigger uses `items-center`, so the caret sits in the middle of the card. `components/ui/select` does not change, so other selects look the same |

Round 1 did not preselect anything: it set the pick to `null` on open and on every direction change. So before round 3, "Move from" always opened on "Pick a location".
