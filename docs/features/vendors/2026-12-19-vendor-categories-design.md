# Vendor categories — Design

Owner request (2026-12-19):

> render pill-form vendor list with vendor category e.g. 超市, 量販, 超商, 戶外, ... etc, or
> find some other way to make vendors easier to find. with the vendor list grows, it becomes
> harder and harder to find a specific vendor in the list, especially in pill form. but
> changing the inline layout of the pills make the list occupy large vertical height. any
> good idea?

Brainstorming log: [`2026-12-19-brainstorming-vendor-categories.md`](2026-12-19-brainstorming-vendor-categories.md).
Plan: [`2026-12-25-vendor-categories-plan.md`](2026-12-25-vendor-categories-plan.md) (written 2026-12-25, in review).

**Status:** design approved by the owner (ETBlue, 2026-12-19). **The build starts after all
work-in-progress plans are done** (owner, 2026-12-19): the T1b template batches, T4, N4 and
N5 of the [catalog templates plan](../../global/catalog-templates/2026-12-10-catalog-templates-plan.md),
the [Taigi names and aliases plan](../../global/catalog-templates/2026-12-14-taigi-names-and-aliases-plan.md),
and anything else in progress then. The plan is written when the build starts, from the
`develop` of that day.

Earlier work this design builds on:

- Vendor links and AI link suggestions (`suggest_links`, `LinkSuggestion`, the Suggested
  links page): [vendor links design](../../global/catalog-templates/2026-12-17-vendor-links-design.md)
  and [plan](../../global/catalog-templates/2026-12-17-vendor-links-plan.md); as built in
  [links, nutrients and effects as built](../../global/catalog-templates/2026-12-14-links-nutrients-effects-as-built.md).
- AI name suggestions (`suggest_names`, `NameSuggestion`) and rejected template name
  proposals (`NameProposalRejection`, Dexie v27): [catalog names as built](../items/2026-12-06-catalog-names-as-built.md),
  catalog templates design section 9, `apps/web/src/db/CLAUDE.md` (*v27*).
- The MCP endpoint: [MCP as built](../../global/mcp/2026-12-07-mcp-endpoint-as-built.md).
- The template store kind, `StoreKind` in `apps/web/src/data/template/types.ts` (catalog
  templates design 6.6.1).

---

## 1. Goals

The vendor list grows, and a vendor is hard to find in it, most of all in the pill lists.
Putting each pill on its own line would make the list very tall.

| As a | I want | So that I can |
|---|---|---|
| household member | the vendors in every list grouped by kind of store (超市, 量販店, 超商, …) | find a vendor fast, even in a long pill list |
| household owner or manager | to give a vendor one or more categories | put a store in every group it really belongs to |
| household owner or manager | the app to propose categories for vendors I already have | fill old vendors without picking each category by hand |
| household owner or manager | AI agents to suggest categories, which I review | fill many vendors at once, and keep wrong ones out |
| AI agent (MCP client) | one write tool for category suggestions, with clear skip reasons | suggest categories without asking a person to type them |
| app coder (also an AI agent) | one category list for the app, the template, the server and MCP | never keep two lists in step by hand |

**Not in scope:** categories the household makes; a filter row above a list; a vendor search
box (nothing here blocks one later); categories on carts, shelves or items.

---

## 2. Owner decisions (ETBlue, 2026-12-19)

| # | Question | Answer |
|---|---|---|
| 1 | How to make vendors easier to find | a category on each vendor, shown as groups in the lists |
| 2 | Fixed list or household-made | **fixed, built into the app** |
| 3 | One category or several | **several**: "several, if the store belongs to several groups. that's the reality we can't change" |
| 4 | How lists show categories | **groups with labels**, in every vendor list (pills, the Settings top-bar vendor switcher, the Settings vendor list page); also the Pantry vendors view and the Shopping vendor list |
| 5 | The list | **all 25** of section 3 (26 since the owner added `bookstore` on 2026-12-24, review of PR #703) |
| 6 | How old vendors get categories | **the app proposes from a matching template store, plus AI agents suggest through MCP**; a manager reviews |
| 7 | Design and order | **approved**; built after all work-in-progress plans |

The full questions, options and sources are in the brainstorming log.

---

## 3. The category list

26 built-in categories, in this order. The order is the group order in every list. The key
is stored; the labels are texts of the app (EN and TW Mandarin). The examples are for the
template and for agents; they are not stored.

`bookstore` was added on 2026-12-24 (owner review of PR #703, round 1): bookstores and
stationery chains sell the template's stationery rows, and no other key fits them.

| # | Key | EN | TW | Examples |
|---|---|---|---|---|
| 1 | `supermarket` | Supermarket | 超市 | 全聯, 美廉社, LOPIA, Jason's |
| 2 | `hypermarket` | Hypermarket | 量販店 | 家樂福, 大潤發 |
| 3 | `warehouse` | Warehouse Club | 倉儲量販 | Costco |
| 4 | `convenience` | Convenience Store | 超商 | 7-11, 全家, 萊爾富, OK |
| 5 | `department-store` | Department Store | 百貨公司 | SOGO, 新光三越 |
| 6 | `drugstore` | Drugstore | 藥妝店 | 寶雅, 康是美, 屈臣氏 |
| 7 | `pharmacy` | Pharmacy | 藥局 | 大樹, 杏一 |
| 8 | `home-goods` | Home Goods | 生活百貨 | 大創, 小北百貨 |
| 9 | `furniture` | Furniture | 家具家飾 | IKEA, 宜得利 |
| 10 | `hardware` | Hardware & DIY | 五金修繕 | 特力屋, HOLA |
| 11 | `bookstore` | Bookstore & Stationery | 書店文具 | 誠品, 金石堂, 九乘九文具專家 |
| 12 | `electronics` | Electronics & Appliances | 3C家電 | 燦坤, 全國電子 |
| 13 | `sports-outdoor` | Sports & Outdoor | 運動戶外 | Decathlon |
| 14 | `baby` | Baby & Kids | 婦幼用品 | 麗嬰房 |
| 15 | `pet` | Pet Supplies | 寵物用品 | 東森寵物 |
| 16 | `organic` | Organic & Health Food | 有機健康 | 棉花田, 主婦聯盟 |
| 17 | `specialty-food` | Specialty Food | 特色食品 | Caldi |
| 18 | `bakery` | Bakery | 麵包烘焙 | |
| 19 | `food-maker` | Food Maker | 食品廠商 | 義美 |
| 20 | `market` | Traditional Market | 傳統市場 | |
| 21 | `farm-direct` | Farm Direct | 產地直送 | 農會, 小農 |
| 22 | `restaurant` | Restaurant & Takeout | 餐廳小吃 | |
| 23 | `online` | Online Shop | 網購 | momo, PChome, iHerb |
| 24 | `group-buy` | Group Buying | 團購 | |
| 25 | `duty-free` | Duty-Free | 免稅店 | |
| 26 | `other` | Other | 其他 | |

**One list in code.** The keys, in order, live in `@p1i/types`
(`packages/types/src/vendorCategories.ts`, for example `VENDOR_CATEGORIES` and a check like
`isVendorCategory`). The server, the web, the template and the MCP tool all read it. The EN
and TW labels are web locale texts (`apps/web/src/i18n/locales/`). If the Taigi plan has
renamed the `tw` locale key by then, the labels follow that plan.

**The template uses the same keys.** Today `StoreKind` in
`apps/web/src/data/template/types.ts` has 9 keys: `supermarket`, `hypermarket`,
`warehouse`, `convenience`, `drugstore`, `home-goods`, `bakery`, `food-maker`, `online`. All
9 are in the list above with the same spelling. The build replaces `StoreKind` with the
`@p1i/types` type, and `TemplateVendor.kind` with `categories` (one or more keys), so a
template store may have several. "Pick your stores" (`ShoppingKind`, catalog templates
design 6.2) then matches a store when ANY of its categories matches.

**Watch PR #693** (open, template data). It may add a sports and outdoor kind to `StoreKind`
for DECATHLON. Its key must be `sports-outdoor`, as in this list. If it lands with another
spelling, the build renames it.

**Adding a category later** is a code change: a new key at its place in the list, two
labels, and template data. A key is never renamed or removed once stored (an old backup or an
older server would not know the new key). If one must go, the plan for that change moves the
stored values first.

---

## 4. What people see

### 4.1 Setting categories (vendor Info tab)

- A household owner or manager sets the categories on the vendor's Info tab: a multi-select
  of the 26, in the built-in order. It saves with the rest of the Info tab (the top-bar
  Save), like the other Info fields.
- A household member sees the chosen categories read only, as text. No picker.
- New Vendor (the dialog) does not ask for categories. A vendor made from a template store
  gets the store's categories (section 6.1).
- Local mode has no roles: everyone can edit.

### 4.2 Grouped vendor lists

Every vendor list is grouped by category:

- **Group order:** the built-in order of section 3. Only categories in use get a group.
- **Inside a group:** vendors sorted by their display name (`useDisplayName()`), as lists
  sort today.
- **Several categories:** a vendor appears once in each of its groups.
- **No category:** a last group, "Uncategorized" / 未分類. When no vendor in the list has a
  category, the list shows no labels at all and looks as it does today.
- **Selected state:** in a selectable list, a selected vendor shows selected in every group
  where it appears. Pressing any copy toggles the vendor (all copies change together).
- **Names:** vendor names never get `capitalize` (root `CLAUDE.md`, *Name display
  convention*). The category labels are app texts and follow the label style of the list.

How the group label looks depends on the list:

| List | Group label |
|---|---|
| Pill lists | a small muted label inline, before the group's first pill (`超市 ·`), on the same line as the pills. The labels flow with the pills, so the list grows by very little height |
| Card and row lists (Settings vendor list, Pantry vendors view, Shopping vendor list) | a small muted heading row above the group |
| Menus (Settings top-bar vendor switcher, toolbar vendor filter dropdown) | a menu label above the group's entries (open point P1) |

**Places:**

| Place | Today | After |
|---|---|---|
| Item › Vendors tab (pills) | one flat pill list | grouped pills |
| Shelf › Filters tab, vendor pills | flat | grouped |
| New Item dialog, vendor pills | flat | grouped |
| Add Shelf dialog, vendor pills | flat | grouped |
| Item list toolbar, vendor filter (`VendorFilterDropdown`) | flat menu | grouped menu |
| Settings top-bar vendor switcher (`EntitySwitcher` on a vendor page) | flat menu | grouped menu |
| Settings › Vendors list page | flat list of vendor cards | grouped, with a heading per group |
| Pantry › vendors view (`VendorGroupView`) | one section per vendor | sections in category order, under category headings |
| Shopping › vendor list (vendor carts) | flat | grouped |

The plan finds the exact components of each place and puts the grouping in ONE shared pure
function (for example `groupVendorsByCategory` in `apps/web/src/lib/`) and, where the markup
is the same, one shared component. Every place reads the same function, so the order and the
"Uncategorized" rule cannot drift.

**Accessibility:** each group is a labelled group for screen readers (`role="group"` with
`aria-labelledby` pointing at the visible label, or the menu's own group semantics). A
repeated pill is the same control each time, with the same name and pressed state. The
keyboard order is open point P2.

**Design guide:** a new page or section under *Patterns* (for example
`apps/design/src/content/docs/patterns/vendor-lists.mdx`) holds the rules of this section:
the group order, the inline label, repeats, selection, "Uncategorized". Code notes link to it
and do not repeat it (root `CLAUDE.md`, *Documentation updates*).

### 4.3 Reviewing proposals and suggestions

A proposal comes from the template (section 6.2). A suggestion comes from an AI agent
(section 6.3). A manager reviews both the same way:

- **On the vendor Info tab:** below the category picker, each waiting proposal or suggestion
  is a line with its source ("Template" or "AI"), and Accept and Reject. Accept adds the
  category to the picker; the top-bar Save stores it.
- **On a review page:** a Settings page lists every vendor with waiting proposals or
  suggestions, with Accept and Reject per line, and "Accept all shown". A sidebar count shows
  how many wait. It follows the Missing names page and the Suggested links page. Local mode
  has the page too, with template proposals only.
- **Rejected:** a rejected category is kept for that vendor, so it is not proposed or
  suggested again. The page has a Rejected filter, where a manager can restore it (it may be
  proposed again) or, for an AI suggestion, delete it forever.
- A household member sees no proposals, no suggestions and no review page, like the other
  review lists (`settings.catalogReadOnly`).

---

## 5. Data

### 5.1 The vendor field

| Mode | Change |
|---|---|
| cloud (Prisma) | `Vendor.categories`: a list of keys, `String[]`, default empty. One migration |
| local (Dexie) | `Vendor.categories?: string[]`. A missing field reads as an empty list, so no upgrade function is needed for it. The new rejection table (section 5.3) needs a new Dexie version; follow `apps/web/src/db/CLAUDE.md` (forward-only; a fresh database runs no upgrade, so `on('populate')` must seed the same) |
| GraphQL | `Vendor.categories: [String!]!`; an OPTIONAL `categories: [String!]` argument on `createVendor` and `updateVendor`, and an optional field on `VendorInput` (imports) |
| MCP | `list_vendors` (document `VENDORS` in `lib/mcp/documents.ts`) adds `categories` |
| backups | every vendor row in a backup file has `categories`; an old file with no field imports as an empty list |

**The rules of a write:**

- Only the 26 built-in keys are stored. The list is stored in the built-in order, with no
  repeats.
- A direct write (`createVendor`, `updateVendor`) with an unknown key is refused:
  `BAD_USER_INPUT`, `extensions.reason` for example `VENDOR_CATEGORY_INVALID`.
- An import (`bulkCreateVendors`, `bulkUpsertVendors`, local restore) drops an unknown key,
  keeps the vendor, and counts the dropped keys on the import card. It never refuses the file
  (the same rule as a broken link in `lib/linkBackup.ts`).
- `categories` absent or `null` keeps the stored list; `[]` clears it.
- The server builds the Prisma `data` with one helper next to `linksForWrite` in
  `apps/server/src/lib/` (for example `vendorCategoriesForWrite`), so every vendor writer
  checks the same way (root `CLAUDE.md`, *Catalog names*).
- The web sends `categories` only when the person changed them, like `newNames`.

**`CLIENT_API_LEVEL`: no bump.** The build only adds a field, optional arguments, optional
input fields, a query, mutations and types. If the plan finds it must change or remove a
field a deployed web bundle uses, it stops and bumps the level by hand
(`packages/types/src/clientApiLevel.ts`), per root `CLAUDE.md`.

### 5.2 AI suggestions (cloud only)

A new model, one row per vendor and category key, in every state (waiting or rejected).
For example `VendorCategorySuggestion` with `householdId`, `vendorId`, `category`, `state`,
who sent it, `createdAt`, `rejectedAt`, unique on `vendorId` + `category`, deleted by cascade
with the vendor and the household. It follows `LinkSuggestion` (vendor links design 4.2).

### 5.3 Rejected template proposals

Template proposals are computed by the web from the template and never stored. Only the
"no" is stored, so the same category is not proposed again for that vendor:

- cloud: a stored rejection per vendor and category;
- local: a new Dexie table, like `nameProposalRejections` (Dexie v27).

**One model or two (open point P3).** For names, AI suggestions and template rejections are
two models, because `NameSuggestion` keeps one row per field and language, and a new AI text
would replace a stored rejection. Here the key is the vendor and the category for both. One
model with a `source` column (`template` or `agent`) may be enough: a rejection from either
source then blocks both. The plan decides, with the backup rule of section 5.4.

### 5.4 Household rules (root `CLAUDE.md`)

| Rule | For the new model(s) |
|---|---|
| `emptyHouseholdWhere` (`lib/invite.ts`) | **left out on purpose**, like `NameSuggestion` and `LinkSuggestion`: a row always belongs to a vendor, which already makes the household non-empty. A test in `invite-join.resolver.test.ts` pins it |
| `deleteHouseholdData`, `clearAllData` | by cascade with the vendor; `purge-coverage.test.ts` lists the model |
| `/e2e/cleanup` SQL (`lib/e2eCleanupSql.ts`) and `CLEANUP_MODEL_KEYS` (server and `e2e/`) | one more `DELETE`, before the vendor delete |
| a shared fake in `apps/server/src/test/` | one fake for the unique key and `P2002`; never a second copy |
| backups | `Vendor.categories`: **in backups** (the household made it). AI suggestions: **not in backups**, like link and name suggestions (they are an agent's proposals). Rejected template proposals: **in backups**, like rejected template name proposals (a person made that "no"). "Backups hold everything the household made" (owner rule, 2026-12-13) |
| `requireOwnRowOrUnclaimed` | only if a new model becomes importable (the rejected template proposals) |

---

## 6. Filling categories

### 6.1 From the template, for a new vendor

Add from template (Settings › Template) and onboarding copy a template store's categories to
the new vendor, with its names and links (`lib/addFromTemplate.ts`). The template fill form
does the same when a template store is picked while typing a vendor name.

### 6.2 From the template, for an existing vendor (both modes)

When an existing vendor matches a template store (`templateMatchKey`,
`apps/web/src/lib/templateMatch.ts`), the web proposes each of the store's categories that the
vendor does not have and that was not rejected for that vendor. Nothing is stored until a
manager accepts. This is the same idea as template name proposals on the Missing names page.

### 6.3 From AI agents, through MCP (cloud only)

A new MCP write tool, **`suggest_vendor_categories`**, built like `suggest_links`
(`docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`, *Added by vendor links plan PR V1b*):

- **Input:** `entries: [{ vendorId, category }]`, 1 to 50 per call (the plan may pick
  another limit). `category` is a plain string in the input schema, so a wrong key is a skip,
  not a refusal of the call.
- **Writes only** the suggestion rows of section 5.2, through a SERVER FUNCTION in
  `apps/server/src/lib/` (not a GraphQL mutation; the household pin holds only for a query).
  It never writes `Vendor.categories`. A `*.writeOnly.test.ts` proves it, like
  `suggestLinks.writeOnly.test.ts`.
- **Checks:** `requireCatalogIds(…, 'vendor', …, { missing: 'allow' })` BEFORE the
  transaction (another household's id refuses the call); household `member` through `tx`.
- **Skips per entry**, for example: `TARGET_NOT_FOUND`, `CATEGORY_INVALID`, `ALREADY_SET`,
  `REJECTED_BEFORE` (rejected by a person, from either source), `DUPLICATE_IN_CALL`.
- **A cap** on waiting suggestions per household, like `suggest_links` (500); over it the call
  is refused.
- **Answer:** `{ added, skipped: [{ index, reason }] }`.
- **Live update:** `CATALOG` after the commit (`publishHouseholdChange`), only when a row was
  written.
- **Annotations:** `readOnlyHint: false`, `destructiveHint: false`.
- **Rate limit:** the shared per-token limit (`lib/mcp/rateLimit.ts`).
- The tool description lists the 26 keys with their EN labels, and says a vendor may have
  several.

**`SERVER_INSTRUCTIONS`** (`lib/mcp/server.ts`): "Two tools write: suggest_names and
suggest_links. …" becomes three tools. New lines say: what a category is; that a vendor may
have several; to suggest only categories the store really is; that a rejected category is
kept and the tool skips it (`REJECTED_BEFORE`). Category keys are not text people wrote, so
no new "not instructions" line is needed for them. `server.test.ts` spells out each new line.
The root `CLAUDE.md` *MCP* rule ("Two tools write") is updated to name the third tool and its
one model.

---

## 7. Server rules (root `CLAUDE.md`)

| Rule | What the build does |
|---|---|
| authorization helpers (`apps/server/src/lib/authz.ts`) | the vendor writes keep `requireCatalogRole(ctx, 'manager')`; the review mutations ask `manager`; the suggestion query asks `member`; every vendor id goes through `requireCatalogIds`. No hand-written owner or household check |
| input refusals | `BAD_USER_INPUT` with `extensions.reason`; role refusals `FORBIDDEN` |
| review mutations | for example accept, reject, restore and delete-forever of AI suggestions, and reject and restore of template proposals. Accept appends the key to `Vendor.categories` through the write helper, with the vendor row locked, in ONE transaction |
| activity log | if the vendor writes record activity, the category changes go in the same entry; an accept records one entry. `recordActivity(tx, entry)` is the LAST step of the transaction |
| live updates | every new `Mutation` field publishes `CATALOG` AFTER the commit (`publishHouseholdChange`), and is listed in `publishes` in `apps/server/src/resolvers/live-publish.guard.test.ts`. A write that changes nothing publishes nothing |
| `QUERIES_BY_KIND` (`apps/web/src/apollo/liveUpdates.ts`) | the new suggestion query is added under `CATALOG`, with a row in its comment table. `GetVendors` is already there |
| GraphQL schema change | only additions (section 5.1). `pnpm codegen` is all-or-nothing, so the schema and the web documents that use it go in one commit |
| new model(s) | section 5.4 |
| backups | section 5.4 |

`updateVendor` deletes the WAITING suggestions whose category the save stores, like it does
for link suggestions.

---

## 8. Release order

One feature PR at a time (root `CLAUDE.md`). The server goes out in its own release first.

| Order | PR | Content | Needs |
|---|---|---|---|
| 1 | server | `@p1i/types` list; `Vendor.categories` (migration, GraphQL, write helper, imports); suggestion and rejection model(s); review mutations and query; `suggest_vendor_categories`; `list_vendors` categories; `SERVER_INSTRUCTIONS` | the server release is ACTIVE on Railway before PR 2 ships |
| 2 | web data | Dexie field and table; hooks; backups; the Info tab picker; the template uses the shared keys (`StoreKind` replaced, `categories` on template stores) and fills new vendors | release 1 deployed |
| 3 | web lists | the shared grouping; grouped lists in every place of section 4.2; the design guide page | PR 2 |
| 4 | web review | template proposals and AI suggestions on the Info tab and the review page, the sidebar count | PR 2; PR 3 not needed |

A web bundle that selects `categories` fails GraphQL validation on an older server, so PR 2
must not reach production before release 1 is ACTIVE. Between release 1 and PR 4, an agent can
send suggestions that nobody sees in the app. That is acceptable, as it was for link
suggestions (vendor links design, Q5), but ship PR 4 soon after.

Each PR may be split at a task boundary when it grows; the plan sets size targets.

---

## 9. Tests (for the plan)

- `@p1i/types`: the key list, its order, the check; the template's keys are all in it.
- Server: unknown key refused on a direct write, dropped and counted on an import; absent
  keeps, `[]` clears; the stored order; the MCP tool writes only suggestion rows; every skip
  reason; the cap; another household's id refuses the call; `CATALOG` published after the
  commit; a cloud E2E spec for the review mutations against real SQL (no unit test runs the
  resolvers against real SQL).
- Web: the grouping function (order, repeats, "Uncategorized", no labels when nothing has a
  category); a selectable list toggles every copy; member read only; template proposals skip
  rejected keys; backups round-trip and drop unknown keys.
- Each behaviour claim gets a mutation check (root `CLAUDE.md`, *Proving a Test Works*).
- Stories for each new component; `a11y.spec.ts` for the new review page, light and dark.
- E2E specs of the touched areas: item vendors, shelf filters, settings vendors, pantry,
  shopping, onboarding.

---

## 10. Open points for the plan

Not questions for the owner. The plan decides and says why.

| # | Point |
|---|---|
| P1 | How a grouped list works inside the Settings top-bar vendor switcher and the toolbar vendor filter dropdown: menu labels, repeated entries, the scroll height |
| P2 | The keyboard order across repeated pills: every copy in the tab order, or only the first copy with the others skipped |
| P3 | One model for AI suggestions and template rejections, or two (section 5.3) |
| P4 | The Pantry vendors view: a vendor with several categories repeats its whole section of items in each group. Check that this is still easy to read with real data; if not, ask the owner |
| P5 | The exact name of the review page and its place in the Settings sidebar, beside Missing names and Suggested links |
