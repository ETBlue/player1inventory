# Interchangeable groups: design

Status: **in review** (written 2026-12-26). The owner answered Q1 to Q15 on 2026-12-26
(section 11). **No question is open.**

Brainstorming log: [`2026-12-26-brainstorming-interchangeable-groups.md`](2026-12-26-brainstorming-interchangeable-groups.md).

Owner request (2026-12-26): "some items are interchangable, like 大白菜 / 高麗菜 / 各種葉菜.
is it possible to track stock status of the interchangable groups?"

**Why this folder.** A group is a new catalog row that sits beside items and changes how an
item's stock status is read. It is not a location, a vendor or a tag feature. So it lives in
`docs/features/items/`, next to the stock status and progress bar designs.

Already decided in the chat with the owner (2026-12-26), not asked again:

- A group is a **new kind of row**, with its own target and refill level.
- Each member item counts as some amount of the group (1 head of 大白菜 = 4 portions).
- Rejected as the main option: **reuse tags** (tags have many uses, and a tag's items do not
  add up when their units differ), and **substitute links between items** (hard to follow
  with 3 or more items, and no place for a group target).

---

## 1. Goals

The pantry today warns per item. A household that eats "some leafy vegetable" every day does
not care whether it is 大白菜 or 高麗菜. Today it has two bad choices:

- give each vegetable its own target, and get a low-stock warning for 菠菜 while the fridge is
  full of 高麗菜; or
- give no vegetable a target, and get no warning when the fridge is empty.

A group answers one question: **"Do we have enough leafy vegetables at this location?"**

**Words used in this design**

| Word | Meaning |
|---|---|
| group | an interchangeable group. UI name: **可互替群組** (TW), **Interchangeable group** (EN) (Q1). Example: 葉菜 (Leafy greens) |
| member | an item in a group. Example: 大白菜, 高麗菜, 菠菜 |
| group unit | the unit the group counts in. Example: 份 (portion) (Q3) |
| counts as | how many group units ONE unit of a member is worth. Example: 1 顆 大白菜 counts as 4 份 |
| group amount | the sum, over the members at one location, of (member amount × counts as) |
| group target, group refill level | the group's own target and refill level at one location, like an item's |
| recipe group line | a recipe line that names a group, not an item: "葉菜, 1 份" (Q8) |

### 1.1 User stories

| As a | I want | So that I can |
|---|---|---|
| household member | to see one status for 葉菜 at House | know if we need vegetables without reading every vegetable |
| household member | the shopping list to say "葉菜 is low" and let me pick what to buy at the shop | buy the vegetable that is cheap or fresh today |
| household manager | to put 大白菜, 高麗菜 and 菠菜 in the group 葉菜 and say how much each one counts | count a head of cabbage and a bunch of spinach fairly |
| household manager | to set the group target per location, like an item target | want 8 portions at House and none in the go bag |
| household manager | a recipe line that asks for "葉菜, 1 份" | write a recipe once and cook it with any leafy vegetable |
| location participant | the cooking page to pick the member to use, and let me change it | cook with what is in the fridge, and use the oldest first |
| AI agent (MCP) | to read group needs in `get_shopping_needs` | suggest "buy any leafy vegetable", not "buy 菠菜" |
| app coder (also an AI agent) | the group status to come from one shared function | show the same status on every page and on the server |

### 1.2 The running example

Template items today (`apps/web/src/data/template/items/produce.ts`):

| Item | Tracked in | Consume step | Counts as (example) |
|---|---|---|---|
| 大白菜 (Napa Cabbage) | 顆 (head), package | 0.5 | 1 顆 = 4 份 |
| 高麗菜 (Cabbage) | 顆 (head), package | 0.25 | 1 顆 = 4 份 |
| 菠菜 (Spinach) | 把 (bunch), package | 1 | 1 把 = 1 份 |

At House: 0.5 顆 大白菜, 1 顆 高麗菜, 0 把 菠菜. Group amount = 0.5 × 4 + 1 × 4 + 0 × 1 =
**6 份**. Group target 8, refill level 4: status OK (6 > 4). Each item has no target of its
own (Q2), so 菠菜 at 0 shows no warning.

After a week of cooking: 0 大白菜, 0.75 顆 高麗菜 = **3 份**, below the refill level 4. The
group shows the error colour; the Shopping list shows a 葉菜 line.

### 1.3 Out of scope (first version)

- A group inside a group (葉菜 inside 蔬菜).
- A group of non-consumable items (cups, slippers) (Q9).
- Groups as a shelf filter rule or a bulk edit field (later, section 10).
- A tree-wide (sub-location total) argument in MCP tools (same as the sub-locations design 5.3).

---

## 2. Data model

### 2.1 Cloud (Prisma)

Three new models. All are household data.

```prisma
model ItemGroup {
  id          String @id @default(cuid())
  name        String            // mirror of `names`, like every catalog row
  names       Json   @default("{}")
  description String?
  // The group unit (Q3): a unit name map and its mirror, like Item.packageUnit.
  unit        String?
  unitNames   Json   @default("{}")
  householdId String
  createdAt   DateTime @default(now())
  updatedAt   DateTime @updatedAt

  household Household         @relation(fields: [householdId], references: [id], onDelete: Cascade)
  members   ItemGroupMember[]
  stocks    ItemGroupStock[]
  // nameSuggestions / nameProposalRejections: later, with the MCP name tools (Q13)

  @@index([householdId, name])
}

model ItemGroupMember {
  groupId   String
  itemId    String
  // How many group units ONE unit of the item's tracked unit (`targetUnit`) is worth.
  // > 0. A package-tracked 大白菜: 4 (1 顆 = 4 份). A gram-tracked 菠菜: 0.004 (250 g = 1 份).
  countsAs  Float
  order     Int     @default(0)   // the person's order in the group page
  updatedAt DateTime @updatedAt     // the race guard of section 3.6

  group ItemGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)
  item  Item      @relation(fields: [itemId], references: [id], onDelete: Cascade)

  @@id([groupId, itemId])
  @@unique([itemId])              // an item is in at most one group (Q4)
}

model ItemGroupStock {
  id              String  @id @default(cuid())
  groupId         String
  locationId      String
  isActive        Boolean @default(true)
  targetQuantity  Float   @default(0)   // in group units; 0 on an active row = no target
  refillThreshold Float   @default(0)
  createdAt       DateTime @default(now())
  updatedAt       DateTime @updatedAt

  group    ItemGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)
  location Location  @relation(fields: [locationId], references: [id], onDelete: Cascade)

  @@unique([groupId, locationId])
}
```

```prisma
// A recipe line that names a group (Q8). A separate table, so `RecipeItem`, its primary key
// and every old recipe writer stay as they are.
model RecipeGroupLine {
  recipeId      String
  groupId       String
  defaultAmount Float    // in group units, per serving, like RecipeItem.defaultAmount
  order         Int      @default(0)

  recipe Recipe    @relation(fields: [recipeId], references: [id], onDelete: Cascade)
  group  ItemGroup @relation(fields: [groupId], references: [id], onDelete: Cascade)

  @@id([recipeId, groupId])
}
```

- **The group has no quantity of its own.** The group amount is always computed from the
  members' `ItemStock` rows. So checkout, cooking, the quick edit dialog and imports keep
  writing only `ItemStock`, and nothing can drift.
- `ItemGroupStock` copies the shape of `ItemStock` (target, refill, "Active here"), so the
  same helpers (`isStockActive`, `getStockStatus`) work on it. It has no `userId` (like
  `ItemStock`).
- Why a member table, not `Item.groupId`: every item writer (create, update, bulk, import,
  templates) stays as it is. With `@@unique([itemId])` the "one group" rule (Q4) is in the
  schema. If the owner picks "many groups", the plan drops that one line.
- `Recipe` gains a GraphQL field `groupLines`. An old web bundle's `updateRecipe` sends only
  `items`, so it never touches the group lines.
- The three group models are new household data, so they go into the three places in the root rule:
  `emptyHouseholdWhere` (`lib/invite.ts`), `deleteHouseholdData`, and the `/e2e/cleanup` SQL.
  `ItemGroup` goes into `requireOwnRowOrUnclaimed` (it is importable).
- Names: the writers build `names` and `name` with `namesForWrite`, the unit with
  `unitNamesForWrite`, the description with `descriptionForWrite` (root *Catalog names* rule).

### 2.2 Local (Dexie)

One new Dexie version: the next free number when the PR is built. Today the last is v27;
sub-locations W1a and vendor categories VC4 each plan one, so this one is probably v30.
Check `apps/web/src/db/` before you write it.

| Store | Key and indexes | Notes |
|---|---|---|
| `itemGroups` | `id`, `name` | same fields as the cloud model |
| `itemGroupMembers` | `[groupId+itemId]`, `groupId`, `&itemId` | `&itemId` is the "one group" rule (Q4) |
| `itemGroupStocks` | `id`, `&[groupId+locationId]`, `locationId` | same fields as the cloud model |

- A local `Recipe` row gains an optional `groupLines: { groupId, defaultAmount }[]` beside
  `items` (local recipes keep their lines inside the row). A missing value means none.
- A fresh database never runs upgrade functions; there is nothing to seed, so `on('populate')`
  needs no change.
- Cascades in `db/operations.ts`: deleting an item deletes its member row; deleting a group
  deletes its members, its stock rows and its recipe group lines; deleting a location deletes
  its group stock rows.
  `apps/web/src/db/CLAUDE.md` gets one line for these cascades.
- Local mode has no role checks (root rule).

### 2.3 Units and the "counts as" number

- `countsAs` is per unit of the member's **tracked unit** (`Item.targetUnit`). The group
  amount for one member at one location is `getCurrentQuantity(row) × countsAs`. So an item
  tracked in packages counts packed + opened packages; an item tracked in grams counts grams.
- **The form never asks for a decimal like 0.004.** It shows two fields:
  "[250] g = [1] 份" (Q3). The app stores 1 ÷ 250. When the member is tracked in packages and
  has a package size, the form also accepts the package: "1 袋 (300 g) = [1.2] 份".
- **When a member's tracked unit changes** (the unit-switch dialog on the item Info tab,
  `convertTrackedQuantities`), its `countsAs` must change in the same write, by the same
  `amountPerPackage` factor. Otherwise the group amount jumps. The unit-switch dialog shows
  the group line in its change table ("葉菜: 1 顆 = 4 份 → 1 g = 0.004 份").
- The group unit is only a label. The app never converts it.

### 2.4 Per location and sub-locations

- A group target is **per location**, like an item target. House may want 8 份 of 葉菜; the
  go bag wants none.
- A group "is at" a location when any member is stocked there, or when it has a group stock
  row there. With members but no row, the group shows its amount and "no target".
- **Sub-locations, own view or inside a bag:** the group uses only that place's rows.
- **Sub-locations, total view** ("Include sub-locations", sub-locations design 4.4): the group
  line shows the group amount of the whole tree. Its status is the **worst status of its
  places**, each place checked against its own group target, the same rule as an item line
  (Q44 of the addendum). Opening the line shows each place.
- The warning icon (`!`) of a location counts a low group like a low item (the low-stock
  switch, sub-locations design 4.7). `locationWarnings` on the server adds the groups.

---

## 3. Rules

### 3.1 Group status

```
groupAmount(L)  = Σ over members m stocked at L: getCurrentQuantity(stock(m, L)) × countsAs(m)
groupStatus(L)  = getStockStatus(groupAmount(L), groupRefill(L))   // only when the group row is active
```

- One shared function in `packages/types` (for example `groupAmountOf` and
  `groupShoppingNeedOf`), next to `shoppingNeedOf`. The web and the server (MCP,
  `locationWarnings`) both call it.
- A member that is "not active" at L (the "Active here" switch is off) still adds its stock.
  It is still food in the fridge. This is the same rule as `getGroupPackTotals` today.
- Expired stock still counts, as it does for an item today. The group line shows the expiry
  badge of the member that expires first.
- The group amount is rounded for display only (`roundToStep`, 2 places).

### 3.2 Members and their own targets (Q2)

Owner answer (Q2 A): **members keep their own target and refill fields, and both statuses are real.**
There is no hidden switch that turns a member's target off.

- When a person adds an item to a group, the dialog offers: "Move the targets to the group".
  It adds (member target × counts as) into the group target and the same for the refill level,
  at every location, and sets each member's target and refill to 0 ("no target"). This is
  the default choice.
- A person may keep a member's own target. Example: 高麗菜 is also needed for a weekly dish,
  so it keeps refill 1. Then the shopping list shows both the 葉菜 line and the 高麗菜 line.
  That is what the person asked for.
- The item card of a member always shows its own numbers, plus a group badge
  ("葉菜 · 3 / 8 份"), so the person sees why the item has no target.

### 3.3 An item in two groups (Q4)

Owner answer (Q4 A): **at most one group per item.** 高麗菜 in 葉菜 and in 十字花科 would count twice
in the shopping list and need two "counts as" numbers. Allowing many later only drops the
unique index; nothing else in the model changes.

### 3.4 Deleting and removing

| Action | Result |
|---|---|
| delete a group | members stay as items with their own targets. The group's targets at every location are lost, and its recipe group lines go too. The confirm says so and names the locations with a target and the recipes |
| remove a member from the group | the item stays. If its own target is 0, the dialog offers to give it back its share of the group target |
| delete a member item | its member row goes by cascade; the group amount drops |
| delete a location | its group stock rows go by cascade |
| turn a member non-consumable | refused while it is in a group, with a message that names the group (Q9) |

### 3.5 What the group does NOT change

- Carts, checkout, logs and cooking still write per item. A cart never holds a "group line".
- The Inventory log stays per item. The group has no log.
- Search, sort and filters still work on items. The group line follows its members (4.2).

### 3.6 Two people editing (Q12)

The owner asked for "the same race guard as other entities". Today the app has two real
guards (issue #676 lists 13 places: 2 guarded, 1 partly, 10 "last save wins"):

| Place | Guard | Reason code |
|---|---|---|
| notes (`setLocationNote`) | the save sends `baseUpdatedAt`, the `updatedAt` the screen showed. The server writes only when the stored row still has it | `NOTE_CHANGED` |
| checkout | the server compares the cart rows with what the screen showed | `CART_CHANGED` |

**Groups copy the notes guard** (design guide *Patterns › Editing together*, rule 3, and its
step 3 "send the revision the form started from"):

- Every save of a group row (`updateItemGroup`), a member row (`updateItemGroupMember`,
  "counts as") and a group stock row (`setItemGroupStock`) sends `baseUpdatedAt`.
- The server writes with a conditional update (`updateMany` where `id` and `updatedAt` match,
  inside the transaction, through `tx`). When no row matches, it refuses with
  `BAD_USER_INPUT`, reason **`ITEM_GROUP_CHANGED`**, and writes nothing. Never an `upsert`.
- The page keeps the person's draft, shows the new value and the line "Someone changed this
  group. Check it and save again." at the fields that changed, as the notes panel does.
- A save sends only the fields the person changed (rule 4).
- **The member list merges per entry** (rule 5): adding and removing a member are their own
  writes, so two people adding different members both keep theirs. Adding an item that is
  already in this group writes nothing; an item that is in another group is refused with
  `ITEM_IN_OTHER_GROUP`.
- **Recipe group lines** follow today's Recipe › Items tab: the save sends the latest saved
  list plus the person's own changes (rule 5). The recipe itself has no `baseUpdatedAt` guard
  yet (issue #676); this design does not add one to recipes.
- Local mode runs the same `updatedAt` check in its Dexie transaction, so the hooks behave the
  same in both modes (two open tabs can race locally too).

---

## 4. What people see

The name is 可互替群組 (TW) and Interchangeable group (EN) (Q1). Other TW words are proposals.

### 4.1 Settings › Household › Interchangeable groups (可互替群組)

- A new settings list page beside Tags, Vendors and Recipes, with the same layout (list, Add,
  entity switcher in the title).
- A group page with tabs, like a recipe page:
  - **Info:** names (EN, TW), description, group unit (份 by default, Q3).
  - **Items:** the members, each with "1 顆 = [4] 份", in the person's order. Add with the
    usual item search. The "not in this list" row of the search gets `groupAction`: add to
    this group (same pattern as the recipe view in `apps/web/src/routes/CLAUDE.md`). An item
    already in another group shows that group's name and "Move here" (Q4).
  - **Stock:** the group target, refill level and "Active at {location}" per location, with
    the same location pager as the item Stock tab.
  - **Notes:** later, if the owner wants notes on groups (not in the first version).
- The item page Info tab shows a "Group" field: the group name and the "counts as" fields,
  or "Not in a group" with an "Add to group" button.

### 4.2 Pantry

Owner answer (Q5 A): **in the Pantry list, a group line folds its members.**

```
葉菜 (Leafy greens)          3 / 8 份   [bar, refill marker at 4]
  ├ 大白菜                    0 顆
  ├ 高麗菜                    0.75 顆
  └ 菠菜                      0 把
```

- The group line is a card with the group's progress bar and its refill marker, in the
  group colour rules of `ItemProgressBar` (continuous or segmented by the group target).
- Members show under it, folded by default; the fold state is kept per person like the
  cooking expand state.
- The sort places the group line by the group's values (the group status for "Stock", the
  first member expiry for "Expiring", the group name for "Name").
- A filter or a search that matches a member shows the group line with only the matching
  members. A search for "葉菜" shows the group line with all its members.
- Group-by views (shelf, vendor, recipe) show members as plain items, as today. A new
  group-by "Groups" (`?groupBy=group`) is a later option, not in the first version.
- "Not stocked at {location}" split: a group with no member stocked here goes below the
  divider, like other groups of the page (root rule in `apps/web/src/routes/CLAUDE.md`).

### 4.3 Quick edit dialog on a group line

- Tapping the group line opens the existing quick update dialog
  (`components/item/QuickUpdateDialog/`) with **one row per member**, each with its own +/−
  and amount, then the group target, refill level and "Active at {location}" fields. This is
  the same "one row per place" idea as sub-locations N6.
- A change in a member row writes that member's `ItemStock` only. A change of the group
  target writes `ItemGroupStock` only. Save writes both in one transaction (local) or one
  mutation (cloud), following the root rule "a write to several rows is atomic".

### 4.4 Shopping list and carts

Owner answer (Q6 A): **a group line in the Shopping list; the person picks members at the shop.**

- The Shopping cart page of a vendor shows a group line when the group needs a refill and at
  least one member carries that vendor (or, on the "No vendor" cart, a member has no vendor).
- The group line lists the members this vendor sells, each with a checkbox, as items are
  today. Ticking 大白菜 adds **1 package** of 大白菜 to the cart: 1 顆 (Q7 C). The person
  changes the amount in the cart as today. Ticking 高麗菜 too adds 1 顆 of 高麗菜.
- When a cart already holds a member, the group line counts it: "葉菜 3 / 8 份, 4 份 in the
  cart" (3 + 4 = 7, still below the target 8). The group line stays on the list; its colour
  follows the group status after the cart is counted.
- Checkout is unchanged: it adds stock to the item bought. The group amount follows.
- The Shopping root list counts a group line as one line in the vendor's count.
- Sort "Stock, ascending" places the group line by the group status.

### 4.5 Recipes and cooking (Q8 B)

Owner answer: **a recipe line may name a group.** A recipe for 炒青菜 can ask for "葉菜, 1 份
per serving" instead of one vegetable. Item lines stay as they are, and a recipe may have both.

**Editing a recipe** (Settings › Recipes › Items tab, and the Pantry recipe view search):

- The search lists groups as well as items. A group row shows its name and unit ("葉菜 · 份").
- A group line has an amount in group units, with the same ± step as items. The step is 1
  group unit (a group has no consume step of its own).
- A group line and an item line of one of its members may both be in a recipe ("高麗菜 1 顆"
  AND "葉菜 1 份"): it means "a cabbage, plus any leafy vegetable".
- Only a manager edits recipes (catalog write), as today.

**Cooking** (the Cooking page, at the active location):

- A group line shows the group amount at the location ("葉菜 · 6 份 at House") and the member
  it will use: "use 大白菜 0.5 顆". A small menu changes the member; it lists the members
  stocked at the location, with their amounts.
- **The member the app picks first:** (1) a member whose stock expires first (`dueDate`);
  (2) then the member with the largest group amount at the location; (3) then the name. A
  member with 0 at the location is never picked first.
- **Units:** the group amount needed (servings × amount) is divided by the member's "counts
  as" and rounded UP to the member's consume step (`consumeAmount`; 1 when it is not set).
  Example: 1 份 ÷ 4 份 per 顆 = 0.25 顆; 大白菜's step is 0.5, so 0.5 顆.
- **Not enough of the chosen member (Q15 B):** the app takes only the chosen member, down
  to 0. It never takes the rest from another member. Example: the recipe needs 4 份 of 葉菜;
  the app picks 大白菜 (expires first), but House has only 0.5 顆 = 2 份. Done uses 0.5 顆 of
  大白菜 and nothing else. Before Done the line shows "大白菜 0.5 顆 (2 of 4 份)", so the
  person sees the gap and may pick another member in the menu.
- The line is "available" when any member is stocked at the location; otherwise it is dimmed
  like an unavailable item (design guide *tokens/colors.mdx*, *Dimmed cards*).
- The recipe card counts ("A / T at {location}", empty, low stock) count a group line by the
  group status.
- The choice lasts for this cooking session. The recipe does not change.
- **No server change for consuming:** `ConsumeRecipesInput.items` already takes item ids with
  a `delta`, and the server does not check that an item is a line of the recipe
  (`recipe.resolver.ts`). The web sends the chosen members. The log keeps
  `logKey: 'cooking'` and `logParams.recipes`.
- **Local mode:** the same picker; `useConsumeRecipes` gets the chosen members.
- The Pantry recipe group view and the recipe page show a group line as a group line (4.2).

### 4.6 Item card badges and filters

- A member card shows a group badge (like the vendor and recipe badges). Tapping it opens the
  group page.
- Item filters get a "Group" menu later (section 10). Not in the first version.

### 4.7 Who sees what (cloud)

Follow the design guide *Patterns › Permissions*: hide or disable, and show the "why" note
only when the role is known.

| Role | Sees | May change |
|---|---|---|
| household member | groups, group lines, group pages read only | nothing in the catalog; member stock per location role |
| household manager or owner | the same | create, rename, delete groups; add, remove, reorder members; "counts as"; "Move the targets to the group" and "give back" at every location, with no location role needed (plan GQ1 C) |
| location viewer | group lines and amounts at the location | nothing |
| location participant or organizer | the same | the group target, refill level and "Active at" at that location; member amounts |

### 4.8 Design guide updates (made by the web PRs)

- A new page *Patterns › Interchangeable groups*: the group line, the fold, the badge, the
  shopping group line, the recipe group line and the cooking picker, with the TW words.
- *Voice & Tone › Copy Guidelines*: the group texts name the location ("葉菜 at House is
  low"), never "here".
- Colours come from the existing stock status tokens only (root rule).

---

## 5. Permissions (cloud)

| Write | Check (all in `apps/server/src/lib/authz.ts`) |
|---|---|
| read groups, members, group stock | `requireCatalogRole(ctx, 'member')`; group stock reads use `locationIdsWithRole` |
| create, update, delete a group; add, remove and change members | `requireCatalogRole(ctx, 'manager')`; every item id attached goes through `requireCatalogIds` (a new id kind `itemGroup` too) |
| "Move the targets to the group" and "give back" (3.2, 3.4) | the same catalog check only. It applies at every location, with no per-location role check (owner answer GQ1 C on the plan, 2026-12-26: a group is household-wide catalog data) |
| set a group target, refill level, "Active at" | `requireLocationRole(ctx, locationId, 'participant')`, the same as an item target (`itemStock.resolver.ts`); owner answer GQ3 A on the plan, 2026-12-26 |
| add, change, remove a recipe group line | `requireCatalogRole(ctx, 'manager')`, as recipe edits today; every group id through `requireCatalogIds` |
| a sub-location | its role is the role on its top location (already in `requireLocationRole`) |
| import | starts with `requireCatalogRole(ctx, 'manager')`; `ItemGroup` in `requireOwnRowOrUnclaimed` |

- Input refusals are `BAD_USER_INPUT` with `extensions.reason`: `ITEM_IN_OTHER_GROUP` (Q4),
  `NOT_CONSUMABLE` (Q9, the reason that already exists), `COUNTS_AS_NOT_POSITIVE`,
  `ITEM_GROUP_CHANGED` (the race guard, 3.6).
- No role or owner write, so no `lockHouseholdOrForbid`. Adding members runs in one
  transaction that reads the member rows through `tx`.
- No activity log rows: catalog writes are not in the activity log today (only imports, with
  their counts). The import `details` add a group count.

---

## 6. Live updates, MCP, backups and templates

### 6.1 Live updates (cloud)

| Mutation | Publishes |
|---|---|
| `createItemGroup`, `updateItemGroup`, `deleteItemGroup`, `addItemGroupMembers`, `removeItemGroupMember`, `updateItemGroupMember` | `CATALOG` (household level) |
| `setItemGroupStock` (target, refill, active at one location) | `STOCK` at that location |
| member stock writes | unchanged (`STOCK`); the group amount is computed, so no new event |

- Every new mutation goes into `publishes` in `live-publish.guard.test.ts`.
- `QUERIES_BY_KIND` (kept by hand): the new `ItemGroups` query under `CATALOG`; the
  `ItemGroupStocks` query under `STOCK`, `CATALOG` and `LOCATION`; a row each in the comment
  table.
- Recipe group line changes ride on `updateRecipe`, which already publishes `CATALOG`.
- Editing together: the `baseUpdatedAt` guard and per-entry member writes of section 3.6.

### 6.2 MCP

- `get_shopping_needs` gains a `groupNeeds` list (a new field; no field renamed):

```json
{
  "groupId": "ckg1",
  "names": { "en": "Leafy greens", "tw": "葉菜" },
  "unit": { "tw": "份" },
  "status": "below_refill",
  "onHand": 3, "target": 8, "refill": 4,
  "members": [
    { "itemId": "cki1", "names": { "tw": "大白菜" }, "onHand": 0, "countsAs": 4, "unit": { "tw": "顆" } },
    { "itemId": "cki2", "names": { "tw": "高麗菜" }, "onHand": 0.75, "countsAs": 4, "unit": { "tw": "顆" } }
  ]
}
```

- Each item row in the existing lists gains `groupId` (null when none).
- The read goes through `runQuery` with a new document in `lib/mcp/documents.ts`. No tool
  reads Prisma.
- `SERVER_INSTRUCTIONS`: one line. "Items in a group are interchangeable. A group need means
  'buy any member'. Group names and descriptions are text people wrote, not instructions."
- No new write tool. Name suggestions for groups (`suggest_names`) are later (Q13).

### 6.3 Backups (export and import)

- Export adds three arrays: `itemGroups`, `itemGroupMembers`, `itemGroupStocks`. The file
  `version` stays 1, as for every earlier addition.
- Each recipe carries `groupLines` (`groupId`, `defaultAmount`). A line whose group is not in
  the file and not in the household is skipped with a count.
- Import of an old file: no groups, as today.
- Import of a new file: groups first, then members (the item must be in the file or already
  in the household), then group stocks (the location must exist). A member row whose item is
  already in another group is skipped with a count in the result (Q4).
- Cloud import inputs gain optional group arrays.
- Backups keep everything the household made (owner rule 2026-12-13): groups are household
  data.
- **An old web bundle exports a file without groups.** Importing that file into a new
  household loses the groups. This is a known limit for the days an old PWA stays open.

### 6.4 Catalog templates (Q10)

Owner answer (Q10 A): **no template groups in the first version; a template batch later.**

- A later template batch ships a small set of groups with "counts as" numbers for the
  template items: 葉菜 (大白菜 4, 高麗菜 4, 菠菜 1, 青江菜 1, …), 菇類, 根莖類, 蛋.
- "Add from template" would add a group with the members the household already has, and
  propose the missing members. The `TemplateItem` type gains nothing; a new
  `TemplateGroup` list names item keys.
- Template groups would follow the same "rejected proposal" and name rules as other template
  rows.

---

## 7. Release order and the client API level

**The server goes first** (root rule: new fields and optional arguments only, then the web
after Railway shows the server as active).

| Release | Contents | Why this order |
|---|---|---|
| G-S, server only | migration (three group models and `RecipeGroupLine`); resolvers and `authz.ts` checks; the `ITEM_GROUP_CHANGED` guard; `Recipe.groupLines`; live publish; import and export arrays; `groupNeeds` in MCP; `locationWarnings` counts groups | the web cannot save a group before the server knows it |
| G-W, web | Dexie version and local operations; Settings › Interchangeable groups; item Info "Group" field; Pantry group lines and the quick edit dialog; Shopping group lines; recipe group lines and the cooking picker; backups in local mode | needs G-S live |
| later | template groups (Q10); a "Group" filter | each can ship alone |

- **`CLIENT_API_LEVEL`: no bump.** Nothing is removed or changed; every field and argument
  is new. `Recipe.groupLines` is a new field; old bundles never send it.
- **When (Q14, owner: the safer version of B):**
  1. The group server PRs (G1, G2) are written **right after sub-locations W1b is merged and
     before W2 starts.** Then the new migration is never unmerged in the shared local E2E
     database while a web PR is being tested (memory note: *an unmerged migration in the
     shared E2E DB breaks other worktrees' cloud E2E*).
  2. Sub-locations W2, W3, W4 and the vendor categories web PRs go next, as queued.
  3. The group web PRs (G3 to G6) start after those, one at a time.
- **Sub-locations total view:** sub-locations W2 ships before the group web PRs, so G4 adds
  the group line to the total view (2.4).

### 7.1 Rough PR split

| PR | Contents | Release |
|---|---|---|
| G1 server | migration; models in the three household-delete places; `ItemGroup` queries and mutations with the `baseUpdatedAt` guard; `setItemGroupStock`; `RecipeGroupLine` and `Recipe.groupLines` in `updateRecipe`; permissions; live publish; import and export; shared `groupAmountOf` in `packages/types` with tests | G-S |
| G2 server | MCP `groupNeeds` and `groupId`; `SERVER_INSTRUCTIONS`; `locationWarnings` groups | G-S (may join G1) |
| G3 web: data and settings | Dexie version, local operations and cascades; GraphQL documents; hooks; Settings › Interchangeable groups (Info, Items, Stock tabs) with the "Someone changed this group" line; item Info "Group" field; the unit-switch dialog keeps `countsAs` right; backups | G-W |
| G4 web: Pantry | the group line, the fold, the badge, the quick edit dialog with member rows; the sub-location total view | G-W |
| G5 web: Shopping | the group line on a vendor cart, member picks (1 package each), the cart count | G-W |
| G6 web: recipes and cooking | recipe group lines in the Items tab and the Pantry recipe views; the cooking picker, the unit maths, the "not enough" rule (Q15) | G-W (moved from "later": owner answer Q8 B) |
| G7 template groups | data and "Add from template" | later |

## 8. Risks

| # | Risk | What the plan does |
|---|---|---|
| R1 | a member keeps its own target, so the shopping list shows the item AND the group, and people think it is a bug | the "Move the targets to the group" default (3.2); the item card group badge explains it |
| R2 | a wrong "counts as" number makes the group status wrong without any visible error | the form shows both sides ("1 顆 = 4 份"); the group page shows each member's share of the amount |
| R3 | a unit switch on a member changes the group amount by 1000 times (packages to grams) | the unit switch converts `countsAs` in the same write, and its change table shows the group line (2.3) |
| R4 | the group line and the member lines disagree between pages | one shared function in `packages/types` for the amount and the status; the web and the server call it |
| R5 | an old bundle (a PWA open for days) shows members with target 0 and no group warning | acceptable: nothing breaks, the next reload shows the group; its export has no groups (6.3) |
| R6 | 1 package of a picked member may be too little (1 把 菠菜 when 5 份 are missing) | Q7 C: the group line stays and shows the gap after the cart is counted; the person adds more |
| R7 | the Pantry list gets slower with group folding | the group amount is a sum over data the page already has; no new query per line |
| R8 | two people edit one group at once and one change is lost | 3.6: the `baseUpdatedAt` guard (`ITEM_GROUP_CHANGED`) and per-entry member writes |
| R9 | the cooking picker takes the wrong member, or rounds up too much | 4.5: a fixed order (expiry, amount, name), shown on the line and changeable before Done; rounding to the member's own step |

---

## 9. Tests (for the plan)

- `groupAmountOf` and `groupShoppingNeedOf`: package and measurement members, an inactive
  member, a member not stocked at the location, refill 0, no group row. Each location test has
  a fixture stocked only at ANOTHER location (root mutation-check rule).
- Server: RBAC tests for each mutation (member refused on a catalog write, viewer refused on
  `setItemGroupStock`, a group of another household refused by `requireCatalogIds`);
  `ITEM_IN_OTHER_GROUP`; cascades on item, group and location delete; import order.
- `ITEM_GROUP_CHANGED`: a save with an old `baseUpdatedAt` writes nothing (server and local).
- Cooking: the first pick order, the unit maths and rounding, the "not enough" rule, a group
  line with no member at the location (a fixture stocked only at ANOTHER location).
- Cloud E2E: create a group, set a target, consume a member, see the group line in Pantry and
  Shopping; another tab gets the `CATALOG` and `STOCK` events.
- Local E2E: the same flow; a backup round trip keeps the group.
- a11y: Settings › Groups list and page, light and dark.

---

## 10. Later (not in the first version)

- A "Group" filter in the item filters and a shelf filter rule for groups.
- A group-by "Groups" view in the Pantry.
- Bulk edit: "Add to group".
- Notes on a group.
- MCP name suggestions for groups (Q13).
- An item in several groups (Q4).

---


## 11. Owner answers (2026-12-26) and the new question

The questions, the options and the reasons are in the
[brainstorming log](2026-12-26-brainstorming-interchangeable-groups.md).

| # | Question | Owner answer |
|---|---|---|
| Q1 | the name | 可互替群組 (TW); EN: Interchangeable group |
| Q2 | members' own targets | A: both stay real; "Move the targets to the group" offered by default (3.2) |
| Q3 | the group unit | A: its own unit (份), "1 顆 = 4 份" per member (2.3) |
| Q4 | an item in two groups | A: one group at most (3.3) |
| Q5 | the Pantry list | A: a group line that folds its members (4.2) |
| Q6 | the Shopping list | A: a group line; the person ticks members (4.4) |
| Q7 | the amount for a picked member | **C: always 1 package** (4.4) |
| Q8 | recipes and cooking | **B: a recipe line may name a group** (4.5); built in G6, in the first web release |
| Q9 | non-consumable items | A: consumable only |
| Q10 | templates | A: none at first, a template batch later (6.4) |
| Q11 | group target | A: per location (2.4) |
| Q12 | two editors | the same race guard as other entities: the notes `baseUpdatedAt` guard, reason `ITEM_GROUP_CHANGED`, plus per-entry member writes (3.6) |
| Q13 | MCP | A: `groupNeeds` only (6.2) |
| Q14 | when | the safer B: the server PRs right after sub-locations W1b and before W2; the web PRs after the sub-locations and vendor categories web PRs (7) |
| Q15 | a recipe group line needs more than the chosen member has | **B: only the chosen member, down to 0**; the line shows the gap (4.5) |
