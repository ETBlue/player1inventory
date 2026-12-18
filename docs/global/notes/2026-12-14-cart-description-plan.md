# Plan: a description and links on each cart

Date: 2026-12-14. Status: ✅ Deployed. PR 1 (server) #651 deployed in release #654 (merge `a954b0267`, 2026-12-14), and Railway
shows it as active, so PRs 2 and 3 may be released when they are ready. PR 2 (web data) #656 is MERGED (`a176c80ac`,
2026-12-15). PR 3 (web UI) #657 is MERGED (`170fa56a2`, 2026-12-15). PRs 2 and 3 were deployed in release #661 (merge `82bccae30`, 2026-12-15). The owner answered Q1–Q5 on 2026-12-14, all as proposed
(design, section 8), so the tasks below stand as written.
Design: [`2026-12-14-cart-description-design.md`](2026-12-14-cart-description-design.md).
Brainstorming log: [`2026-12-14-brainstorming-cart-description.md`](2026-12-14-brainstorming-cart-description.md).

## Releases and PRs

| Release | PR | Branch (suggested) | Contents | Size (code only, about) |
|---|---|---|---|---|
| 1 | 1 | `feature/cart-description-server` | migration, `Cart` fields, the authz helper, `setCartDescription`, `emptyHouseholdWhere`, imports, MCP, link entity `cart` | 500 lines |
| 2 | 2 | `feature/cart-description-web-data` | types, the local writer, documents, hooks, the permission, backups | 450 lines |
| 2 | 3 | `feature/cart-description-web-ui` | the notes panel, the Notes tab, i18n, stories, E2E | 500 lines |

**Order rules.**

- PR 1 merges and **deploys first** (release 1). The web documents select
  `Cart.description`; an old server refuses the whole query. Wait until Railway shows
  release 1 as active, then release 2.
- PR 2 and PR 3 go one after the other (owner rule, one feature PR at a time). PR 3 builds
  on PR 2's hooks.
- No `CLIENT_API_LEVEL` bump (design C12): every change is additive.

**Gate tier.** PR 1 touches `packages/**`, the GraphQL schema and `apps/server/prisma/**`,
so `pnpm gate` runs the FULL gate. PR 2 and PR 3 touch the GraphQL documents and
`apps/web/src/i18n/**`: full gate too. Heavy commands only through the lock (`pnpm gate:*`).
Each PR ends with `pnpm gate`. After PR 1's migration, run
`pnpm --filter server e2e:db:migrate` before cloud E2E.

**Every task brief** asks for the five-section report, "what the plan got wrong", and (for
UI) before and after screenshots in the scratchpad, with full paths.

---

## What the plan got wrong (PR 1, found while building)

- Task 1.1: the link rule tests are in `apps/server/src/lib/linkRules.test.ts`.
- Task 1.2: the named mutation (drop `links: []` from the unsaved cart) stays green. The
  `Cart.links` field resolver already answers `[]`. Design 5.2 gave a wrong reason; fixed.
- Task 1.3: `deleteVendor` is not one transaction, so the "row lock" for R1 would not close
  the race. R1 is a known gap. The first report claimed the upsert can fail with `P2034` or
  `P2002`; it is one `INSERT ... ON CONFLICT`, so that claim was false and is not in the docs.
- Task 1.3: a call with nothing to store on a missing row writes nothing (design 5.3 step 5).
- Task 1.5: the import tests live in `import-cart-location.resolver.test.ts`.
- Task 1.6: `get_carts` does not list a cart for its description or links alone (design 5.7).
- Task 1.2 (the migration): the plan did not name `apps/server/scripts/migrationDeploys.ts`,
  `apps/server/scripts/verify-migration.ts` or `apps/server/prisma/CLAUDE.md` for a new
  migration. The migration was in no deploy group, a `Cart` read in `verify-migration.ts`
  would stop with `P2022`, and there was no check or history entry. Fixed after the final review.
- Task 1.7: root `CLAUDE.md` was cut after the plan was written, so the detail went into the
  as-built docs, with one or two lines in the root file.

## What the plan got wrong (PR 2, found while building)

- Task 2.2: "as the vendor hook does" is wrong. No vendor helper maps the server's link
  reasons to `LinksInvalidError`, so `useShoppingCart.ts` has its own function.
- Task 2.2 did not name `lib/deserialization.ts`. `deserializeCart` must turn the server's
  `description: null` and the link fields into the local shape.
- Task 2.4 did not name `lib/linkBackup.ts` (the count of dropped links) and
  `lib/descriptionBackup.ts` (the length check).
- Task 2.4 missed that a cloud `replace` skipped every stored cart: the carts went to
  `bulkCreateShoppingCarts`. They now go to `bulkUpsertShoppingCarts`.
- Task 2.4 listed four `bulkPut`s to merge. `clear` needs no merge, because its table is empty.
- No task named the cloud cache saved on the device (`apollo/cloudCache.ts`). Its old cart rows
  have neither field, so the new queries found no carts in it.

## What the plan got wrong (PR 3, found while building)

- Task 3.3 (i18n) came after 3.1 and 3.2, but those tasks need the keys first. It was folded into
  them: each key landed with the code that uses it.
- Design 6.5 lists three `settings.notes.*` keys. Six were needed: also `addCartDescriptionFor` (the
  name of the Add button), `cartLoadError` and `linkAddressMissing`. Two `notes.unsavedChanges*` keys were added too.
- Design 6.3 heads the block "Costco at Home". It reads "About Costco at Home": it is the existing
  `NoteAbout` heading with the name "Costco at Home". Decision: keep that heading, because the
  design asks for "the `NoteAbout` look".
- The leave dialog said "Your note at My Home is not saved" also for a description. A new prop
  `kind` on `NoteDraftGuard` and the "Unsaved changes" texts fixed it. Decision: when any unsaved draft is a
  description, the dialog says "Unsaved changes"; drafts that are only notes keep the old text. Not in
  the plan.
- `isLoading` of `useCartsOfVendor` cannot tell whether the server answered. A new field `answer`
  was needed, and its first rule was wrong: after a failed first read, a cache write by another
  answer gave `ready` with no error. The `useLocations` rule moved into the shared hook
  `useServerAnswered`.
- `LinksField` and `LinkList` did not accept the entity `cart`. `hasVendorKinds` in `lib/linkField.ts`
  now decides.
- The name guard `catalogNameReads.guard.test.ts` counts `.name` reads: the allowed count changed
  for `routes/shopping/$vendorId.tsx` (1 to 2) and `TargetNotesList.tsx` (3 to 2, and 3 again after the owner's review).
- The owner's review of PR #657 (2026-12-15) changed two things of design 6.3 and 6.5: the order on the
  vendor's Notes tab (all notes, one line, all descriptions; it was a note and a description per
  location), and the TW Mandarin texts ("在My Home的Costco購物車說明", also for the notes).
- The old `NoNote` story used a manager who is a viewer. Such a person may now add a description, so
  the empty line no longer showed. The story uses a `member`.
- The plan had no task for the screenshots and the E2E spec. Decision: they became task 3.5, after the UI
  tasks and before the docs task. The spec is in the
  cloud list (`CLOUD_SPECS`), not in the Neon list.

## PR 1: server (release 1)

### Task 1.1 The link entity `cart`

Files: `packages/types/src/links.ts` (+ its test).

- Add `'cart'` to `LinkEntity`; `LINK_KINDS.cart = VENDOR_LINK_KINDS`;
  `LINK_KIND_REQUIRED.cart = true`.
- Test: `checkLinks(list, { entity: 'cart' })` refuses a link with no kind and a kind of the
  item list (`wikidata`).
- Mutation check: set `LINK_KIND_REQUIRED.cart = false` → the "no kind" test goes red.

### Task 1.2 Migration and the `Cart` type

Files: `apps/server/prisma/schema.prisma`, a new migration folder (the next free date after
`20261219000000`, name `add_cart_description`), `schema/cart.graphql`,
`resolvers/cart.resolver.ts`.

- `model Cart`: `description String?`, `links Json @default("[]")`, each with a comment
  pointing at the design.
- The SQL of design 5.2, made with `prisma migrate diff` (no database needed), plus a
  header comment as in `20261214000000_add_links`.
- `type Cart`: `description: String`, `links: [Link!]!`. The `links` field resolver reads
  through `storedLinksOf` as `Vendor.links` does (check `vendor.resolver.ts` for the field
  resolver and copy it).
- `vendorCart`'s unsaved cart for a viewer returns `description: null, links: []`.
- Tests (`cart.resolver.test.ts`): a viewer's unsaved cart has `links: []`.
- Mutation check: drop `links: []` from the unsaved cart → the test goes red.
- `cartFake` (`apps/server/src/test/`) stores and returns the two new fields.

### Task 1.3 The helper and `setCartDescription`

Files: `lib/authz.ts` (+ `authz.test.ts`), `schema/cart.graphql`, `resolvers/cart.resolver.ts`
(+ a new `cart-description.resolver.test.ts`), `resolvers/live-publish.guard.test.ts`,
`resolvers/cart-live-publish.resolver.test.ts`.

- `requireLocationOrganizerOrManager(ctx, locationId, householdId, db = prisma)` (design
  5.1).
- `setCartDescription(locationId: ID!, vendorId: ID!, description: String, links: [LinkInput!]): Cart!`
  with the seven steps of design 5.3.
- **Decide R1 (the race with `deleteVendor`).** Measure first: read `deleteVendor`'s
  transaction (`vendor.resolver.ts` ~line 166) and see in which order it deletes the
  vendor and its carts. If a row lock on the vendor (`SELECT … FOR SHARE` through
  `$queryRaw` inside the write's transaction) closes it, do it and test it with the fake's
  transaction; else write it as a known gap in the PR and in design section 9.
- Guard: `setCartDescription: { kinds: ['CART'] }`.
- Tests, each with a fixture that can tell the cases apart:

| Test | Fixture | Mutation check (must go red) |
|---|---|---|
| organizer writes; the row is created when missing | no cart row for (Home, Costco) | remove the `create` branch (use `update`) |
| household manager with a `viewer` role writes (Q5) | manager, viewer at Home | drop the household role read from the helper |
| household manager with NO role at the location is FORBIDDEN (Q5) | manager, no `LocationMember` row | drop the "counted role" condition |
| participant is FORBIDDEN; viewer is FORBIDDEN | a participant and a viewer at Home, both household members | let `participant` pass |
| a location of the caller's other household is FORBIDDEN | the caller in two households | remove `requireLocationInHousehold` |
| another household's vendor is FORBIDDEN; a missing vendor is `BAD_USER_INPUT` | two households | remove `requireCatalogIds` |
| absent keeps, blank clears, `[]` clears links, over 1000 is `TEXT_TOO_LONG`, a link with no kind is `LINK_KIND_INVALID` | a stored description and two links | spread the raw input instead of `descriptionForWrite` |
| `lastPurchasedAt` and the cart items stay | a cart with items and a time | write `data` with `lastPurchasedAt: null` |
| publishes `CART` once at the location after the write; publishes nothing when nothing changed | the same text sent twice | publish always |

### Task 1.4 `emptyHouseholdWhere`

Files: `lib/invite.ts`, `src/test/householdFake.ts` (the `where` keys), `invite-join.resolver.test.ts`.

- `carts: { every: { items: { none: {} }, description: null, links: { equals: [] } } }`.
- The fake learns the two keys (it throws on an unknown key, so the old tests fail first).
- Tests: a household whose only data is a cart description (on a cart of a vendor id no row
  holds, as an import can bring) is NOT deleted on join; the same with only links.
- Mutation checks: drop `description: null` → the first test red; drop the `links` key → the
  second red.
- **Trap (design R2):** check the `Json` filter against real SQL. Run the join path in cloud
  E2E (`e2e/tests/household-invites.spec.ts`, or a new test there that writes a cart
  description before the join), or query the local E2E database by hand. Say which in the PR.

### Task 1.5 Imports

Files: `schema/import.graphql` (`ShoppingCartInput`), `resolvers/import.resolver.ts`
(`bulkCreateShoppingCarts` ~line 1754, `bulkUpsertShoppingCarts` ~line 2358),
`import-descriptions.resolver.test.ts`, `import-cart-location.resolver.test.ts`.

- Design 5.6. `update` in the upsert spreads only the keys the input has.
- Tests: create keeps the text and drops a broken link; upsert with no `description` keeps
  the stored one; upsert with `description: ""` clears it; over 1000 refuses the batch; a
  `…:no-vendor` cart's description is ignored.
- Mutation checks: pass `forImport: false` → the broken-link test red; spread
  `description: null` when absent → the "keeps" test red.

### Task 1.6 MCP

Files: `lib/mcp/documents.ts`, `lib/mcp/tools/getCarts.ts`, `getShoppingNeeds.ts` (+ tests),
`lib/mcp/server.ts` (+ `server.test.ts`).

- Design 5.7. `readOnly.test.ts` validates the new selections.
- Tests: `get_carts` gives a cart's `description` and `links` (no `title` key on a link
  without one); `get_shopping_needs` with `vendorId` gives `cartDescription`, `cartLinks`;
  `server.test.ts` checks the new sentence.
- Mutation check: drop `description` from the `get_carts` mapping → red.

### Task 1.7 Docs

- Root `CLAUDE.md`: *Catalog names (cloud)* › Descriptions and Links name `Cart`; *Notes
  (cloud)* gets one line on the cart description and `setCartDescription`;
  *Authorization* lists the new helper; the `emptyHouseholdWhere` paragraph names the two
  cart keys; *MCP* names the new text.
- `docs/global/permissions/2026-12-06-households-as-built.md`, first table: the new helper.
- This plan: PR 1 status. `docs/INDEX.md`: status.

### PR 1 E2E (by path, through the lock)

`local` is not touched by PR 1. `cloud`:

```bash
pnpm gate:e2e e2e/tests/shared-cart.spec.ts e2e/tests/cart-id-cross-user-leak.spec.ts \
  e2e/tests/live-cart.spec.ts e2e/tests/mcp-shopping-api.spec.ts e2e/tests/links-api.spec.ts \
  e2e/tests/household-invites.spec.ts e2e/tests/settings/import-export-cloud.spec.ts \
  e2e/tests/settings/import-households.spec.ts --project=cloud
```

Add API tests for `setCartDescription` to `e2e/tests/links-api.spec.ts` (an organizer
writes, a participant gets `FORBIDDEN`, the value reads back through `allCarts`). That
file is in the cloud list; check with the `awk` command of root `CLAUDE.md`.

---

## PR 2: web data (release 2)

### Task 2.1 Types and the local writer

Files: `packages/types/src/index.ts` (`ShoppingCart`), `apps/web/src/db/operations.ts`
(+ a new `operations.cartDescription.test.ts`), `apps/web/src/db/CLAUDE.md`.

- `ShoppingCart`: `description?: string`, `links?: Link[]`.
- `setCartDescription(locationId, vendorId, { description, links })` (design 6.1). No
  Dexie version.
- Tests: creates a missing row; absent keeps; blank deletes the key; `[]` clears; over 1000
  throws `TextTooLongError` and writes nothing; a missing vendor throws; `checkout` and
  `bootstrapCarts` after a write keep the description.
- Mutation checks: make `checkout` `put` the row instead of `update` → the checkout test
  red; drop the `create` path → the first test red.
- `db/CLAUDE.md`: one line under *v25* or a new short section: cart rows may have
  `description` and `links`, not indexed, no version.

### Task 2.2 Documents and hooks

Files: `apollo/operations/shopping.graphql` (`VendorCart`, `AllCarts`, new
`SetCartDescription`), `apollo/operations/export.graphql` (`ShoppingCarts`),
`apollo/operations/import.graphql` (the two cart imports return the fields),
`hooks/useShoppingCart.ts` (+ tests), `hooks/CLAUDE.md`.

- Every new selection is `description links { url kind title }`
  (`linkSelections.test.ts`).
- `useSetCartDescription()`: both modes; cloud refetches `VendorCart` and `AllCarts`; local
  invalidates the cart query keys. Rejects with `TextTooLongError` / `LinksInvalidError` in
  both (map the server's `extensions.reason`, as the vendor hook does).
- A read for the Notes tab: `useCartsOfVendor(vendorId)` (name it in the PR) that gives
  one cart per location from `AllCarts` (cloud) or `db.shoppingCarts` (local).
- Tests: both modes, a refusal in each, the read in each.
- **Trap:** grep the test files for untyped `MockedProvider` mocks of `VendorCart` and
  `AllCarts`: the test type-check does not catch a missing `description` in them.

### Task 2.3 The permission

Files: `hooks/usePermissions.ts` (+ test).

- `canEditCartDescription(locationId)` (design 6.1).
- Tests (cloud): organizer yes; participant no; manager with a viewer role yes; manager with
  no role no (Q5); local yes.
- Mutation check: drop the household role branch → the manager test red.

### Task 2.4 Backups

Files: `lib/exportData.ts`, `lib/importData.ts` (`toShoppingCartInput`, the local cart
`bulkPut`s ~lines 2686, 2767, 2890, 2962), the import card count (`ImportCard`), tests.

- Design 6.4. The local import merges the stored `description` and `links` into a row
  whose file has no such key, before `bulkPut`.
- Tests: a round trip keeps both fields (both modes); an OLD file (no keys) on `replace`
  keeps the stored description (local and cloud); a broken link is dropped and counted.
- Mutation check: remove the merge → the old-file test red.

### PR 2 E2E

```bash
pnpm gate:e2e e2e/tests/shopping.spec.ts e2e/tests/settings/import-export-local.spec.ts --project=local
pnpm gate:e2e e2e/tests/shopping.spec.ts e2e/tests/shared-cart.spec.ts \
  e2e/tests/settings/import-export-cloud.spec.ts e2e/tests/settings/import-strategies.spec.ts --project=cloud
```

Check each file's project with the cloud list first (`import-export-local.spec.ts` is not
in it).

---

## PR 3: web UI (release 2)

**What PR 2 left for PR 3 to know** (from its final review):

- `useCartsOfVendor` gives `data: []` while it loads, on an error and when there is no cart.
  Check `isLoading` and `isError` before you show "Add a description".
- Right after an app update, a cart that HAS a description can read as `null` until the server
  answers (the defaults in `apollo/cloudCache.ts`). Do not start the editor's draft before the
  first server answer. Otherwise a person can write over a text they never saw.
- Send only the field that changed. Local mode keeps a link with a kind this app does not know,
  but the cloud server refuses it, and then the whole save fails.
- Cloud rows are new objects on every render. Do not put a cart or its `links` in an effect
  dependency that resets the draft.
- Call `useSetCartDescription` once per row: `isPending` belongs to one hook call.

### Task 3.1 The cart's notes panel

Files: `hooks/useNotesPanel.tsx`, `lib/noteAbout.ts`, `components/notes/NotesPanel`
(and `NoteAbout` if it must render a list), `routes/shopping/$vendorId.tsx`, tests and
stories.

- Design 6.2: `about` takes a list; the cart page passes `[vendorAbout, cartAbout]`.
- Tests: the panel shows the vendor's description, then the cart's, in that order; a viewer
  sees the button when only the cart has a description; the icon is not filled by it; the
  checkout confirm does not show it (`$vendorId.checkout.test.tsx`).
- Mutation checks: drop `cartAbout` from the list → red; count the cart about in the
  "filled" rule → the icon test red.

### Task 3.2 The Notes tab rows

Files: `components/notes/TargetNotesList/` (+ `.test.tsx`, stories), and a small new
component for the editor if the row grows (for example `CartDescriptionEditor`, with its own
story and smoke test).

- Design 6.3. Uses `DescriptionField` and `LinksField` (entity `cart`) from
  `components/shared/`; no new package.
- Tests: an organizer edits and saves; a participant sees the text and no Edit; a row with
  only a cart description shows for a viewer; an unsaved draft asks before leaving the tab;
  each row reads ITS location's cart (a fixture with two locations and different texts).
- Mutation checks: read the active location's cart instead of the row's → the two-location
  test red; skip the draft report → the guard test red.

### Task 3.3 i18n

Files: `i18n/locales/en.json`, `tw.json`.

- The keys of design 6.5. `locales.test.ts` (no "here") stays green.

### Task 3.4 Docs

- `apps/web/src/routes/CLAUDE.md` (*Notes on Pantry, Shopping and Cooking*), and
  `apps/web/src/routes/settings/CLAUDE.md` (*The Notes tab*).
- Design guide, *Patterns › Notes* (`apps/design/`): one paragraph on the cart description.
- Root `CLAUDE.md`, *Notes (cloud)*: one line for the web.
- This plan and `docs/INDEX.md`: status.

### PR 3 E2E

A new spec, `e2e/tests/cart-description.spec.ts` (add it to the cloud list): an organizer
writes a description and a Custom "Map" link on the vendor's Notes tab; it shows in the
cart's notes panel on Shopping; checkout does not show or clear it (read back from the
backend with `expect.poll`).

```bash
pnpm gate:e2e e2e/tests/cart-description.spec.ts e2e/tests/notes.spec.ts \
  e2e/tests/settings/notes-tabs.spec.ts e2e/tests/shopping.spec.ts e2e/tests/a11y.spec.ts --project=local
pnpm gate:e2e e2e/tests/cart-description.spec.ts e2e/tests/notes.spec.ts \
  e2e/tests/settings/notes-tabs.spec.ts e2e/tests/shopping.spec.ts --project=cloud
```

Screenshots: phone width (390 px), EN and TW, of the cart's notes panel and the vendor Notes
tab, before and after.
