# Design: shopping MCP and "last checked" stock status

Date: 2026-12-06. Status: 🔲 Pending (design only; no code yet). Owner answers of 2026-12-06
are in (brainstorming log, questions 14 to 21; section 13 below). Branch:
`feature/mcp-shopping`, from `develop` at `0efb5090`.
Brainstorming log: [`2026-12-06-brainstorming-mcp-shopping.md`](2026-12-06-brainstorming-mcp-shopping.md).
Plan: not written yet.

Earlier work on the same problem (newest first):

- 2026-12-05 Bulk edit items — [`docs/features/items/2026-12-05-bulk-edit-items-design.md`](../../features/items/2026-12-05-bulk-edit-items-design.md).
  Select mode and `SelectModeBar`, where **Mark as checked** goes.
- 2026-11-30 Quick edit stock settings — `docs/features/pantry/2026-11-30-quick-edit-stock-settings-design.md`.
  `QuickUpdateDialog` and `useQuickUpdateSave`.
- 2026-11-25 Inventory log layout — the `stockCount` log that `upsertItemStock` writes for a
  manual save (`STOCK_COUNT_LOG_KEY`, `stockCountChange` in `packages/types/src/inventoryLog.ts`).
- 2026-11-22 Households H7b — `LocationPreference.lastVisitedAt` and `Location.dataUpdatedAt`,
  a nullable column filled from history (`20261122000000_add_location_preferences`). The
  `lastCheckedAt` backfill copies that pattern.
- 2026-11-16 Live updates — [`docs/global/permissions/2026-11-16-households-h3c-design.md`](../permissions/2026-11-16-households-h3c-design.md).

---

## 1. Goals

A household member's AI agent can read the carts and what to buy, through MCP, without
opening the app. The app records **when** each stock status was last confirmed, so the agent
(and the person) knows which numbers to trust.

| As a | I want | So that I can |
|---|---|---|
| household manager who is a location organizer (the owner's husband) | my AI agent to read the carts and the low items of a location, for one vendor | buy the right things when I pass a shop, without opening the app |
| the same person | the agent to know which stock numbers are fresh | not buy something that the app only *looks* low on because nobody updated it |
| household owner | to mark "I looked, the stock is still the same" in one step | keep the status fresh without changing any number |
| household owner or manager | to set how many days a status stays fresh | match how often my household really counts stock |
| any app user | to see on the item card when a status is old, and sort by it | find the items I should check first |
| any cloud user | to create, see and revoke my own access tokens | give an agent read access, and take it back |
| app coder (a person or an AI agent) | the MCP to reuse the GraphQL resolvers and `authz.ts` | have one copy of the role rules, not two |

## 2. What the user gets

- **Pantry:** an item card whose stock status is older than the limit shows a muted label in
  its info row, for example "🕒 Checked 3 days ago" or "🕒 Not checked yet".
- **Quick edit:** when nothing changed, the submit button says **Stock status checked**
  instead of **Update**, and pressing it records the check.
- **Select mode:** a **Mark as checked** button next to **Edit**.
- **Item › Stock tab:** a line "Last checked: 3 days ago" for the location on screen.
- **Sort menu:** a new **Last checked** sort (oldest first; never checked first).
- **Settings › Household › General:** "Stock status stays fresh for [1] days" (owner and
  manager can change it).
- **Settings:** the old 👤 "Preferences" entry splits in two. **Account** holds the account
  details, the data mode card (sign in, sign out, switch mode) and, in cloud, the access
  tokens. **Preferences** holds theme and language.
- **Cloud only, Account › Access tokens:** a compact list inside the Account panel; **New
  token** (name, expiry, household) opens a dialog; the plain token is shown once, with
  **Copy**; **Revoke** on each row. A token reads only the household it was made in.
- **Cloud only, for agents:** an MCP endpoint at `https://<server>/mcp` with four read-only
  tools: `list_locations`, `list_vendors`, `get_carts`, `get_shopping_needs` (and the vendor
  filter and grouping inside the last two).

### Before and after

#### App UI (household owner, manager, member; location participant)

| Where | Before | After (release 2 deployed) |
|---|---|---|
| Pantry › item card | expiry and relation counts only | plus "Checked 3 days ago" / "Not checked yet" when the status is stale |
| Pantry › quick edit, nothing changed | **Update** is off | **Stock status checked**, which records the check |
| Pantry › Select mode bar | Cancel, Edit | Cancel, **Mark as checked**, Edit |
| Item › Stock tab | no time | "Last checked: …" for the location on screen |
| Sort menu | Name, Stock, Last purchased, Expiring | plus **Last checked** |
| Settings › Household › General | name, export, import | plus "Stock status stays fresh for N days" |

#### App UI (any cloud user) and agents

| Where | Before | After |
|---|---|---|
| Settings › 👤 entry (desktop sidebar, mobile `/settings` accordion) | one entry, "Preferences": account card, theme, language, data mode | two entries: **Account** (account card, data mode, access tokens) and **Preferences** (theme, language) (release 2) |
| An MCP client | cannot reach the app | `/mcp` with four read-only tools (release 1; a token is needed) |

#### Server and data (developer)

| Where | Before | After |
|---|---|---|
| `ItemStock` | no check time | `lastCheckedAt`, filled from logs |
| `Household` | name only | `stockFreshDays` |
| `apps/server/src/index.ts` | `/graphql`, the webhook, E2E routes | plus `/mcp`, above `clerkMiddleware` |
| `live-publish.guard.test.ts` | — | four more `Mutation` fields to list (a cost) |

## 3. What the developer gets

- One rule for "this row was checked": `lastCheckedAt` on `ItemStock`, written by named
  writers (section 5.2). A guard test lists them.
- The MCP runs GraphQL **queries** in process against the existing schema with a normal
  `Context`. So every role check is the existing resolver's check. No second copy of
  `allCarts`, `itemStocks` or `vendors`.
- One pure rule, `shoppingNeedOf` in `@p1i/types`, used by the MCP and (later, if wanted) by
  the web.
- Cost: two new packages (`@modelcontextprotocol/server`, `@modelcontextprotocol/node`) and
  `zod` as a direct server dependency (section 9.6). One new Prisma model, one more Dexie
  version, two more `Mutation` fields in the live guard list, one new route on the server
  that is not GraphQL.

## 4. Decisions

Owner decisions are in the brainstorming log (questions 1 to 13). The decisions below turn
them into code rules. `M` = this design.

| # | Decision |
|---|---|
| M1 | **What counts as a check.** `lastCheckedAt` is set to "now" when a person or an event states the on-hand amount: a manual stock save that carries a quantity key, a bulk edit that writes amounts, a checkout, a cook, and **Mark as checked**. It is NOT set by a unit switch (the numbers are converted, not counted), by copy-on-add (the row opens at 0, nobody counted), or by a change of target, refill, due date or "Active here" alone. Section 5.2 lists every writer |
| M2 | **A manual save with the same quantity counts.** The Stock tab and quick edit always send `packedQuantity` and `unpackedQuantity` (`buildStockUpdates` in `routes/items/$id/stock.tsx`; `stockValues()` in `QuickUpdateDialog`). A save means "I looked at this number". So the rule is "a quantity key is present", not "the quantity changed". The `stockCount` log rule does not change: it still logs only a change |
| M3 | **New column, nullable.** `ItemStock.lastCheckedAt DateTime?`. Null means "never checked". No `updatedAt` reuse: `updatedAt` moves on a target or due date change too (owner answer 5 rejected it) |
| M4 | **Backfill from logs.** Cloud migration and Dexie upgrade both set `lastCheckedAt` to the newest `InventoryLog.occurredAt` of the same (item, location). Rows with no log stay null |
| M5 | **Household setting `stockFreshDays`**, integer, at least 1, default 1, at most 365. Cloud: a `Household` column. Local: `localStorage['stock-fresh-days']`, the pattern of `location-sort` (`hooks/useLocationSort.ts`, owner decision O54-B) |
| M6 | **"Stale" rule.** `isStockStale(lastCheckedAt, days, now)` is true when `lastCheckedAt` is null, or `now - lastCheckedAt > days × 24 h`. One pure function in `@p1i/types`, used by the web label and by the MCP's `fresh` (negated). The MCP's `freshWithinHours` replaces `days × 24` |
| M7 | **The MCP acts as the token's owner, in the token's household only** (owner answer 16). A token stores one `householdId`, picked at creation (default: the household the person acts in; owner answer 21). It reads every location of that household where the person holds a role; there is no location limit (owner answer 20). The `Context` it builds has that `userId` and that household pinned. The existing helpers in `apps/server/src/lib/authz.ts` still decide what it may read: a location viewer sees what a viewer sees in the app. Leaving the household stops the token |
| M8 | **The MCP is read-only by construction.** Tools run only GraphQL `query` operations through one function, `runQuery`, which refuses any other operation type. Section 10 lists the tests that prove no tool writes |
| M9 | **Tokens are for the MCP only.** `/graphql` never accepts a token. So a token cannot call `createAccessToken`, `myAccessTokens` or `revokeAccessToken`, or any mutation |
| M10 | **The default location** of a tool is the location with the caller's newest `LocationPreference.lastVisitedAt`, among the locations the TOKEN may read (its location list, and only where the person holds a role). Fallbacks in section 9.4 |
| M11 | **Shopping need rule** reuses the app's stock status: an active item whose `getStockStatus(getCurrentQuantity(row), refillThreshold)` is `error` or `warning`. "0 on hand, refill 0" is NOT a need: the refill level is not reached (owner answer 17) |
| M12 | **Server first, three releases, small PRs** (owner answer 19). Release 1: the server. Release 2: the Account/Preferences split and the token UI. Release 3: the web check flows and display. Section 11 |
| M13 | **Account and Preferences** (owner answer 14). The 👤 entry splits into two entries. Section 9.3 |

---

## 5. The stock field: `ItemStock.lastCheckedAt`

### 5.1 Schema

`apps/server/prisma/schema.prisma`, model `ItemStock`:

```prisma
  // When a person or an event last stated this row's on-hand amount: a
  // manual save with a quantity, a bulk amount write, a checkout, a cook, or
  // "Mark as checked" (design 2026-12-06 MCP shopping, M1). Null = never
  // checked. NOT set by a unit switch or by copy-on-add.
  lastCheckedAt    DateTime?
```

`packages/types/src/index.ts`, `ItemStock`: `lastCheckedAt?: Date`. Optional, like
`isActive`: an old Dexie row, a backup or a test fixture may not have it.

`StockFields` (`Omit<ItemStock, 'id' | 'itemId' | 'locationId' | 'createdAt' | 'updatedAt'>`)
would carry it too. **Trap, decided while planning:** `STOCK_FIELD_KEYS`
(`apps/web/src/lib/itemStock.ts`) lists every key of `StockFields`, and a type-level check
(`StockFieldKeysAreExhaustive`) fails `tsc` when a key is missing. So `lastCheckedAt` cannot
simply sit in `StockFields` and stay out of the list. And it must stay out of the list:
`updateItem` routes the listed keys to the stock row, and `pickStockFields` copies them in
copy-on-add (`addItemToLocation`), which would give a new row ANOTHER location's check time.
**Decision:** add `'lastCheckedAt'` to the `Omit` of `StockFields`, so `StockFields` stays
"the state a form edits". `PantryItem` gets `lastCheckedAt?: Date` as its own member
(`joinItemStock` already spreads every stock row key onto the item, so the value arrives
at run time; only the type is new).

GraphQL, `apps/server/src/schema/itemStock.graphql`, type `ItemStock`:
`lastCheckedAt: String` (ISO time, null = never).

**Trap:** `toGraphQL` in `itemStock.resolver.ts` spreads the Prisma row. A `Date` in a
`String` field is NOT an error in graphql-js 16: the String serializer calls `valueOf()`
and sends the epoch milliseconds as text. Add `lastCheckedAt: row.lastCheckedAt?.toISOString() ?? null`
next to `dueDate`, and test the exact string.

### 5.2 Every writer of `packedQuantity` / `unpackedQuantity`

Found with `grep -rn "writeStock(\|itemStock\.\(upsert\|update\|updateMany\|create\)"` in
`apps/server/src` and `grep -n "itemStocks\.\|upsertItemStock(" apps/web/src/db/operations.ts`.

**Server**

| Writer | File | Writes quantities through | Sets `lastCheckedAt`? |
|---|---|---|---|
| `upsertItemStock` (Stock tab, quick edit, create item) | `resolvers/itemStock.resolver.ts` | `writeStock` in its transaction | **Yes**, when `input.packedQuantity` or `input.unpackedQuantity` is not null (M2) |
| `bulkUpdateItems`, amount write (`writesAmounts(input.stock)`) | `resolvers/itemBulk.resolver.ts` | `tx.itemStock.updateMany({ where, data: stockData })` | **Yes**: add `lastCheckedAt: now` to `stockData` when `amountWrite` |
| `bulkUpdateItems`, no amounts (target, refill, active only) | same | same `updateMany` | No |
| `bulkUpdateItems` conversions (Consumable off) | same, through `writeStockConversions` | `writeStock` | No (a conversion) |
| `checkout` | `resolvers/cart.resolver.ts` | `writeStock(…, { packedQuantity: { increment } }, tx)` | **Yes** (owner answer 18) |
| `consumeRecipes` | `resolvers/recipe.resolver.ts` | `writeStock(…, { packedQuantity, unpackedQuantity }, tx)` | **Yes** |
| `applyUnitSwitch` | `resolvers/itemStock.resolver.ts` via `requireStockConversions` / `writeStockConversions` (`lib/stockConversions.ts`) | `writeStock` | No (a conversion) |
| `applyShelfFilterPicks` with `stockConversions` | `resolvers/shelf.resolver.ts`, same lib | `writeStock` | No (a conversion) |
| `addItemToLocation`, and copy-on-add inside `checkout` | `ensureStockAtLocation` (`lib/itemStockWrite.ts`) | `itemStock.create` with 0 and 0 | No: stays null (nobody counted). In `checkout` the `writeStock` right after it sets it |
| `markStockChecked` (new) | `resolvers/itemStock.resolver.ts` | `updateMany` of `lastCheckedAt` only | **Yes** — it is the only thing it writes |
| `bulkCreateItemStocks`, `bulkUpsertItemStocks` (import) | `resolvers/import.resolver.ts` lines ~2341 and ~2560 | `create` / `upsert` from the payload | The **payload's** value (section 5.5) |

**How to write it, without putting the rule in `writeStock`.** `writeStock` has no idea
whether its caller is a count or a conversion, and the conversion callers pass the same
`StockWrite` shape. So `StockWrite` gets one more optional key, `lastCheckedAt?: Date`, and
each "Yes" caller above passes `lastCheckedAt: now` itself. `writeStock`'s `create` branch
copies it (`lastCheckedAt: data.lastCheckedAt ?? null`), its `update` branch already spreads
`data`. Explicit, like `isActive`, because the Prisma fakes apply no column default.

A guard test, `lastCheckedWriters.guard.test.ts` (server), reads the resolver files AND
`lib/stockConversions.ts` and `lib/itemStockWrite.ts` (both call `writeStock` too), and
fails when a new `writeStock(` call appears that is in neither list ("sets the check" /
"conversion or copy-on-add"). The same idea as `live-publish.guard.test.ts`. It cannot see
whether the call really passes the key; the per-resolver tests check that.

**Web, Dexie (`apps/web/src/db/operations.ts`)**

| Writer | Calls | Sets `lastCheckedAt`? |
|---|---|---|
| `createItem` (line ~477) | `upsertItemStock` with the initial stock | **Yes**, when the stock carries a quantity key |
| `updateItem` (line ~613) | `upsertItemStock(id, locationId, stockUpdate)` | **Yes**, when `stockUpdate` has `packedQuantity` or `unpackedQuantity` (M2) |
| `bulkUpdateItemsBatch` (line ~1138) | `upsertItemStock(id, locationId, stockValues)` | **Yes**, when `writesAmounts` (the same rule as the server) |
| `applyUnitSwitchBatch` (line ~704) | `upsertItemStock(itemId, conversion.locationId, conversion.quantities)` | No |
| `checkout` (line ~1769) | `upsertItemStock(cartItem.itemId, locationId, { packedQuantity })` | **Yes** |
| `consumeRecipesBatch` (lines ~2053, ~2060) | `db.itemStocks.put` / `add` | **Yes** |
| `addItemToLocation` | `upsertItemStock` with 0 and 0 | No (stays undefined) |
| `markStockChecked` (new) | `db.itemStocks.where('[itemId+locationId]')…modify` | **Yes** |
| `importData` (`lib/importData.ts`, `deserializeItemStock`) | `bulkPut` | The file's value (section 5.5) |

Local `upsertItemStock` stays generic (it merges `fields`), so the callers pass
`lastCheckedAt: now` the same way the server callers do.

### 5.3 Cloud migration

`apps/server/prisma/migrations/2026120X000000_add_item_stock_last_checked_at/migration.sql`.
This is the "nullable column that carries real history" exception of
`apps/server/prisma/CLAUDE.md` (precedent: `Location.dataUpdatedAt`). The SQL comment says so.

```sql
-- Nullable: null means "never checked" (design 2026-12-06, M3).
-- Filled once from history: the newest inventory log of the same item at the
-- same location (M4). Without it every row would read "Not checked yet" after
-- the deploy. Rows with no log keep NULL; no guard, NULL is a valid answer.
ALTER TABLE "ItemStock" ADD COLUMN "lastCheckedAt" TIMESTAMP(3);

UPDATE "ItemStock" s
SET "lastCheckedAt" = l."newest"
FROM (
  SELECT "itemId", "locationId", MAX("occurredAt") AS "newest"
  FROM "InventoryLog"
  GROUP BY "itemId", "locationId"
) l
WHERE s."itemId" = l."itemId" AND s."locationId" = l."locationId";
```

The index `InventoryLog(itemId, locationId, occurredAt DESC)` serves the `GROUP BY`.
`verify-migration.ts`: seed, BEFORE the last deploy, one stock row with two logs (the newer
must win), one row with a log at ANOTHER location only (must stay null; this is the
location trap of the root `CLAUDE.md`), one row with no log. Read them back after.

The second column (section 7) is in the same migration or its own; the plan decides.

### 5.4 Dexie version 24

`apps/web/src/db/index.ts`. Same stores as v23 (the field is not indexed: the sort runs in
memory on the joined `PantryItem`).

```ts
db.version(24)
  .stores({ /* v23's stores, unchanged */ })
  .upgrade(async (tx) => {
    const newest = new Map<string, Date>()          // key: `${itemId}|${locationId}`
    await tx.table('inventoryLogs').each((log) => { /* keep the max occurredAt */ })
    await tx.table('itemStocks').toCollection().modify((stock) => {
      if (stock.lastCheckedAt !== undefined) return // idempotent
      const at = newest.get(`${stock.itemId}|${stock.locationId}`)
      if (at) stock.lastCheckedAt = at
    })
  })
```

- A fresh database never runs this upgrade, and needs nothing from it: it has no stock rows
  at populate time. `on('populate')` needs no change (the v22 note).
- `upgradeV24.test.ts`: the three fixtures of 5.3 (two logs, a log at another location, no
  log), plus "a row that already has a value keeps it", plus the fresh-DB shape.
- `apps/web/src/db/CLAUDE.md`: a *v24* section, and "Current version: 24".

### 5.5 Backups (export and import, both modes)

- **Export** writes `lastCheckedAt` as an ISO string. Local: `db.itemStocks.toArray()` in
  `lib/exportData.ts` already copies every field. Cloud: add the field to the `AllItemStocks`
  document (`apollo/operations/itemStocks.graphql`).
- **Import, newer backup:** `deserializeItemStock` turns the string into a `Date` (like
  `dueDate`). Cloud: `ItemStockImportInput` gets `lastCheckedAt: String` (optional).
  **Trap:** both import resolvers destructure `{ id, itemId, locationId, createdAt, updatedAt,
  dueDate, isActive, ...quantities }` and spread `quantities` into Prisma. A new input key
  that is not destructured lands in `quantities` as a string. Destructure it and convert it.
- **Import, older backup without the field:** `lib/importData.ts` fills it before writing,
  with the M4 rule, from the logs **in the same file**. It has the whole file in memory, in
  both modes, so one function (`fillLastCheckedFromLogs(stocks, logs)`) serves both. A row
  with no log in the file stays empty. The server import does not compute it: logs and
  stocks arrive in separate mutations, so the server cannot see both.

---

## 6. "Mark as checked"

### 6.1 Server mutation

`apps/server/src/schema/itemStock.graphql`:

```graphql
extend type Mutation {
  # Records "the stock status of these items at this location was checked
  # now", without changing any number (design 2026-12-06, M1). Location role
  # `participant`. Every id must be an item of the location's household.
  # An item with no stock row at the location is skipped. Returns the rows
  # it marked. 1 to 200 ids (MAX_BULK_ITEMS).
  markStockChecked(locationId: ID!, itemIds: [ID!]!): [ItemStock!]!
}
```

Resolver, in `itemStock.resolver.ts`:

1. `requireAuth(ctx)`.
2. `await requireLocationRole(ctx, locationId, 'participant')`.
3. Count check: 1 to `MAX_BULK_ITEMS` (import it from `itemBulk.resolver.ts`, or move the
   constant to a lib). Else `BAD_USER_INPUT`, `reason: BULK_LIMIT`.
4. `await requireLocationItems(ctx, locationId, itemIds)` — another household's item is
   refused before any write.
5. One `updateMany({ where: { locationId, itemId: { in: itemIds } }, data: { lastCheckedAt: now } })`,
   then one `findMany` with the same `where` for the answer.
6. After the write: `publishChange(ctx, ['STOCK'], [{ locationId }])` — only when at least
   one row was marked (a write that changes nothing publishes nothing). No `LOG`: no
   inventory log is written (a check is not a stock movement).

`live-publish.guard.test.ts`: add `markStockChecked: { kinds: ['STOCK'] }` to `publishes`,
and a `markStockChecked-live-publish.resolver.test.ts`, or a case in the existing
`itemStock` live test.

Web: `QUERIES_BY_KIND` needs no change; `STOCK` already refetches the stock queries.

### 6.2 Local twin

`markStockChecked(locationId, itemIds)` in `db/operations.ts`: one Dexie transaction, sets
`lastCheckedAt` (and `updatedAt`) on the rows that exist. Hook: `useMarkStockChecked()` in
`hooks/useItems.ts` (or its own file), dual-mode, invalidates `['items']` and `['itemStocks']`
in local mode, and refetches the stock queries in cloud mode, like `useUpdateItem`.

### 6.3 Quick edit: "Stock status checked"

`components/item/QuickUpdateDialog/QuickUpdateDialog.tsx` computes `isUntouched` (line ~620)
and today disables the submit when it is true (`disabled={isPending || isUntouched || settingsBlocked}`).

New behaviour:

| State | Button text | Pressing it |
|---|---|---|
| `isUntouched`, and the person may write here (`settingsAccess.canEditLocation`) | **Stock status checked** (`pantry.quickUpdate.checked`, TW 「庫存狀態已確認」) | `markStockChecked(item.locationId, [item.id])`, then the dialog closes like a save |
| anything changed | **Update** (unchanged) | today's save; the server sets `lastCheckedAt` by M2 |
| a location viewer | no change from today | — |

The save goes through `useQuickUpdateSave`: add `markChecked: () => Promise<void>` to its
answer, so the four pantry views (`PantryListView`, `ShelfDetailView`, `VendorDetailView`,
`RecipeDetailView`) do not each need a new hook. A failed write shows `common.saveFailed`,
as today.

### 6.4 Pantry Select mode: "Mark as checked"

`components/pantry/SelectModeBar/SelectModeBar.tsx` today has **Cancel** and **Edit**
(`onEdit`). Add `onMarkChecked` and a **Mark as checked** button (TW 「標記為已確認」) between
them, off at 0 picks, like **Edit**. The same people see it (`canEditHere`). No confirm:
the action changes no number and can be repeated. After success: a toast "{{count}} items
marked as checked." / 「已確認 {{count}} 個品項」, and Select mode ends (like a bulk save, D10
of the bulk edit design). The four views pass the picked ids and the active location.

---

## 7. Household setting: stock status stays fresh for N days

**Cloud.** `Household.stockFreshDays Int NOT NULL DEFAULT 1` — the "NOT NULL with a constant
default, one statement" case of `apps/server/prisma/CLAUDE.md`. The resolver still writes the
value itself (the fakes apply no default).

```graphql
type Household {
  # How many days a stock status stays fresh (design 2026-12-06, M5). 1 to 365.
  stockFreshDays: Int!
}
extend type Mutation {
  # Household role `manager` or higher. 1 to 365, else BAD_USER_INPUT.
  setStockFreshDays(days: Int!): Household!
}
```

`setStockFreshDays`, in `household.resolver.ts`, copies `renameHousehold`: `requireHousehold`,
then in one transaction `lockHouseholdOrForbid(tx, householdId)` and
`requireHouseholdRole(ctx, householdId, 'manager', tx)`, then the update. After the commit,
`publishHouseholdChange(ctx, ['CATALOG'], householdId)` (the web refetches `GetHousehold` on
`CATALOG`). Same value again: no write, no publish. Add it to `publishes` in the live guard.
No activity row (renaming does not write one either).

`emptyHouseholdWhere` (`lib/invite.ts`) needs no change: a column is not a model, and a
changed setting is not data a join may lose.

**Local.** `localStorage['stock-fresh-days']`, read and written by a new
`useStockFreshDays()` hook that copies `useLocationSort` (module-level listeners, the
`storage` event, `try/catch` on every read and write, the default on a blocked storage).
Cloud branch of the same hook: `GetHousehold.stockFreshDays` and `setStockFreshDays`. Not in
the backup, the same as the location sort (known gap G3).

**UI.** Settings › Household › General (`routes/settings/household/index.tsx`), a new
`StockFreshnessCard` between `HouseholdNameCard` and `ExportCard`: a number field (min 1,
max 365, step 1) with the label "Stock status stays fresh for" and the unit "days"
(TW 「庫存狀態有效天數」, unit 「天」), and a help line "Items not checked for longer show a
label in the pantry." (TW 「超過這個天數沒有確認的品項，會在庫存清單上顯示標籤。」). Saves on
blur or Enter. Read-only for a cloud `member` (`usePermissions().canEditCatalog` is the
manager-or-owner flag today; the plan checks the name). In local mode everyone can change it.

---

## 8. App display

### 8.1 Item card label

`components/item/ItemCard/ItemCard.tsx` builds the info row as a list of `{ key, node }`
entries (line ~366: expiration, tags, vendors, recipes), joined by "·". Add one entry,
`key: 'checked'`, **last** in the list:

| Condition | EN | TW |
|---|---|---|
| shown only when `mode === 'pantry'`, the row is stocked and active here, and `isStockStale(item.lastCheckedAt, days, now)` | | |
| `lastCheckedAt` set | "Checked {{count}} day ago" / "Checked {{count}} days ago" (`items.card.checkedAgo_one/_other`) | 「{{count}} 天前確認」 |
| `lastCheckedAt` null | "Not checked yet" (`items.card.notChecked`) | 「尚未確認」 |

- `count` = whole days, `Math.floor((now - lastCheckedAt) / 86_400_000)`, at least 1.
- Style: `text-xs text-foreground-muted`, like the relation counts. A `Clock` icon (lucide,
  already used in the app) with `aria-hidden`, before the text. The text carries the meaning,
  so a screen reader reads "Checked 3 days ago"; no icon-only label.
- `days` comes from `useStockFreshDays()`. The card reads it through a prop from the list
  (the four views already pass many props), so `ItemCard` stays free of data hooks and its
  stories need no provider.
- Not shown on inactive rows, in the cart, in cooking, or in Settings › Items tabs.

### 8.2 Stock tab

`routes/items/$id/stock.tsx`, for the location on screen (the pager's page): one line under
the location heading, "Last checked: 3 days ago" / 「上次確認：3 天前」, or "Last checked:
never" / 「上次確認：從未」. The full date and time in a `title` and in a visually hidden
span (`formatDate`), so the exact time is readable without hover. The line shows also when
the status is fresh ("Last checked: today" / 「上次確認：今天」).

### 8.3 Sort: "Last checked"

- `lib/sortUtils.ts`: `SortField` gets `'checked'`. The case reads `a.lastCheckedAt` from the
  joined `PantryItem` (no extra map, unlike `purchased`). Null first when ascending, last when
  descending — the same rule as `purchased`. Ties: `compareTies`, as today.
- `hooks/useSortFilter.ts`: add `'checked'` to `validFields`.
- `components/item/ItemListToolbar/ItemListToolbar.tsx`: a menu item after "Last purchased",
  label `itemListToolbar.sortLastChecked` = "Last checked" / 「上次確認」. Ascending = oldest
  first, which is the useful order, so a click on it sets `asc` like `purchased` does.
- The pipeline in `routes/CLAUDE.md` (*Item List Filter Pipeline*) does not change: the sort
  runs after the two branches.
- **Data:** the cloud pantry join must select `lastCheckedAt` in the `ItemStocks` document
  (`apollo/operations/itemStocks.graphql`). The *Verification Gate* warning applies: an
  untyped mock in a test does not fail on the new field; grep the test files.

---

## 9. Personal access tokens and the MCP endpoint (cloud only)

### 9.1 Prisma model

```prisma
// A personal access token for the MCP endpoint (design 2026-12-06). Belongs to
// ONE person and reads ONE household (owner answer 16). Only the SHA-256 of
// the token is stored.
model AccessToken {
  id          String    @id @default(cuid())
  userId      String
  // The ONE household this token reads (owner answers 16 and 21).
  householdId String
  name        String
  tokenHash   String    @unique // hex SHA-256 of the whole token
  lastFour    String            // shown in the list: "p1i_pat_…AbCd"
  createdAt   DateTime  @default(now())
  expiresAt   DateTime?         // null = never
  lastUsedAt  DateTime?
  revokedAt   DateTime?

  user      User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  household Household @relation(fields: [householdId], references: [id], onDelete: Cascade)

  @@index([userId])
  @@index([householdId])
}
```

- **Token format:** `p1i_pat_` + 32 random bytes from `crypto.randomBytes`, base64url
  (43 characters). The prefix lets a person, a log scanner or GitHub secret scanning see what
  it is.
- **Why SHA-256 and not bcrypt:** bcrypt is for low-entropy secrets such as passwords, where
  an attacker who steals the table can try guesses. A 256-bit random token cannot be
  guessed, so a fast hash is as safe. A fast, unsalted hash also gives the same value every
  time, so the server can find the row with one indexed lookup (`tokenHash @unique`). bcrypt
  would need the row id inside the token and a slow compare on every agent request. And
  `node:crypto` is built in; bcrypt is a new package.
- **`emptyHouseholdWhere`** (`lib/invite.ts`): NOT listed, on purpose, like
  `HouseholdActivity`. A token now points at a household, but it is not household data. A
  household that holds only tokens is still "empty": when its only person joins another
  household, it is deleted, and its tokens go with it (cascade). That is right, because the
  token could not read anything there any more. Write this reason next to the function.
  `householdFake` must model the new model or throw on it (root `CLAUDE.md`).
- **Leaving or being removed from the household:** the token stops working at once, because
  every call checks the membership (section 9.4). The row stays, so the person still sees it
  in the list, marked "No access to {household}" / 「已無法存取 {household}」, and can revoke
  it. Deleting the household deletes the token (cascade).
- **Deleted account (`User.deletedAt`):** the `User` row is kept, so the cascade never runs.
  So (a) token verification refuses a token whose user has `deletedAt` set, and (b) the
  Clerk webhook's `user.deleted` branch (`lib/clerkWebhook.ts`) sets `revokedAt` on that
  person's open tokens in the same transaction.
- **Expiry choices:** 30 days, 90 days, 1 year, never (owner answer 11). The server takes an
  enum, not a date, so a client cannot pick another length.

### 9.2 GraphQL (Clerk session only)

New file `apps/server/src/schema/accessToken.graphql`:

```graphql
enum AccessTokenExpiry { DAYS_30 DAYS_90 YEAR_1 NEVER }

type AccessToken {
  id: ID!
  name: String!
  lastFour: String!
  createdAt: String!
  expiresAt: String
  lastUsedAt: String
  revokedAt: String
  household: AccessTokenHousehold!
  # false when the person is no longer a member of `household`.
  hasAccess: Boolean!
}

type AccessTokenHousehold { id: ID! name: String! }

type CreatedAccessToken {
  token: AccessToken!
  # The plain token. Returned ONCE, here. Never stored, never logged.
  plainToken: String!
}

extend type Query {
  # The caller's own tokens, newest first. Revoked ones too (shown greyed).
  myAccessTokens: [AccessToken!]!
}

extend type Mutation {
  # Name: trimmed, 1 to 60 characters. At most 20 open tokens per person.
  # The token reads `householdId`, which must be a household the caller is a
  # member of (any household role), else FORBIDDEN. An unknown id gets the
  # same FORBIDDEN.
  createAccessToken(
    name: String!
    expiry: AccessTokenExpiry!
    householdId: ID!
  ): CreatedAccessToken!
  # Only the caller's own token. Another person's id and an unknown id give the
  # same FORBIDDEN. Already revoked: returns it unchanged.
  revokeAccessToken(id: ID!): AccessToken!
}
```

- `myAccessTokens` and `revokeAccessToken` call `requireAuth(ctx)` only. They need no
  household: a person with `NO_HOUSEHOLD` may still see and revoke their tokens, and the list
  shows the tokens of EVERY household the person made one in.
- `createAccessToken` calls `requireHouseholdRole(ctx, householdId, 'member')`
  (`lib/authz.ts`), which refuses a household the caller is not a member of with
  `FORBIDDEN`. It does NOT call `requireHousehold`: the household is the argument, not the
  one the person acts in, so a token for another household needs no switch. No location
  check: a token reads whatever the person's location roles allow at each call.
- **The household picker needs no new query.** `useMyHouseholds()`
  (`hooks/useMyHouseholds.ts`) already returns every household of the person
  (`myHouseholds: [HouseholdChoice!]!` with `id`, `name`, `role`, `isActive`).
  `HouseholdSwitcher` uses it today. `isActive` gives the default pick.
- **Ownership check:** `revokeAccessToken` reads the row and compares `row.userId` with
  `ctx.userId`. The root `CLAUDE.md` says "never write `row.userId === ctx.userId` as a
  check" — that rule is about household and location data, which other members may share.
  A token is never shared, so here the comparison IS the rule. Put it in one helper,
  `requireOwnAccessToken(ctx, id)` in `lib/accessTokens.ts`, with this reason in its
  comment, so a reviewer does not "fix" it into an authz helper.
- **Live updates:** the three fields change only the caller's own data. Add both mutations
  to `publishesNothing`, with the reason "a person's own tokens; no other tab shows them".
- They are on `/graphql`, which never accepts a token (M9). A test sends a valid token as
  `Authorization: Bearer` to `/graphql` and gets `UNAUTHENTICATED`.

### 9.3 Settings: split "Preferences" into Account and Preferences (owner answers 14, 15)

**Today.** One 👤 entry. Its label is `UserLabel` (the Clerk name in real cloud mode, else
`settings.user.title` = "Preferences" / 「偏好設定」). It shows `UserSettingsPanel`
(`components/settings/UserSettingsPanel/`): the account card (cloud only), `ThemeCard`,
`LanguageCard`, `DataModeCard`. Two places show it: the desktop `UserSidebar` (224 px,
`components/global/Sidebar/UserSidebar.tsx`, opened from `Sidebar.tsx` with
`userOpen` state) and the mobile `/settings` accordion (`routes/settings/index.tsx`, item
`value="user"`).

**After.** Two entries, in both places.

| Entry | Label | Holds, cloud | Holds, local |
|---|---|---|---|
| **Account** | `AccountLabel`: the Clerk name in real cloud mode; "Account" / 「帳號」 (`settings.account.title`) in E2E cloud mode, in local mode, and when the name is empty | account details card, **Access tokens** card, `DataModeCard` | `DataModeCard` only (it says "Local mode" and offers sign-in to cloud) |
| **Preferences** | "Preferences" / 「偏好設定」 (`settings.user.title`, unchanged) | `ThemeCard`, `LanguageCard` | the same |

**Where the data mode card goes: Account, in both modes.** The card is about who you are
signed in as: it holds sign-in, sign-out and the switch between local and cloud. In local
mode it is the only thing Account holds, so local mode still reaches it, and the Account
entry is where a local user goes to "get an account". Preferences stays about how the app
looks. So Account shows in local mode too; it never disappears.

**Files.**

| File | Change |
|---|---|
| `components/settings/UserSettingsPanel/` | split into `AccountPanel/` (account card, `AccessTokensCard`, `DataModeCard`) and `PreferencesPanel/` (theme, language). Both keep the `compact` prop. `UserLabel` becomes `AccountLabel` (moves to `AccountPanel`). The `useUserSource` split (no `useUser()` without a `ClerkProvider`) moves with it |
| `components/settings/AccessTokensCard/` (new) | the token list and the two dialogs below |
| `components/global/Sidebar/Sidebar.tsx` | the bottom block gets two buttons, 👤 Account and ⚙ Preferences (lucide `Settings2`, or `SlidersHorizontal`; the plan picks one not used elsewhere). State `userOpen: boolean` becomes `userView: 'account' \| 'preferences' \| null`. Any pathname change still closes it |
| `components/global/Sidebar/UserSidebar.tsx` | takes `view`; heading = `AccountLabel` or "Preferences"; renders `AccountPanel compact` or `PreferencesPanel compact` |
| `routes/settings/index.tsx` | the accordion has three items: household, `account`, `preferences`; `defaultValue={['household', 'account', 'preferences']}` (all open, as today) |
| `i18n/locales/en.json`, `tw.json` | new `settings.account.title` ("Account" / 「帳號」); new `settings.account.tokens.*` (below). `settings.user.title` stays "Preferences". The account card's keys `settings.user.account.*` move to `settings.account.details.*` |
| `components/CLAUDE.md`, `routes/settings/CLAUDE.md` | the 👤 text, the panel, the two views |
| tests and stories | `UserSettingsPanel.*` split into `AccountPanel.*` and `PreferencesPanel.*`; `UserSidebar.*`, `Sidebar.test.tsx`, `Sidebar.cloud.test.tsx`, `routes/settings/index*.test.tsx`, `index.stories.tsx` |
| E2E | `e2e/tests/a11y.spec.ts` (two places press the "Preferences" button), `e2e/tests/settings-global-pages.spec.ts`, `e2e/pages/SettingsPage.ts`: update the button names and scan both views |

**Access tokens card, inside the Account panel** (owner answer 15: no new page). It must fit
the 224 px sidebar (`compact`) and the phone accordion.

- Title "Access tokens" / 「存取權杖」. One line: "Let an AI agent read your carts and
  stock. It cannot change anything." / 「讓 AI 助理讀取購物車和庫存，但不能修改任何資料。」
  and a link "How to connect" / 「如何連線」 to the setup guide.
- **List**, one compact row per token, stacked text, no table (a table does not fit 224 px):
  - line 1: the name (bold, truncates) and a **Revoke** icon button
    (`aria-label="Revoke {name}"` / 「撤銷 {name}」);
  - line 2, muted, `text-xs`: `p1i_pat_…AbCd` · the household name (as stored, no
    `capitalize`);
  - line 3, muted: "Expires 2027-03-06" or "Never expires" · "Last used 2 days ago" or
    "Never used".
  - A revoked or expired token shows "Revoked" / "Expired" instead of line 3 and no Revoke
    button; a token with `hasAccess: false` shows "No access to {household}". At most the 5
    newest show, then "Show all ({n})".
  - Empty: "No tokens yet." / 「尚無權杖」.
- **New token** button (full width in compact) opens a dialog (dialogs are not limited by
  the sidebar width):
  - Name (required, 1 to 60).
  - Expires: select, 30 days, 90 days (default), 1 year, Never.
  - Household: a select of the person's households (`useMyHouseholds()`), default the one
    with `isActive`, names as stored. Label "Household" / 「家庭」, help line "The token
    reads every location of this household where you have a role." / 「權杖可讀取這個家庭中
    你有權限的所有地點。」 A person with one household sees the select too, with one choice,
    so the dialog always says which household the token reads. While the list loads,
    **Create** is off.
  - **Create**. A refusal shows `common.saveFailed`.
- **After Create, a second dialog** (the same dialog, next step): "Copy your token now. You
  will not see it again." / 「請立即複製權杖，之後不會再顯示。」, the token in a read-only
  `<input>` (select-all on focus), **Copy** (`lib/copyText.ts`; "Copied" in a polite live
  region), and **Done**. The token lives only in component state: the mutation uses
  `fetchPolicy: 'no-cache'`, because the Apollo cache is saved to IndexedDB
  (`Player1InventoryCloudCache`). Closing the dialog drops it.
- **Revoke** asks first (`AlertDialog`): "Revoke {name}? An agent using it stops working
  at once." Focus returns to the card heading afterwards (the button is gone).
- A household `member` can make a token: the token gives no more than the person's own
  roles.

### 9.4 The `/mcp` endpoint

**Where.** `apps/server/src/index.ts`, mounted **above** `app.use(express.json(...))` and
above `clerkMiddleware()`, next to the Clerk webhook:

```ts
app.all('/mcp', express.json({ limit: '100kb' }), mcpHandler)
```

Why above `clerkMiddleware`: Clerk reads `Authorization: Bearer …` as a session token. Our
token is not one. Above it, Clerk never sees our token (and never logs or tries it).
`webhookRouteOrder.test.ts` gets one more check: `/mcp` is registered before
`clerkMiddleware`.

**Transport.** Streamable HTTP, stateless: `createMcpHandler(factory)` from
`@modelcontextprotocol/server`, wrapped once with `toNodeHandler` from
`@modelcontextprotocol/node`, called as `node(req, res, req.body)`. The factory runs once per
HTTP request and builds a fresh `McpServer` with the four tools. Nothing is kept between
requests, so a second Railway instance needs nothing (unlike the live event bus). `GET /mcp`
(the server-to-client stream) is not needed: no tool sends notifications. `responseMode:
'json'`.

**Authentication** (`lib/mcpAuth.ts`, our own middleware, not the SDK's
`requireBearerAuth`):

1. Read `Authorization`. Missing, not `Bearer p1i_pat_…`, or wrong length: `401` with
   `WWW-Authenticate: Bearer`. No database read.
2. `sha256(token)` → `accessToken.findUnique({ where: { tokenHash }, include: { user: { select: { deletedAt: true } } } })`.
3. Refuse (`401`, the same body for every case, so a token cannot be probed) when: no row,
   `revokedAt` set, `expiresAt <= now`, `user.deletedAt` set, or the person has no
   `HouseholdMember` row for `token.householdId` any more (one read, `include`d in step 2).
4. Update `lastUsedAt` at most once per 10 minutes (compare first, like
   `VISIT_INTERVAL_MS`), so an agent's burst does not write a row per call. This is the only
   write on the MCP path and it is outside the tools.
5. Pass `{ userId, tokenId, householdId }` as `authInfo` to the handler.

Why not the SDK's `requireBearerAuth`: it answers `401` for a token whose `expiresAt` is
unset (its docs say so), and our "never" tokens have none. It is also built for OAuth (scopes,
resource metadata), which we do not use.

**From token to `Context`.** Each tool builds:

```ts
const ctx: Context = {
  userId,
  language: 'en',
  // Pins the household: `requireHousehold` reads this cache first, so it never
  // looks at `User.activeHouseholdId`. A pinned household holds for a query
  // (root CLAUDE.md, role caches), and the MCP runs only queries.
  requestCache: { householdId: Promise.resolve(token.householdId) },
}
```

- No `clientId`: the MCP never publishes, so it needs none.
- No `shownHouseholdId`: nothing to compare; the household is pinned above.
- **Why the pin is safe:** step 3 of the authentication already checked that the person is a
  member of `token.householdId`. The role helpers still check each location role on their
  own (decision H18), so a pinned household grants nothing by itself.
- **Which locations.** Each tool computes `allowed` = the locations of the token's household
  where `myRole` is not null (from the `locations` query). A `locationId` argument outside
  `allowed` gives the tool error "This token cannot read that location." The resolvers
  would refuse it too (`FORBIDDEN`); the tool checks first only to give a clearer message.
- Every tool answer names the household and the location by id and name
  (`household: { id, name }`, `location: { id, name }`), so the agent can tell the person
  exactly what it read.
- A new `requestCache` per tool call, as `createGraphQLContext` does per request.
- `ensureUserOrLog` is not called: the token check already proved the `User` row exists.

**Running the tools on the existing resolvers.** `lib/mcp/runQuery.ts`:

```ts
// Runs ONE GraphQL query document against the app's own executable schema,
// with the token owner's Context. Refuses any operation that is not a query,
// so no tool can write (design M8).
export async function runQuery<T>(ctx: Context, document: DocumentNode, variables?: Record<string, unknown>): Promise<T>
```

It uses `graphql`'s `execute` with the schema from `createExecutableSchema()`
(`schema/executableSchema.ts`, already shared by HTTP and the WebSocket). Every role check is
the resolver's own: `locations`, `vendors`, `allCarts`, `allCartItems`, `itemStocks`,
`items`, `household`. No tool reads Prisma directly. A `GraphQLError` with code `FORBIDDEN`,
`NO_HOUSEHOLD` or `BAD_USER_INPUT` becomes an MCP tool error (`isError: true`) with a short
English message; other errors become "Internal error" and are logged by code only.

**Default location (M10).** Server side, the app has no "active location": the web keeps it
in `localStorage` (`hooks/useActiveLocation.tsx`). The nearest server fact is
`LocationPreference.lastVisitedAt`, which the web writes through `markLocationVisited` each
time the active location changes (at most once a minute). So, when a tool gets no
`locationId`:

1. the location with the newest `lastVisitedAt` among the `allowed` locations (from the
   `locations` query, which already returns `lastVisitedAt` and `myRole`; a row with
   `myRole: null` is never picked);
2. else the first `allowed` location, in the order the `locations` answer gives (the
   caller's own order, decision T76). Cloud has no "default location" flag any more
   (`schema.prisma`: "No `isDefault` … since the drop_user_scope migration"), so it cannot
   be a fallback;
3. else a tool error "This token can read no location in {household}."

The answer always names the location it used (`location: { id, name }`), so the agent can
tell the person.

**CORS and Origin.** The app-wide `cors` middleware (`lib/cors.ts`) already runs before
every route: a request with no `Origin` (an agent, `curl`) passes; a browser `Origin` that
is not the app or a Pages preview is refused. That is the DNS-rebinding protection the MCP
specification asks for; nothing new is needed. `/mcp` sends no
`Access-Control-Allow-Credentials`.

**Rate limit.** In memory, one process (the same limit as `lib/liveEvents.ts`):

- per token id: 60 tool calls per minute, then `429` with `Retry-After`;
- process-wide: 30 failed authentications per minute, then `429` for all unauthenticated
  `/mcp` requests until the minute ends. It protects the database from a flood of bad
  tokens; it does not need the client IP, so no `trust proxy` change.

A small module, `lib/mcp/rateLimit.ts` (a `Map` of fixed windows). No package: the
`express-rate-limit` that the MCP SDK v1 depends on is not needed for this much.

**Logging.** One line per tool call: time, `tokenId`, `userId`, tool name, duration, result
(`ok` / error code). Never the `Authorization` header, never the token, never a tool's
answer (it holds item names). A failed auth logs only "mcp auth refused" and the reason
code. A test checks that a logged line never contains `p1i_pat_`.

### 9.5 Tools

All four are read-only. Names follow the MCP habit (snake case). Every answer is JSON text
in `content[0].text` and the same object in `structuredContent`. Names are given as both
maps (`{ en?, tw? }`), so the agent can match "Costco" or 「好市多」. Amounts are numbers
in the item's tracking unit with the unit names next to them.

**`list_locations`** — input `{}`.

```json
{
  "household": { "id": "ckh…", "name": "The Lin home" },
  "defaultLocationId": "ckl1",
  "locations": [
    { "id": "ckl1", "name": "My Home", "role": "organizer", "lastVisitedAt": "2026-12-06T08:10:00.000Z" },
    { "id": "ckl2", "name": "Office", "role": "viewer", "lastVisitedAt": null }
  ]
}
```

Source: the `locations` query (`myRole`, `lastVisitedAt`); only rows with a role
(`myRole` not null). `defaultLocationId` is the M10 answer.

**`list_vendors`** — input `{}`.

```json
{
  "household": { "id": "ckh…", "name": "The Lin home" },
  "vendors": [
    { "id": "ckv1", "names": { "en": "Costco", "tw": "好市多" } },
    { "id": "ckv2", "names": { "tw": "全聯" } }
  ]
}
```

Source: the `vendors` query (`names: [LocalizedName!]!`), turned into a map.

**`get_carts`** — input `{ locationId?: string, vendorId?: string }`.

```json
{
  "household": { "id": "ckh…", "name": "The Lin home" },
  "location": { "id": "ckl1", "name": "My Home" },
  "carts": [
    {
      "vendor": { "id": "ckv1", "names": { "en": "Costco", "tw": "好市多" } },
      "items": [
        {
          "itemId": "cki1",
          "names": { "en": "Milk", "tw": "牛奶" },
          "quantity": 2,
          "unit": { "en": "bottle", "tw": "瓶" }
        }
      ]
    },
    { "vendor": null, "items": [ … ] }
  ]
}
```

- Source: `allCarts` and `allCartItems`, filtered to the location by `parseCartId`
  (`@p1i/types`), and to the vendor when `vendorId` is given; `items` for names and units.
- Only rows that `isBeingBought` (`quantity > 0`, `@p1i/types`). A cart with no such row is
  left out.
- `quantity` is the cart amount, in packages (the `CartItem.quantity` the app shows), so
  `unit` is the package unit (`packageUnitNames`).
- `vendor: null` is the "No vendor" cart.

**`get_shopping_needs`** — input `{ locationId?: string, vendorId?: string, freshWithinHours?: number }`
(`freshWithinHours`: 1 to 8760; default `stockFreshDays × 24`).

Without `vendorId`:

```json
{
  "household": { "id": "ckh…", "name": "The Lin home" },
  "location": { "id": "ckl1", "name": "My Home" },
  "freshWithinHours": 24,
  "needs": [
    {
      "itemId": "cki1",
      "names": { "en": "Milk", "tw": "牛奶" },
      "status": "below_refill",
      "onHand": 0.5,
      "refillThreshold": 1,
      "target": 3,
      "unit": { "en": "bottle", "tw": "瓶" },
      "inCart": 2,
      "vendors": [ { "id": "ckv1", "names": { "en": "Costco", "tw": "好市多" } } ],
      "lastCheckedAt": "2026-12-06T07:00:00.000Z",
      "fresh": true
    }
  ]
}
```

With `vendorId`, the same item shape in three groups, and items sold only at other vendors
left out:

```json
{
  "household": { … }, "location": { … }, "freshWithinHours": 24,
  "vendor": { "id": "ckv1", "names": { "en": "Costco", "tw": "好市多" } },
  "inThisCart": [ … ],
  "lowSoldHereNotInCart": [ … ],
  "lowNoVendorSet": [ … ]
}
```

Rules:

- **Which items:** stocked at the location and active there (`isStockActive`, `@p1i/types`),
  and `shoppingNeedOf(row) !== null` (M11). `status` is `"below_refill"` (the app's `error`,
  shown as "empty") or `"at_refill"` (the app's `warning`, "low").
- `inThisCart` also lists a cart row whose item is NOT low (the person put it in the cart on
  purpose). Its `status` is then `"ok"`.
- `onHand` = `getCurrentQuantity` (`@p1i/types`), in the tracking unit; `unit` is the
  measurement unit names when the item tracks in measurement, else the package unit names.
- `inCart` = the cart amount for this item at this location, summed over its carts, in
  packages (0 when none). The agent's text says "in cart" and does not add it to `onHand`.
- `fresh` = `!isStockStale(lastCheckedAt, freshWithinHours / 24, now)`.
- Order: not fresh last; inside, by name in English, then id. The agent sorts as it likes.

> **Note, 2026-12-07 (after release #555, branch `feature/mcp-cart-detail`).** Two fields
> were added after an agent tested the tools. Nothing was renamed or removed.
>
> - `get_shopping_needs` lines: `carts: [{ vendor, quantity }]` says which carts hold
>   `inCart`. With `vendorId`, an item in `lowSoldHereNotInCart` could show `inCart: 1`
>   because the 1 was in ANOTHER vendor's cart, and the agent could not tell.
> - `get_carts` and `get_shopping_needs` lines: `packageSize: { amount, unit } | null`.
>
> The shapes and rules: `2026-12-07-mcp-endpoint-as-built.md`, *Added after release 2*.

> **Note, 2026-12-07, later (branch `feature/mcp-cart-added-by`).** The owner fills carts
> for another member, whose agent reads them. `get_carts` lines and `get_shopping_needs`'
> `carts` entries now say who added the row and when: `addedBy: { id, name, deleted } |
> null`, `addedAt` and `updatedAt` (ISO 8601). A null time means the row is older than the
> new `CartItem` columns (migration `20261210000000_cart_item_times`, no backfill). This
> needed a migration and three additive `CartItem` fields in GraphQL, so it ships as a
> server release. Details: the as-built doc, same section.

**The shared rule.** Today `getStockStatus`, `isEmptyStock` and `isLowStock` live in
`apps/web/src/lib/quantityUtils.ts`. The server cannot import the web. PR 1 moves
`getStockStatus` to `packages/types/src/quantity.ts` (next to `getCurrentQuantity`) and
adds `shoppingNeedOf(stock & config)`; the web file re-exports `getStockStatus` so no web
import changes. `isStockStale` goes to the same package. `packages/types` has no test
runner, so the tests of these rules live in `apps/server/src/lib/` (the precedent is
`isBeingBought.test.ts`), plus the existing web tests of `getStockStatus` in
`apps/web/src/lib/quantityUtils.test.ts`.

### 9.6 Library: the MCP SDK (the third-party library rule)

Checked on 2026-12-06 (npm registry API and the GitHub repository):

| Package | Version | License | Publisher | Needs |
|---|---|---|---|---|
| `@modelcontextprotocol/server` | 2.4.0 (2026-10-23) | Apache-2.0 | author field "Anthropic, PBC"; npm maintainers include Anthropic staff; repo `github.com/modelcontextprotocol/typescript-sdk` | `zod ^4.2.0`, `@modelcontextprotocol/core` 2.4.0; Node ≥ 20 |
| `@modelcontextprotocol/node` | 2.1.2 (2026-10-23) | Apache-2.0 | same | `hono`, `@hono/node-server`; peer `@modelcontextprotocol/server ^2.4.0` |
| `@modelcontextprotocol/sdk` (v1) | 1.32.2 (2026-10-23) | MIT | same | 17 dependencies, including `express`, `hono`, `express-rate-limit`, `jose`, `ajv` |

- The repository README recommends the v2 split packages; v1 is kept on the `v1.x` branch
  with bug and security fixes "for at least six months after the v2 release". So this design
  uses **v2**, not `@modelcontextprotocol/sdk` (the brief named v1; see *What the brief got
  wrong* in the report).
- Not needed: `@modelcontextprotocol/express`. Its `createMcpExpressApp` makes a new Express
  app with localhost Host and Origin checks; our app already has an Origin check and binds
  to all interfaces on Railway.
- `zod` becomes a direct server dependency (v4), because the tool input schemas import
  `zod/v4`. The repo already has `zod` 4.3.6 and 3.25.76 in `node_modules` as transitive
  packages; neither is a direct dependency of any workspace.
- **Why a package and not our own code:** MCP is a JSON-RPC protocol with an initialize
  handshake, protocol-version negotiation, tool listing with JSON Schema, and two HTTP
  response shapes (JSON and SSE). Writing and keeping that up to date ourselves is large and
  risky, and nothing in the repo does it.
- **Not verified:** who governs the project now. The README does not say. The brainstorming
  log's memory (moved to the Linux Foundation's Agentic AI Foundation in late 2025) is not
  confirmed by any page I read. The GitHub API reports the license as `NOASSERTION` (the
  repo holds both MIT and Apache-2.0 code); the npm `license` field is the source above.
- The PR that adds the packages names them, their versions and this section (rule 4).
- **The esbuild bundle:** the server is bundled with esbuild and checked with
  `scripts/check-start.mjs`. The new packages are ESM; PR 2 must run the root `pnpm build`
  and read the start check, because the start check has not been proved on Railway.

---

## 10. Test strategy

**Server (PR 1, PR 2), Vitest with the shared fakes** (`stockFake`, `householdFake`,
`userFake`; a new `accessTokenFake` built like `ownedRowFake`, which throws on an unknown
`where` key and returns copies).

| Test | Mutation that must turn it red |
|---|---|
| `upsertItemStock` sets `lastCheckedAt` when a quantity key is sent, also with the same value | drop the key in the resolver |
| `upsertItemStock` with only `targetQuantity` leaves `lastCheckedAt` alone (fixture: a row with an OLD `lastCheckedAt`, not null — else "left alone" and "set to null" look the same) | always pass `lastCheckedAt: now` |
| `applyUnitSwitch` leaves it alone (same old-value fixture) | pass `now` in `writeStockConversions` |
| `checkout`, `consumeRecipes`, `bulkUpdateItems` (amounts) set it; `bulkUpdateItems` (target only) does not | drop / add the key in each |
| `markStockChecked`: viewer → `FORBIDDEN`; another household's item → `FORBIDDEN` before any write; 0 or 201 ids → `BAD_USER_INPUT`; an item not stocked here is skipped; fixture with the same item stocked at ANOTHER location, which must keep its old value | remove `requireLocationRole`; drop `locationId` from the `where` |
| `markStockChecked` publishes `STOCK` once; nothing when no row matched | remove the publish / the `count > 0` check |
| `setStockFreshDays`: member → `FORBIDDEN`; 0, 366, 1.5 → `BAD_USER_INPUT`; publishes `CATALOG` | lower the role to `member` |
| `toGraphQL` sends an ISO string for `lastCheckedAt` | remove the `toISOString()` (it then sends epoch ms) |
| Import keeps the payload's `lastCheckedAt`; a payload without it gives null | spread it into `quantities` |
| Token: create returns a `p1i_pat_` token once; the row holds only the hash; revoke by another person → `FORBIDDEN`; revoked, expired and deleted-user tokens → `401` at `/mcp` | skip each check in `verifyAccessToken` |
| Token household: a person in households A and B makes a token in A, then switches the app to B (`activeHouseholdId` = B); the token still reads A only. Fixture: the same item name and a location in BOTH households, so "read A" and "read the active one" give different answers | read the household from `requireHousehold` without the pin |
| Token after leaving A → `401`; the list shows `hasAccess: false` | drop the membership check |
| `createAccessToken` for a household the caller is not a member of, or an unknown id → `FORBIDDEN`; for their OTHER household (not the active one) → works, and the row holds that `householdId` | remove `requireHouseholdRole`; use `requireHousehold` instead of the argument |
| `/graphql` with a valid token as Bearer → `UNAUTHENTICATED` | — (negative control) |
| `webhookRouteOrder.test.ts`: `/mcp` is above `clerkMiddleware` | move the line |
| **Read-only, three ways:** (1) every document in `lib/mcp/documents.ts` parses to `operation: 'query'`; (2) `runQuery` throws on a `mutation` document; (3) each tool runs against a Prisma proxy whose write methods (`create*`, `update*`, `upsert`, `delete*`, `$executeRaw*`) throw, with a user whose household is already set up (else `ensureHousehold` may write on a first sign-in) | (1) add a mutation document; (2) remove the operation check; (3) add a write to a tool |
| `get_shopping_needs`: an item low at ANOTHER location only is not listed; inactive here is not listed; vendor groups — an item sold only at another vendor is left out, a no-vendor low item is in `lowNoVendorSet`; `fresh` flips at exactly `freshWithinHours` | each rule removed in turn |
| Default location: newest `lastVisitedAt` wins; a location without a role is never picked even with a newer visit | ignore the role filter |
| Rate limit: the 61st call in a minute → `429` | raise the limit |
| Logging: a refused and an accepted call log no `p1i_pat_` | log the header |

`publishes` / `publishesNothing` in `live-publish.guard.test.ts` gain `markStockChecked`,
`setStockFreshDays`, `createAccessToken`, `revokeAccessToken`.

**Web (PR 3 to 5), Vitest + RTL + stories.** `upgradeV24.test.ts`; Dexie writers (each "Yes"
and "No" of 5.2, with the old-value fixture); `QuickUpdateDialog` button text and the
`markChecked` call; `SelectModeBar` story and test; `ItemCard` stories `StaleChecked`,
`NotChecked`, `FreshNoLabel`; `sortItems` with `checked` (null first ascending, last
descending); the Stock tab line; `StockFreshnessCard` (member read-only in cloud);
`AccountPanel` / `PreferencesPanel` (local: Account shows only the data mode card; cloud:
account card, tokens, data mode); `Sidebar` (two buttons, each opens its view); the
`/settings` accordion (three items); `AccessTokensCard` (create shows the token once and
never again after closing; revoke confirm; revoked, expired and no-access rows; compact
stories at 224 px; the household select defaults to the `isActive` household). Every new component gets a `.stories.tsx` and a smoke test.

**E2E.**

- New `e2e/tests/mcp-shopping-api.spec.ts`, **cloud list**: create a token with `makeGql`
  (`createAccessToken`), then POST `/mcp` with Playwright's `request` fixture:
  `initialize`, `tools/list` (four tools), each tool once; a viewer's token sees only their
  location; a revoked token gets `401`; the `vendorId` groups on seeded data. It runs
  against real SQL, which no unit test does (root `CLAUDE.md`, *No unit test runs the
  resolvers against real SQL*). Add it to `CLOUD_SPECS`, and to `e2e/neonSpecs.ts` if the
  owner wants Neon coverage.
- New `e2e/tests/stock-last-checked.spec.ts`, local and cloud: quick edit with no change →
  "Stock status checked" → the label goes away; Select mode → Mark as checked; the sort;
  the setting changes the label. Read the value back with `e2e/helpers/stockReadback.ts`
  (`expect.poll`).
- Touched spec files to run by path: `quick-edit-stock-settings`, `bulk-edit-items`,
  `item-stock-pager`, `item-stock-input`, `shopping`, `cooking`, `settings/…` (General page),
  `live-pantry` (the `STOCK` event of `markStockChecked`), `settings-global-pages`, and
  `a11y.spec.ts` (the Account and Preferences views, light and dark; local mode). The cloud
  Account view with tokens and the two token dialogs are scanned in a cloud spec through
  `e2e/helpers/axe.ts` and `checkDialogA11y`, since `a11y.spec.ts` does not run in cloud.

---

## 11. PR split and release order

`pnpm codegen` builds the server types from the schema AND the web documents, and fails when
a web document uses a field the schema lacks. Server PRs add fields that no web document
uses yet, which is valid. Web PRs come later and select only fields that exist. So no PR
needs a server and a web change in one commit.

**Size target** (owner answer 19): each PR under about **800 changed lines, tests,
stories and docs not counted**. If a PR grows past it while being built, split it at a task
boundary and say so in the PR.

**Why three releases.** The owner asked to move the token page into release 1. The root
`CLAUDE.md` does not allow that: when the web needs a server change first, the server is
released first and must be active on Railway before the web that calls it is released. The
token page calls `createAccessToken`, so it cannot ship in the same release as that
mutation. The nearest order is: the token UI in its own release, **right after** release 1
is live, and before the larger web work.

| Release | PR | Contents |
|---|---|---|
| 1 (server) | 1a shared rules | move `getStockStatus` to `packages/types/src/quantity.ts` (the web file re-exports it); add `isStockStale` and `shoppingNeedOf`, with unit tests. No behaviour change |
| 1 | 1b stock field | migration `lastCheckedAt` + backfill, `verify-migration.ts` checks, `StockWrite.lastCheckedAt` and every server writer of 5.2, `toGraphQL`, the import input field, `lastCheckedWriters.guard.test.ts` |
| 1 | 1c check and setting | `markStockChecked`; `Household.stockFreshDays` column (its own migration), `setStockFreshDays`, the `Household` field; live guard entries |
| 1 | 2a tokens | `AccessToken` model and migration, token GraphQL, webhook revoke, `householdFake` support, `emptyHouseholdWhere` comment |
| 1 | 2b MCP | the three packages, `/mcp` route, `lib/mcpAuth.ts`, `lib/mcp/*` (`runQuery`, the four tools, rate limit, logging), `webhookRouteOrder.test.ts` line, `mcp-shopping-api.spec.ts`, root `CLAUDE.md` section *MCP (cloud)* |
| 2 (web, as soon as release 1 is active) | 3a Account / Preferences split | section 9.3 *Files*, with no token UI yet; E2E button names |
| 2 | 3b token UI + guide | `AccessTokensCard` and its dialogs; `docs/global/mcp/YYYY-MM-DD-mcp-client-setup-guide.md` (any MCP client: the URL, the `Authorization` header, a sample prompt) |
| 3 (web) | 4a data | Dexie v24 and every local writer, export/import field and `fillLastCheckedFromLogs`, GraphQL documents select `lastCheckedAt`, the cloud and local `markStockChecked` hook |
| 3 | 4b check flows | quick edit "Stock status checked", Select mode "Mark as checked" |
| 3 | 4c display | item card label, Stock tab line, "Last checked" sort, `stock-last-checked.spec.ts` |
| 3 | 4d setting | `useStockFreshDays` (cloud + local) and `StockFreshnessCard` |

Order rules:

- Release 1 must be active on Railway before release 2 merges to `main`. Check that Railway
  started the deploy (release #403 did not).
- Releases 2 and 3 are both web only. Release 3 may be merged to `develop` while release 2
  waits, but 4a needs 1b and 4d needs 1c on the server, which release 1 already gives.
- Inside a release the PRs merge to `develop` in the order of the table: 1b needs 1a's rules
  only for the MCP (2b), so 1a and 1b may also swap.
- Between releases 1 and 3, the deployed (old) web bundle already causes `lastCheckedAt`
  writes through `upsertItemStock`, `checkout` and the rest, so the data is fresh when the
  display ships.
- Local mode gets the stock features in release 3 (Dexie v24). The Account/Preferences
  split reaches local mode in release 2.

---

## 12. Risks

| Risk | What reduces it |
|---|---|
| A token leaks (pasted in a chat, a repo, a screenshot) | Read-only tools; the `p1i_pat_` prefix for secret scanners; expiry choices; revoke; `lastUsedAt` shown so the person sees unknown use |
| A token reads more than the person meant | the token is tied to one household, picked in the dialog; the list shows it |
| A future change adds a writing tool by mistake | `runQuery` refuses non-query documents; the three read-only tests in section 10 |
| A resolver used by a tool starts writing inside a query (for example a "first sign-in" path) | the Prisma write-proxy test runs every tool |
| A new stock writer forgets `lastCheckedAt` | `lastCheckedWriters.guard.test.ts` lists every `writeStock(` caller |
| The agent reads a stale status as true | `fresh` on every item; the label in the app; the default limit 1 day |
| One Railway instance today; the rate limit is per process | written next to the live bus warning in the root `CLAUDE.md` |
| The MCP SDK v2 is young (first v2 release 2026-04-01) and changes often | pin exact versions; the cloud E2E spec runs the real protocol |

---

## 13. Open questions for the owner

Answered on 2026-12-06 (brainstorming log, questions 14 to 21): the Account / Preferences
split (14), the token UI inside the panel (15), the token tied to one household (16), no
need at "0 on hand, refill 0" (17), checkout and cooking count as a check (18), the release
order and small PRs (19), no location limit for now (20), a household picker in the dialog
(21).

No open question remains.

### Possible later work

- **A location limit on a token** (owner answer 20: "we can add location limit if it's
  necessary in the future"). Sketch: a join model `AccessTokenLocation(tokenId, locationId)`
  with cascades from both sides, plus an `allLocations Boolean` flag on `AccessToken`. Use
  the flag, not "an empty list means all": when every listed location is deleted, the list
  becomes empty and the token must read nothing, not everything. The picker would then need
  the locations of a household the person is not acting in, which no query gives today.

## 14. Known gaps

| # | Gap |
|---|---|
| G1 | Checks made before the migration are unknown: a row with no log reads "Not checked yet" even if someone looked at it yesterday |
| G2 | The MCP reads; it cannot tick items off or add to carts (owner answer 1). Later, if wanted, write tools need their own design: live publish, `x-client-id`, roles |
| G3 | Local mode's `stockFreshDays` is per device and not in the backup (same as the location sort) |
| G4 | Rate limit and the auth failure limit are per process |
| G5 | No OAuth for MCP (rejected in the brainstorming log); a client that supports only OAuth cannot connect |
| G6 | `markStockChecked` uses `updateMany`, which also moves `updatedAt`. `ensureStockAtLocation` picks its source row by `updatedAt`, so a check can change which location a copy-on-add copies its target from. Harmless (it was the most recently touched row anyway), but recorded |
| G7 | Data mode moves from "Preferences" to "Account". People used to the old place must look under Account |
| G8 | A token keeps working for its household while the person is a member, even if they lose a location ROLE there later: it then simply reads less (the role helpers decide). It does not stop |
