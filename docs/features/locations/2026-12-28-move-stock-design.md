# Move stock: design

Status: **draft, waiting for the owner** (written 2026-12-28). Open questions: MQ1 to MQ7
(section 8).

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
| Role at the source | `participant` or higher (MQ1). Same as a stock edit today |
| Role at the target | `participant` or higher (MQ1) |
| Sub-locations | the role on a sub-location is the role on its top location, as everywhere |
| Across top locations | allowed, when the person has the role at both tops |
| Across households | refused. An item belongs to one household's catalog, so the target must be in the same household (`BAD_USER_INPUT`, reason `OTHER_HOUSEHOLD`) |
| Source = target | refused (`SAME_LOCATION`) |
| Local mode | no roles. Every location can be a source or a target |

### 2.2 What moves

- **Packed and unpacked amounts, each on its own** (MQ6). The dialog shows the same two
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

**When the target already holds the item with a different date** (MQ2):

| Option | Result at the target |
|---|---|
| **A. Keep the earliest (recommended)** | the earlier of the two dates. Safe: nobody eats food past its date because a newer date hid an older one. Matches the W2b "Take from" order (earliest first) |
| B. Keep the target's | the target's date. The moved stock may be older than it says |
| C. Take the moved stock's | the source's date. The target's own stock may be older than it says |
| D. Ask each time | the dialog asks A, B or C. One more choice in every move |

The same rule picks the purchase date in "days from purchase" mode: the earliest purchase
date gives the earliest expiry.

**When the target holds 0 of the item**, its old date means nothing: the moved stock's
date is used, whatever the option.

**The source keeps its own date.** The stock left behind has the same date as before.

### 2.4 Target row missing or inactive

| Case | Recommended (MQ3, MQ4) |
|---|---|
| The target has no `ItemStock` row for the item | create one: active, target 0 and refill 0 ("no target"). Do **not** copy the target from another place, as "Add to location" does: a go bag does not want the house's target |
| The target row is inactive ("Active here" off) | turn it on. Stock that is there should show there |

### 2.5 "Checked" warnings

`lastCheckedAt` (the W3 "Not checked" warning) is set at **both** places (MQ7). The person
handled the stock at both. Checkout and cooking set it the same way.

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
}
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
2. update the target row (only where `updatedAt = toBaseUpdatedAt`), or create it when
   `toBaseUpdatedAt` is null (the unique `[itemId, locationId]` key catches a race);
3. write the two logs in one `createMany`.

If step 1 or 2 matches no row, the whole move fails with `STOCK_CHANGED`. The dialog then
follows the design guide *Patterns › Editing together*, rule 3: nothing is saved, the
dialog keeps the person's amounts, shows the new amounts with "Someone changed the stock of
{item}. Check it and move again.", and the person tries again. **No "last save wins".**

**Lock order.** Stock writes take no household lock today, and a move needs none: it changes
no role. But two moves in opposite directions at the same moment (House → Car and
Car → House) could each lock one row and wait for the other. So the transaction always
writes the two rows **in order of `locationId`**, whichever is the source.

---

## 5. Web

### 5.1 Where the Move action lives (MQ5)

| Place | Phone and desktop |
|---|---|
| The Pantry quick edit dialog (`QuickUpdateDialog`) | a **Move…** button below the picked place's fields. With the W2 "Places" buttons, the source is the picked place |
| The item page, Stock tab | a **Move…** button on each location page of the pager. The source is that location |

Both open the same **Move stock** dialog. The button is hidden where the person is only a
`viewer` at the source, or when the source holds 0. Select mode gets no bulk move for now.

### 5.2 The dialog

| Field | Notes |
|---|---|
| From | the source, as its path ("House › Go bag"). Fixed |
| To | a select of every location where the person is `participant` or higher, as tree paths, without the source. Local mode: every location |
| Packed / Unpacked | steppers, as in the quick edit dialog, each capped at the source's amount. A **Move all** link fills both |
| Date line | shows the result of the date rule before the move, for example "Go bag will count from 2027-01-05, the earlier date." Hidden when the item tracks no expiry |
| Buttons | **Cancel**, **Move** |

### 5.3 Copy (name the locations, never "here")

| Key | en | tw |
|---|---|---|
| title | Move {{item}} | 移動{{item}} |
| button | Move… | 移動… |
| to | Move to | 移到 |
| all | Move all | 全部移動 |
| dateEarliest | {{location}} will count from {{date}}, the earlier date. | {{location}}會以較早的 {{date}} 起算。 |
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

## 8. Open questions for the owner

| # | Question | Options | Recommended |
|---|---|---|---|
| MQ1 | Which role is needed to move? | A. `participant` at both places. B. `organizer` at the source, `participant` at the target. C. `participant` at the source, `viewer` at the target | **A**: the same as editing stock at each place |
| MQ2 | The target already has the item with a different date. Which date wins? | A. The earliest. B. The target's. C. The moved stock's. D. Ask each time | **A**: nobody misses an old date, and it fits the W2b "Take from" order |
| MQ3 | The target has never held the item. What target and refill level does it get? | A. None (0). B. Copy them from the source. C. Ask in the dialog | **A**: a bag wants a different amount than the house |
| MQ4 | The item is turned off ("Active here" off) at the target. | A. Turn it on. B. Refuse, and ask the person to turn it on first | **A** |
| MQ5 | Where is the Move button? | A. Quick edit dialog and the item's Stock tab. B. Only the Stock tab. C. A, plus a bulk move in Select mode now | **A**, bulk move later |
| MQ6 | How does the person enter the amount? | A. Packed and unpacked fields, as in quick edit. B. One total; the app takes packed packages first | **A**: no package is opened by accident |
| MQ7 | Does a move count as "checked" for the "Not checked" warning? | A. Yes, at both places. B. No. C. Only at the target | **A**: the person handled the stock at both |
