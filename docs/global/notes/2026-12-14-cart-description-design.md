# Design: a description and links on each cart

Date: 2026-12-14. Status: ✅ written; the owner answered Q1–Q5 on 2026-12-14 (all as proposed, section 8)
(section 8). Owner request: 2026-12-14. Branch: `docs/cart-description`, on `develop` at
`e747c715`.
Brainstorming log: [`2026-12-14-brainstorming-cart-description.md`](2026-12-14-brainstorming-cart-description.md).
Plan: [`2026-12-14-cart-description-plan.md`](2026-12-14-cart-description-plan.md).

Earlier work on the same problem (newest first):

- 2026-12-12 vendor, shelf and recipe notes in Settings (`TargetNotesList`), and
  descriptions in the notes panel (release #632) —
  [`2026-12-12-notes-descriptions-everywhere-design.md`](2026-12-12-notes-descriptions-everywhere-design.md).
- 2026-12-10 links on items and vendors (catalog templates plan PRs L1 to L2d) —
  [`../catalog-templates/2026-12-10-catalog-templates-design.md`](../catalog-templates/2026-12-10-catalog-templates-design.md), 5.1 to 5.3.
- 2026-12-08 descriptions and notes (release #565, #585, #591) —
  [`2026-12-07-notes-design.md`](2026-12-07-notes-design.md). The cart note is the
  location × vendor note (`vendor:<id>`).
- 2026-11-14 shared carts, no `Cart.userId` (households H3b, migration
  `20261114000000_shared_carts`).
- 2026-09-19 cart ids re-keyed to `${locationId}:${vendorId | 'no-vendor'}` (cloud-locations
  PR 3b) — [`../backend/2026-09-18-deploy-runbook-cart-rekey.md`](../backend/2026-09-18-deploy-runbook-cart-rekey.md).

---

## 1. Goals

One vendor is often a chain. Each location shops at a different branch of it, with its own
address. Today the owner writes the address in the cart note. A note is for short messages
that change; an address lasts. So the cart gets its own **description** and **links**, with
the same rules as a vendor's.

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | to write the branch address of Costco for each location | find the right shop from each home |
| location organizer | to write the description and links of my location's Costco cart | keep the branch details right for my location |
| the person who goes shopping (any role at the location) | to see the branch address and a map link in the cart's notes panel | go to the right branch without reading old notes |
| location participant | the cart note to stay for short messages, and checkout to never clear the address | clear the note after shopping without losing the address |
| local mode user | the same, on this device | use the app the same way in both modes |
| app coder (a person or an AI agent) | the vendor's rules, helpers and UI parts reused, no new table | add the feature with little new code |
| an AI agent on `/mcp` | the cart description in `get_carts` and `get_shopping_needs` | tell the person which branch to go to |

## 2. What the user gets

#### App UI (household owner, manager; location organizer)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Settings › Vendors › a vendor › **Notes** tab, each location row | the vendor's note at that location | plus the **cart description** of that vendor at that location: its text and links, with an edit button for a location organizer or a household manager (section 5.3) |

#### App UI (everyone with a role at the location)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| Shopping › a cart › notes panel | notes, then one separator, then the location's description and the vendor's description and links | the same, plus the cart's description and links, under the vendor's |
| Shopping › a cart › notes button, location viewer | shown when a note, a description or a link exists | the cart's description and links count too. The icon still fills only for a note |
| Shopping › checkout confirm | the cart note, with "Clear the note" | no change. The cart description is not shown and never cleared |
| Shopping › "No vendor" cart | no vendor description | no change: the "no vendor" cart has no description (decision Q1) |

#### Server and data (developer)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| `model Cart` | `id`, `locationId`, `lastPurchasedAt` | plus `description String?` and `links Json @default("[]")` |
| GraphQL `Cart` | `id`, `lastPurchasedAt` | plus `description: String`, `links: [Link!]!` |
| GraphQL `Mutation` | — | `setCartDescription(locationId, vendorId, description, links): Cart!` |
| `ShoppingCartInput` (imports) | `id`, `lastPurchasedAt` | plus optional `description`, `links` |
| `lib/authz.ts` | no check for "organizer OR manager" | one new helper (section 5.1) |
| MCP `get_carts`, `get_shopping_needs` | the cart note | plus the cart description and links |

#### Frontend code (developer)

| Where | Before | After (merged AND deployed) |
|---|---|---|
| `ShoppingCart` (`packages/types/src/index.ts`) | `id`, `lastPurchasedAt` | plus `description?`, `links?`. No new Dexie version (not indexed) |
| `operations.ts` | — | `setCartDescription`, the local twin |
| `hooks/useShoppingCart.ts` | — | `useSetCartDescription` (both modes) |
| backups | cart rows with `id`, `lastPurchasedAt` | plus `description` and `links` |

## 3. Decisions

Agreed with the owner on 2026-12-14 (brainstorming log):

| # | Decision |
|---|---|
| C1 | `description` and `links` on `Cart`, with the vendor's rules: `descriptionForWrite` (`apps/server/src/lib/longText.ts`; at most 1000 code points) and `linksForWrite` (`apps/server/src/lib/links.ts`). No branch entity, no new table |
| C2 | Who edits: the location's `organizer`, and a household `manager` or `owner` |
| C3 | Shown in the cart's notes panel on Shopping, in the descriptions part, under the vendor's description. NOT in the checkout confirm. Checkout never clears it |
| C4 | Edited on the vendor Settings page, in each location row of the Notes tab (`TargetNotesList`) |
| C5 | One text per location × vendor. The same branch at two locations is entered twice |
| C6 | No migration of existing notes. The owner moves the address notes by hand |

Made in this design (not asked; the owner may change them):

| # | Decision | Rejected, and why |
|---|---|---|
| C7 | A new link entity, `cart`, in `LinkEntity` (`packages/types/src/links.ts`), with the vendor's kinds (`website`, `online-shop`, `store-list`) and a kind required, like a vendor | Reuse `entity: 'vendor'` directly: a later cart-only kind (Q4) would then change vendors too |
| C8 | A new mutation, `setCartDescription(locationId: ID!, vendorId: ID!, description: String, links: [LinkInput!]): Cart!` | Extend `updateVendor` with a location argument: it asks `requireCatalogRole('manager')`, the wrong check for an organizer. Extend a cart mutation: none of them updates the cart row's fields |
| C9 | The mutation takes `locationId` and a NON-NULL `vendorId`, not a cart id | A cart id would need the fixed id check order (no `:` → `BAD_USER_INPUT`; a prefix the caller cannot write → `FORBIDDEN` before the table is read). Two ids need no parsing, and `vendorId: ID!` keeps the "no vendor" cart out by the schema (Q1) |
| C10 | No activity row | `updateVendor` and `updateLocation` record none for a description (checked: `vendor.resolver.ts`, `location.resolver.ts` line ~417) |
| C11 | Live kind `CART` at the cart's location | `NOTE` is not a data kind and refetches only `LocationNotes` and `NotesDeletedWith`. `CART` already refetches `VendorCart` and `AllCarts` (`QUERIES_BY_KIND.CART`, `apps/web/src/apollo/liveUpdates.ts`) |
| C12 | No `CLIENT_API_LEVEL` bump | Every change is additive: new fields, a new mutation, new optional input fields |

## 4. What a cart description is

- **Text.** The same rule as every description: `cleanText` (`@p1i/types`). Absent keeps,
  blank clears (stored as `null`), over 1000 code points is `BAD_USER_INPUT`, reason
  `TEXT_TOO_LONG`.
- **Links.** At most 10, each `{ url, kind, title? }`, `https://` only, a kind from the
  vendor's list, required (`LINK_KIND_REQUIRED.cart = true`). A link with a title shows as
  **Custom** in the form (`isCustomLink`, `apps/web/src/lib/linkField.ts`). Absent or `null`
  keeps, `[]` clears. Refusals as for a vendor: `LINK_URL_INVALID`, `LINKS_TOO_MANY`,
  `LINK_KIND_INVALID`, `LINK_TITLE_TOO_LONG`.
- **Not a note.** It has no author, no time and no "new" dot. It never fills the notes icon
  (notes descriptions design P8). It is not in the checkout confirm, and nothing clears it
  but an edit.
- **Lives as long as the cart row.** A cart row goes only with `deleteVendor`
  (`vendor.resolver.ts` ~line 166), a location delete (cascade), or a household purge
  (`deleteHouseholdData`, `lib/household.ts` ~line 394). The description goes with it, which
  is right: no vendor or no location means no branch.

## 5. Server

### 5.1 Who may write: a new helper

Nothing in `lib/authz.ts` checks "location organizer OR household manager" today.
`requireLocationRole` ignores the household role on purpose (its doc comment), and
`requireHouseholdRole` throws. The only place that mixes the two is the pure function
`canChangeLocationRole` (`packages/types/src/locationRoles.ts`).

So `lib/authz.ts` gets one helper:

```ts
/**
 * The caller may edit one location's long-lasting text about a place there (a
 * cart description): location `organizer`, or household `manager` / `owner`
 * with a counted role on the location (decision Q5). FORBIDDEN otherwise.
 */
export async function requireLocationOrganizerOrManager(
  ctx: Context,
  locationId: string,
  householdId: string,
  db = prisma,
): Promise<void>
```

- It reads the counted location role with `locationRoleOf(ctx, locationId, db)` (decision
  H18 holds) and the household role with the same `findUnique` as `requireHouseholdRole`.
- Passes for `organizer`. Passes for household `manager` or `owner` with any counted
  location role (Q5).
- The caller first runs `requireLocationInHousehold(ctx, locationId, householdId)`, so a
  location of the caller's OTHER household is refused (decision T34).
- Same `FORBIDDEN` for every refusal, so a caller cannot probe ids.

### 5.2 The migration and the GraphQL type

Migration `2026121X000000_add_cart_description` (the next free date after
`20261219000000_name_suggestion_keep_rejected`):

```sql
ALTER TABLE "Cart" ADD COLUMN "description" TEXT;
ALTER TABLE "Cart" ADD COLUMN "links" JSONB NOT NULL DEFAULT '[]';
```

No backfill. `NOT NULL DEFAULT '[]'` as for `Item` and `Vendor` (migration
`20261214000000_add_links`): an empty list means "no links". Postgres adds both without a
table rewrite.

`schema/cart.graphql`:

```graphql
type Cart {
  id: ID!
  lastPurchasedAt: String
  "What this vendor is at this location: the branch, its address. Null for none."
  description: String
  "The links of this vendor at this location (a map, the branch page)."
  links: [Link!]!
}
```

`vendorCart` returns a cart that is not saved to a viewer (`cart.resolver.ts`, in the
`!roleAtLeast(role, 'participant')` branch). As built, it returns
`{ id: cartId, lastPurchasedAt: null, description: null, links: [] }`. The `links: []` is
not what makes `links: [Link!]!` hold: the `Cart.links` field resolver (`storedLinksOf`)
answers `[]` for a missing value too. (An earlier version of this note said the object must
carry `links: []` or the type fails for a viewer. That reason was wrong: removing it keeps the
tests green.)

### 5.3 The write: `setCartDescription`

```graphql
"""
Set the description and links of one vendor's cart at one location (the branch).
Location `organizer`, or household `manager` (section 5.1). Absent `description` keeps,
blank clears; absent or null `links` keeps, [] clears. A missing cart row is created.
"""
setCartDescription(locationId: ID!, vendorId: ID!, description: String, links: [LinkInput!]): Cart!
```

Steps, in this order:

1. `requireHousehold(ctx)`, then `requireLocationInHousehold(ctx, locationId, householdId)`.
2. `requireLocationOrganizerOrManager(ctx, locationId, householdId)`.
3. `requireCatalogIds(ctx, householdId, 'vendor', [vendorId])`: another household's vendor
   is `FORBIDDEN`, a missing one is `BAD_USER_INPUT`.
4. Build `data`: `{ ...descriptionForWrite({ description }), ...linksForWrite({ links },
   { entity: 'cart' }) }`. A refusal throws here, before any write.
5. If nothing changes, return the stored cart (or the unsaved one) and publish nothing.
   Every cleaned value is compared with the stored one. A missing row counts as no
   description and no links, so a call with nothing to store on a missing row (for example
   only `description: ""`) writes nothing and creates no row (controller ruling, task 1.2).
6. `prisma.cart.upsert({ where: { id }, create: { id, locationId, ...data }, update: data })`
   with `id = cartIdFor(locationId, vendorId)` (decision Q2: a missing row is created).
7. Publish `CART` at `{ locationId, householdId }` AFTER the write, only when the stored
   values changed (compare with the row read before).

No `recordActivity` (C10).

**Race with `deleteVendor`.** There is no foreign key from `Cart` to `Vendor`. If
`deleteVendor` commits between step 3 and step 6, the upsert creates a cart row for a
vendor that is gone. The row is never shown (no vendor), and it keeps the household
"not empty" for `emptyHouseholdWhere` (the safe side).

**Decided in task 1.3: a known gap, no lock.** `deleteVendor` is not one transaction (it
deletes the carts, then the vendor), so a lock in `setCartDescription` alone would not close
the race. `vendorCart`'s create has the same gap already. Cost if wrong: a cart row for a
vendor that is gone, never shown.

### 5.4 `emptyHouseholdWhere`

A cart description is text a person wrote, so a household that holds one is not empty
(root `CLAUDE.md`, *Authorization*). Today the `where` (`apps/server/src/lib/invite.ts`)
asks `carts: { every: { items: { none: {} } } }` on every location.

Today `vendors: { none: {} }` already means every cart is the "no vendor" cart, which has
no description (Q1). But an import can bring a cart row whose vendor is not in the
household, and the race in 5.3 can leave one. So the `where` asks it directly:

```ts
carts: { every: { items: { none: {} }, description: null, links: { equals: [] } } },
```

`householdFake` throws on a `where` key it does not model, so the fake must learn the two
keys (plan task 1.4). **Trap:** a Prisma `Json` filter with `equals: []` has never run here.
Check it against real SQL (the cloud E2E join spec, or a manual query on the local E2E
database) before trusting the unit test. **Done in task 1.4 by a manual query on the local
E2E database.** No lasting real-SQL test of this filter exists.

`deleteHouseholdData` and the `/e2e/cleanup` SQL already delete every cart of the
household. No change there.

### 5.5 Live updates

`setCartDescription: { kinds: ['CART'] }` in `publishes` of
`apps/server/src/resolvers/live-publish.guard.test.ts`, and a case in
`cart-live-publish.resolver.test.ts` (publishes after the write; nothing for a write that
changes nothing). The web needs no new `QUERIES_BY_KIND` entry: `VendorCart` and `AllCarts`
are in `CART` already.

### 5.6 Imports

`ShoppingCartInput` (`schema/import.graphql`) gets two optional fields,
`description: String` and `links: [LinkInput!]`.

| Mutation | Rule |
|---|---|
| `bulkCreateShoppingCarts` | writes `descriptionForWrite` and `linksForWrite({ links }, { entity: 'cart', forImport: true })` on create. A broken link is DROPPED; a title over 100 is dropped and the link kept |
| `bulkUpsertShoppingCarts` | the same in `create`; `update` spreads a key only when the input has it (absent keeps, as for the other imports with a description) |
| both | a description over 1000 refuses the batch (the import rule for every description but items, D5). A "no vendor" cart's `description` and `links` are ignored, not refused (Q1) |

The role checks and the cart id guard (`requireOwnRowIdsOrUnclaimed(ctx, 'cart', …)`) do not
change.

### 5.7 MCP

`get_carts` and `get_shopping_needs` return carts (`apps/server/src/lib/mcp/tools/getCarts.ts`,
`getShoppingNeeds.ts`). So:

- `CARTS` in `lib/mcp/documents.ts` selects `allCarts { id description links { url kind title } }`.
  `readOnly.test.ts` validates it against the schema.
- `get_carts`: each cart (with a vendor) gets `description` (or null) and `links` (`title`
  only on a link that has one, as for vendors). **Listing rule (controller ruling, task 1.6):**
  a cart that has only a description or links (no line, no note) is NOT listed. A description
  lasts, so such a cart would be listed for ever, and `get_shopping_needs` with `vendorId`
  gives the address anyway.
- `get_shopping_needs` with `vendorId`: `cartDescription` and `cartLinks` beside `cartNote`.
- The tool descriptions name the new fields.
- `SERVER_INSTRUCTIONS` (`lib/mcp/server.ts`, line ~73) names the new text: "Fields named
  "description" say what a thing is: the household, a location, a vendor (a shop), a cart
  (that shop at one location: the branch and its address) or an item." `server.test.ts`
  checks the sentence.

## 6. Web

### 6.1 Data, both modes

- **Types.** `ShoppingCart` (`packages/types/src/index.ts`) gets `description?: string` and
  `links?: Link[]`. Readers treat a missing value as none.
- **Dexie: no new version.** Neither field is indexed (the rule of v24 and v25,
  `apps/web/src/db/CLAUDE.md`). No upgrade, nothing for `on('populate')`.
- **Local writer.** `setCartDescription(locationId, vendorId, { description, links })` in
  `operations.ts`: one `rw` transaction over `shoppingCarts` and `vendors`; a missing vendor
  throws; `cleanText` (`TextTooLongError`), links through `lib/linkWrites.ts` with entity
  `cart` (`LinksInvalidError`); absent keeps, blank deletes the key, `[]` clears; a missing
  cart row is created (Q2).
- **The other local cart writers keep the fields.** Checked 2026-12-14: `checkout` writes
  `db.shoppingCarts.update(cartId, { lastPurchasedAt })`; `bootstrapCarts` and `createVendor`
  `put({ id })` only when the row is missing (`operations.ts` ~lines 1873, 1907, 1913, 2021).
  The server's `checkout` writes `tx.cart.update` with `lastPurchasedAt` only, and
  `createVendor` upserts with `update: {}`. None clears a description.
- **Documents.** `VendorCart`, `AllCarts` (`apollo/operations/shopping.graphql`) and
  `ShoppingCarts` (`export.graphql`) select `description links { url kind title }`. A new
  `SetCartDescription` mutation document. `apps/web/src/apollo/linkSelections.test.ts` must
  see `title`.
- **Hooks.** `useSetCartDescription()` in `hooks/useShoppingCart.ts`, both modes, rejecting
  with `TextTooLongError` / `LinksInvalidError` in both. The reads come from `useVendorCart`
  (the cart page) and one read of all carts for the Notes tab (`AllCarts` in cloud,
  `db.shoppingCarts` in local).
- **Permission.** `usePermissions()` gets `canEditCartDescription(locationId)`: local `true`;
  cloud `roleAt(locationId) === 'organizer'`, or household `manager` / `owner` with a role
  at that location (Q5). It is the web copy of 5.1.

### 6.2 The cart's notes panel (Shopping)

`routes/shopping/$vendorId.tsx` passes the cart place to `useNotesPanel` with
`about: aboutOf(vendor, …)` today. The place gets a second about block, the cart's:

- `NotesPlace.about` takes one block or a list (`NoteAboutContent | NoteAboutContent[]`,
  `hooks/useNotesPanel.tsx`). The cart page passes `[vendorAbout, cartAbout]`.
- `cartAbout` is `cartAboutOf(cart, { vendor, location }, t)`, for example
  "Costco at Home". Name the location; never "here" (`locales.test.ts` guards it).
- `hasAboutContent` over every block decides whether a viewer sees the button. The icon
  still fills only for a note (P8).
- The checkout confirm (the dialog in `routes/shopping/$vendorId.tsx` that offers "Clear the
  note") does not change. A test in `$vendorId.checkout.test.tsx` pins that the cart
  description is not in it.

### 6.3 The Notes tab on the vendor page (`TargetNotesList`)

Only for `target.kind === 'vendor'`. **The order is the order of the Shopping notes panel** (owner,
2026-12-15, changed in the review of PR #657): all notes, one per location in list order; one
separator; all cart descriptions, one per location in list order. No separator when one of the two
groups shows nothing. Each location has, after the notes:

- the **cart description** block: the text and links, read only (the `NoteAbout` look),
  headed "About Costco at Home" (as built: its own whole heading, `notes.cartAboutHeading`, section 6.5);
- an **Edit** button when `canEditCartDescription(location.id)`; it opens an editor with
  `DescriptionField` and `LinksField` (entity `cart`), Save and Cancel. Save is off over 1000
  characters or with a broken link, like the vendor Info tab. As built, Save is also off for a link
  with a title and no address, and a line says so. Since the form lock (2026-12-15) the editor is
  locked while a save runs, and a good save always closes it;
- **Add a description** when the location has none and the person may edit.
- **As built:** Edit and Add show only after the server has answered the read of the carts
  (`useCartsOfVendor().answer`), and after a failed read there is no button. If there is
  saved text, it shows the text and no message. If there is none, it says "Could not load the
  description of ...". Detail: the notes as-built doc, *Cart description*.
- An unsaved description draft joins the same draft list (`useUnsavedDrafts`,
  `NoteDraftGuard`, gap G4), so leaving the tab asks first.

Which blocks show: a note block shows when there is a note, or the person may write one, or its
read failed. A description block shows by the same three rules, and only after
the note read of its own location has answered. A note never waits for the carts. The line "No location has a note
for Costco yet." shows only when no block shows.

**A limit to know:** `TargetNotesList` lists `useLocations()`, the switcher list: only
locations where the person has a role. A household manager with no role at a location does
not see that row, so cannot edit that cart there. Decision Q5 makes the server agree.

### 6.4 Backups

- The export writes `description` (`null` for none) and `links` on every cart row, both
  modes (`lib/exportData.ts`, `toShoppingCartInput` in `lib/importData.ts`).
- The import: a cart row with no `description` key (a file from before this feature) keeps
  the stored one on `replace` (the notes PR 5 rule). The local import runs `bulkPut`
  (`importData.ts` ~lines 2686, 2767, 2890, 2962), which REPLACES the whole row, so it must
  merge the stored fields first. A broken link is dropped and counted on the import card,
  as `lib/linkBackup.ts` does for vendors. Cart ids already go through the location remap.

### 6.5 i18n (EN and TW)

New keys (final wording in the PR, both files):

| Key | EN | TW |
|---|---|---|
| `notes.cartAbout` | `{{vendor}} at {{location}}` | `{{location}}的{{vendor}}購物車` (names the list of links) |
| `notes.cartAboutHeading` | `About {{vendor}} at {{location}}` | `關於在{{location}}的{{vendor}}購物車` (the ONE title: panel, tab view, Add row and editor; owner, 2026-12-15, round 3) |
| `settings.notes.addCartDescription` | `Add a description` | `新增說明` |
| `settings.notes.editCartDescription` | `Edit the description of {{vendor}} at {{location}}` | `編輯在{{location}}的{{vendor}}購物車說明` |

**The TW Mandarin format** is the owner's (2026-12-15): "在My Home的Costco購物車便條" for the note, "關於在My Home的Costco購物車" for the description title. The notes got
the same format: `notes.vendor`, `noVendor`, `shelf`, `noShelf`, `recipe`, `noRecipe` and their
`notes.unnamed.*` twins. The empty line of a vendor's tab has its own key,
`settings.notes.noneVendor`, because only a vendor has a cart. The EN texts did not change. The read-only block has its own whole heading,
`notes.cartAboutHeading`, because "關於{{name}}" around the place does not give this sentence.

As built, three more keys under `settings.notes`: `addCartDescriptionFor` (the name of the Add
button, with vendor and location), `cartLoadError` and `linkAddressMissing`. The leave dialog got `notes.unsavedChangesOne`
and `notes.unsavedChangesMany` ("Your changes at {{location}} are not saved. If you leave, they are
lost."), and `NoteDraftGuard` the prop `kind`: with a description draft it uses the title "Unsaved
changes" (`common.unsavedTitle`) and these texts. Notes-only drafts keep the old texts.

## 7. Releases

The web selects `Cart.description`. An old server would refuse the whole `VendorCart` and
`AllCarts` queries, so **the server goes first, in its own release**.

| Release | PRs | What |
|---|---|---|
| 1 | PR 1 (server) | migration, `Cart` fields, `setCartDescription`, the helper, `emptyHouseholdWhere`, imports, MCP |
| 2 | PR 2 (web data), PR 3 (web UI) | types, local writer, documents, hooks, backups; then the panel, the Notes tab, i18n |

Wait until Railway shows release 1 as active before release 2. Details: the plan.

## 8. Owner decisions (were open questions)

The owner answered on 2026-12-14: "Q1: no, Q2: yes, Q3: no, Q4: as your proposal, Q5: no". Every answer agrees with the proposal.

| # | Question | Decision |
|---|---|---|
| Q1 | Does the "No vendor" cart get a description? | **No.** It is not a shop. The mutation's `vendorId: ID!` keeps it out; imports ignore it |
| Q2 | When a person saves a description for a vendor never used at that location, may the save create the cart row? | **Yes.** Otherwise the field cannot be saved until someone opens that cart |
| Q3 | Show the cart description in the Pantry vendor view's notes panel too? | **No**, only on the Shopping cart page (the owner named Shopping). Easy to add later: the same `about` list |
| Q4 | Which link kinds for a cart? | **The vendor's** (website, online shop, store list) plus Custom. A map link is a Custom link titled "Map". No new `map` kind |
| Q5 | May a household manager with NO role at a location edit that location's cart description? | **No**: a manager needs some role there (`viewer` at least). The reads of carts need `viewer`, and the Notes tab lists only locations with a role. So a manager never writes what they cannot see |

**Delete confirm (owner, 2026-12-15).** The delete confirm of a vendor or a location does not name the
cart descriptions, because a description is not an entity of its own.

## 9. Risks and known gaps

| # | Risk or gap | What is done |
|---|---|---|
| R1 | A write that races `deleteVendor` can leave a cart row for a gone vendor (5.3) | decided in task 1.3: a known gap, no lock (`deleteVendor` is not one transaction, so a lock would not close it) |
| R2 | The `Json` filter `links: { equals: [] }` has never run against Postgres here (5.4) | checked by a manual query on the local E2E database in task 1.4; no lasting test |
| R3 | A manager with no location role cannot see that location's row on the Notes tab (6.3) | Q5 |
| R4 | The local import's `bulkPut` replaces whole cart rows (6.4) | plan task 2.4 merges the stored fields first; a test with an old file |
| G1 | The existing address notes stay notes until the owner moves them (C6) | by hand |
| G2 | Two people edit the same description: the second save replaces the first, with no warning. Decision in PR 3: accept this, as for a vendor's description. The server has no `updatedAt` check for it | known gap |
| G4 | In cloud mode, a Notes tab opened offline shows the saved text, but no Edit and no Add. Decision in PR 3: both wait for the server's first answer, because the saved text can be old. If the server answered before the connection was lost, Edit and Add still show; the save then fails with "You are offline. Changes cannot be saved right now." and the draft stays | known gap |
| G5 | An open "Add a description" editor closes without a question when a live update takes away the person's right to edit. They could not save any more. "Add a note" does the same | known gap |
| G6 | After a failed read with saved text, no line says why Edit is missing | known gap |
| G7 | The note editor (`NoteEditor`) loses text typed while its save runs. This is older than PR 3. The description editor keeps it | closed 2026-12-15 by the form lock: both editors are read only while a save runs |
