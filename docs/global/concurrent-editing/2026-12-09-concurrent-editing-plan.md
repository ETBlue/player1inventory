# Editing together (concurrent editing) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief must pass down the plain-English rule and the report shape of the root `CLAUDE.md`
> (*Pull Requests and Agent Reports*), including **What the plan got wrong**, and the rule
> that heavy commands run only through `pnpm gate:*`.

**Goal:** On every Settings edit page in cloud mode: show who else is editing the same
thing, refuse a save that would erase a change the person has not seen, and show the other
person's saved value next to the draft (owner request, 2026-12-09).

**Architecture:** Each of 11 update mutations takes an optional `base` (the values the form
started from, for the fields it sends). The resolver locks the row, compares, and refuses
with `BAD_USER_INPUT`, `reason: ROW_CHANGED`, `fields: [...]`. No migration. Presence is a
new subscription, `editors(target, editing)`, on the existing socket, backed by an
in-memory registry; its lifetime is the presence. The web gets one hook for the draft of a
form (`useEditBase`) and one for presence (`useEditingPresence`).

**Tech stack:** Express 5, Apollo Server 4, `graphql-ws`, `ws`, Prisma 6 (Postgres); React
19, Apollo Client, TanStack Query; Vitest, React Testing Library, Storybook, Playwright,
Astro/Starlight (design guide).

Design: [`2026-12-09-concurrent-editing-design.md`](2026-12-09-concurrent-editing-design.md)
(decision ids C1–C9, U1–U12, P1–P12; audit ids D1–D12, I1–I6, N1; questions Q1–Q14).
Brainstorming log: [`2026-12-09-brainstorming-concurrent-editing.md`](2026-12-09-brainstorming-concurrent-editing.md).
Branch of the design and this plan: `feature/concurrent-editing`, rebased on `develop` at `2c056e6d`.

**The owner answered Q1–Q12 on 2026-12-09** (design section 16.1): all as recommended,
except Q6 (four list tabs get a Save, PR 5c; the Vendor › Items tap becomes a one-row write,
`setItemVendor`, task 2.9 and PR 5b) and Q10 (later, with the todos written down: *Later*
below and issue #575). Q13 and Q14 (design 16.2) are open; the plan follows their
recommendations. If Q13 is answered "one-row tap for both", PR 5c drops Tag › Items and PR 2
adds `setItemTag` like task 2.9.

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| R1 server | 1 check, catalog and places | `feature/concurrent-1-check-catalog` | `origin/develop` | the design PR merged, owner answers | ~800 | 🔲 |
| R1 | 2 check, item | `feature/concurrent-2-check-items` | after PR 1 | PR 1 (`editCheck.ts`, comparers) | ~700 | 🔲 |
| R1 | 3 presence, server | `feature/concurrent-3-presence-server` | after PR 1 (may go before 2) | PR 1 (the `saved` call sites) | ~800 | 🔲 |
| R2 web | 4 web base | `feature/concurrent-4-web-base` | after R1 is ACTIVE on Railway | R1 deployed | ~800 | 🔲 |
| R2 | 5a draft forms | `feature/concurrent-5a-draft-forms` | after PR 4 | PR 4 | ~700 | 🔲 |
| R2 | 5b vendor tap and tag drag | `feature/concurrent-5b-vendor-tap` | after PR 4 (5a, 5b, 5c may go in any order) | PR 4 | ~250 | 🔲 |
| R2 | 5c list tabs with Save | `feature/concurrent-5c-list-tabs-save` | after PR 4 | PR 4 | ~800 | 🔲 |
| R2 | 6 item page | `feature/concurrent-6-item-page` | after PR 4 | PR 4 | ~700 | 🔲 |
| R2 | 7 presence, web, design guide, audit | `feature/concurrent-7-presence-web` | after 5a, 5b, 5c, 6 | PR 3 deployed, PRs 4–6; N1 needs PR #570 merged | ~800 | 🔲 |

Sizes count changed lines of code, not tests, stories or docs. A PR that grows past its
target is split at a task boundary, and the PR says so.

**Deploy order (server first, root `CLAUDE.md`, *Workflow*):**

1. R1 (PRs 1–3) merges to `main`. Check that Railway started a deploy of that commit
   (release #403 did not) and that it is ACTIVE. R1 has no migration.
2. Only then R2 (PRs 4–7) merges to `main`. A web bundle that sends `base` to a server
   without the argument fails GraphQL validation for the whole mutation, so every save
   would fail.

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/` (root
`CLAUDE.md`, *Workflow*): check the base with `git log --oneline -1`; copy both `.env` files
if the worktree was made by hand.

---

## How to use this plan

### Every task follows TDD

1. Write the test named in the task. Run it **alone** (`pnpm --filter server exec vitest run
   <file>` or `pnpm --filter web exec vitest run <file>`). It must fail **for the reason the
   task names**.
2. Make the change. 3. Run the test; it must pass.
4. **Mutation check** (root `CLAUDE.md`, *Proving a Test Works*): make the named mutation in
   the SOURCE, run the test, see it go red, restore. Copy the green file aside first; never
   restore with `git checkout -- <file>` while the branch has uncommitted work. Report each
   mutation and its red in the PR.
5. Commit (code + tests + stories in one commit, scope `concurrent-editing`, for example
   `feat(concurrent-editing): …`). After the commit, check with `git show <sha> -- <file> |
   grep '<the line>'` that `lint-staged` did not undo a line.

### The gate

Each PR ends with **`pnpm gate`** from the worktree root. Heavy commands run only through
the lock (`pnpm gate:test`, `gate:build`, `gate:storybook`, `gate:typecheck`,
`gate:e2e <files> --project=<p>`). Measure your own baseline first; never subtract a count
from a doc. PRs 1, 3 and 4 touch `packages/**` or the GraphQL schema or documents, so they
run the FULL gate.

### E2E, per PR

By path, one project per invocation. R1 PRs: the cloud specs that save the touched rows
(`e2e/tests/settings/vendors.spec.ts`, `recipes.spec.ts`, `shelves.spec.ts`, `tags.spec.ts`,
`locations.spec.ts`, `item-management.spec.ts`, `item-relations-save.spec.ts`,
`descriptions.spec.ts`, `live-cart.spec.ts`, `live-pantry.spec.ts`) in `cloud`, to prove
that a save WITHOUT `base` still works and the socket ping breaks nothing. R2 PRs: the same
plus `concurrent-editing.spec.ts` (from PR 5a on) and `a11y.spec.ts` in `local`.

---

## PR 1 — check, catalog and places (server)

Design 5.1 to 5.5. Mutations: `renameHousehold`, `updateLocation`, `updateVendor`,
`updateRecipe`, `updateShelf`, `updateTag`, `updateTagType`.

- [ ] **1.1 Comparers.** `packages/types/src/editCompare.ts` (+ export from the package
  index): one comparer per field kind of design 5.2, and `normalizeFilterConfig` if no
  shared one exists (look in `apps/web/src/lib/` and `apps/server/src/resolvers/shelf.resolver.ts`
  first; move, do not copy). Test `editCompare.test.ts`: every row of 5.2, equal and not
  equal. Mutation: make the id-set comparer order-sensitive → the "order ignored" test is
  red; make the name-map comparer skip trimming → the "trailing space" test is red.
- [ ] **1.2 Helper.** `apps/server/src/lib/editCheck.ts`: `lockEditRow(tx, model, id)`
  (`SELECT id FROM "<Model>" WHERE id = $1 FOR UPDATE`; the model name from a fixed map, never
  from input) and `requireUnchanged(stored, base, sent, comparers)` (design 5.4). Test
  `editCheck.test.ts`: no base passes; a stale sent field throws `ROW_CHANGED` with
  `extensions.fields`; a base key that is not sent is still checked; C5 same value passes;
  several fields are all listed. Mutations: return early always → red; drop the C5 branch →
  red.
- [ ] **1.3 Fakes record the lock.** `ownedRowFake`, `householdFake` (and the location rows
  it models): a `$queryRaw` that records `{ lock: <model>, id }` in the same call log as
  their reads and writes, and throws on SQL it does not know. Test in each fake's own test
  file. Write it to model the constraint, not the happy path (root `CLAUDE.md`).
- [ ] **1.4 Schema.** Base inputs and optional arguments (design 5.3) in
  `schema/household.graphql`, `location.graphql`, `vendor.graphql`, `recipe.graphql`,
  `shelf.graphql`, `tag.graphql`. Only additions. `pnpm codegen`; check the generated file
  (`grep -c VendorBaseInput apps/server/src/generated/graphql.ts`).
- [ ] **1.5 Resolvers.** The seven resolvers follow design 5.5: role, input checks, then one
  transaction with `lockEditRow`, `findFirst` through `tx`, `requireUnchanged`, the write
  through `tx`. `renameHousehold` keeps `lockHouseholdOrForbid` as its lock (C9). `updateRecipe`
  compares `items` as pairs; `updateShelf` compares `itemIds` in order. Publishing stays after
  the commit. Test `resolvers/edit-check.resolver.test.ts`, one `describe` per mutation (design
  10.1 table). Mutations, each must go red: remove `requireUnchanged` in `updateVendor`;
  compare before `lockEditRow` (the order test); publish inside the transaction (the "refusal
  publishes nothing" test, through `catalog-live-publish.resolver.test.ts`); in
  `renameHousehold`, read the role before the lock (the existing lock-order test).
- [ ] **1.6 C6 order.** In the same test file: a household `member` with a stale base gets
  `FORBIDDEN`; a too-long description with a stale base gets `TEXT_TOO_LONG`. Mutation: move
  the check before the role → red.
- [ ] **1.7 Guard.** `resolvers/editBase.guard.test.ts` (shape of `live-publish.guard.test.ts`):
  every `Mutation` field named `update*`, `rename*`, `set*` or `apply*` is in `takesBase` or
  `noBase` with a reason. Fill `takesBase` with the 7 of this PR; the 4 of PR 2 go in
  `noBase` with the reason "PR 2" for now. Mutation: delete one entry → red with its name.
- [ ] **1.8 Real lock proof.** `assertEditLock` in `apps/server/scripts/verify-migration.ts`
  next to `assertHouseholdLock`: the second `lockEditRow` on the same vendor WAITS for the
  first transaction to commit. Run `pnpm --filter server verify:migration` on the local E2E
  database only (never a remote one without the owner's yes).
- [ ] **1.9 Docs.** Root `CLAUDE.md`: a short *Editing together (cloud)* section (the helper,
  the lock order addition C9, "a new update mutation goes in the guard"). MCP: re-run
  `lib/mcp/readOnly.test.ts` and say in the PR that nothing changed (design 5.9).

## PR 2 — check, item (server)

Mutations: `updateItem`, `applyUnitSwitch`, `upsertItemStock`, `setItemRecipes`. Locks in
`bulkUpdateItems` and `applyShelfFilterPicks`.

- [ ] **2.1 Schema.** `ItemBaseInput`, `ItemStockBaseInput` (with `exists`), `ApplyUnitSwitchInput.base`,
  `setItemRecipes(baseRecipeIds:)` in `item.graphql`, `itemStock.graphql`, `recipe.graphql`.
- [ ] **2.2 `updateItem`.** Lock the item, compare every base key (tag and vendor ids as
  sets, through the `ItemTag` / `ItemVendor` rows read in `tx`). Keep `itemDescriptionForWrite`
  and the `note` mirror: the base key is `description` only. Test block in
  `edit-check.resolver.test.ts`. Mutation: compare `tagIds` in order → the "same tags, other
  order" test is red.
- [ ] **2.3 `upsertItemStock`.** The existing `FOR UPDATE` is the lock. `exists: false` and
  a stored row → `ROW_CHANGED`. `exists: false` and no row → `create` (not `upsert`); a
  `P2002` → `ROW_CHANGED` (design 13, the notes trap). Test with `stockFake`. Mutation: use
  `upsert` → the "two first writes" test is red.
- [ ] **2.4 `applyUnitSwitch`.** Lock the item first, then the stock rows as today. Compare
  the item fields only (known gap G4).
- [ ] **2.5 `setItemRecipes`.** Lock the item, then its recipes sorted by id (C9). Compare
  the set of recipes that held the item.
- [ ] **2.6 Locks in the unchecked writers.** `bulkUpdateItems`: lock its items sorted by id
  BEFORE its existing `ItemStock` lock. `applyShelfFilterPicks`: lock the item. No `base`.
  Test: the call log shows the item locks first. Mutation: lock stock rows first → red.
- [ ] **2.7 Guard.** Move the 4 from `noBase` to `takesBase`.
- [ ] **2.9 `setItemVendor`** (design 5.3a, owner answer Q6). `item.graphql`: the new
  mutation. `item.resolver.ts`: role, `requireOwnRowOrUnclaimed`, `requireCatalogIds`, then one
  transaction with `lockEditRow(tx, 'item', itemId)` and `createMany({ skipDuplicates: true })`
  or `deleteMany({ where: { itemId, vendorId } })`; publish `CATALOG` only when the count is
  above 0, after the commit. Guards: `live-publish.guard.test.ts` (`publishes`, `['CATALOG']`;
  measure the new counts) and `editBase.guard.test.ts` (`noBase`, "one-row write"). The fake
  for `ItemVendor` must honour `skipDuplicates` and the `(itemId, vendorId)` key (raise
  `P2002` without it). Tests: assign keeps every other vendor of the item; unassign removes only
  this one; the same call twice changes nothing and publishes once; a member gets `FORBIDDEN`;
  another household's vendor gets `FORBIDDEN`. Mutations: replace `createMany` with the old
  `deleteMany` + `createMany` of the whole list → the "keeps every other vendor" test is red;
  publish when the count is 0 → red.
- [ ] **2.8 Docs.** `apps/server/prisma/CLAUDE.md` needs nothing (no migration). Update the
  root `CLAUDE.md` section from 1.9 with the lock order of 2.6.

## PR 3 — presence, server

Design 5.7 (P1–P12).

- [ ] **3.1 Targets.** `packages/types/src/editTargets.ts`: `editTargetKey`, `parseEditTarget`
  (design P4), with the note target built from `noteTargetKey`. Test both ways, and every
  bad string (`vendor:`, `vendor:a:b`, `note:x`, 201 characters).
- [ ] **3.2 Registry.** `apps/server/src/lib/presence.ts`: `join`, `setEditing`, `leave`,
  `saved`, `listFor` (one entry per person, `isMe`), a per-key debounce of 500 ms, the limits of
  P10, and a test-only `createPresence()` like `createLiveEvents()`. Test `presence.test.ts`,
  including 1,000 join/leave cycles leave the map empty (RK6). Mutation: skip the delete of an
  empty key → that test is red.
- [ ] **3.3 Schema and resolver.** `schema/live.graphql`: `Editor`, `EditorSave`,
  `EditorsUpdate`, `Subscription.editors(target: String!, editing: Boolean!)`.
  `resolvers/editors.resolver.ts`: parse the target, find the row's household ON THE SERVER,
  check watch and announce (design 5.7 table), register, yield the current list at once and on
  each change, leave in the iterator's `return()` and `finally`. Each delivery re-checks the
  watch role with a fresh context (P6). Test `editors.resolver.test.ts`: every row of the role
  table; a row of another household → `FORBIDDEN`; announce without the role → registered as
  watching; a role removed → nothing more delivered. Mutations: skip the re-check → red; take
  the household from the client → the cross-household test is red.
- [ ] **3.4 The `saved` signal.** Each of the 11 checked mutations calls `presence.saved`
  AFTER the commit, next to its publish. Test: one signal per save; none after `ROW_CHANGED`.
- [ ] **3.5 Socket ping.** `lib/wsServer.ts`: every 30 s, `socket.ping()`; a socket that has
  not answered since the last ping is `terminate()`d; the timer is cleared on close and in
  `dispose`. Test in `wsServer.test.ts` with fake timers. Mutation: never terminate → red.
- [ ] **3.6 Docs.** `docs/global/permissions/2026-12-06-live-updates-as-built.md`: a
  *Presence* section (not a kind; one process only; the ping). Root `CLAUDE.md`: add presence
  to the "one process only" list under *Live updates* and *MCP*. Server E2E smoke: the
  `live-*.spec.ts` files in `cloud`.

## PR 4 — web base

Only after R1 is ACTIVE on Railway.

- [ ] **4.1 Documents.** `apps/web/src/apollo/operations/*.graphql`: the 11 mutations take
  `$base`. `pnpm codegen` (all-or-nothing; check the output file).
- [ ] **4.2 Hooks pass `base`.** The 11 hooks of design 4.1 take an optional `base` and send
  it in cloud mode only. Each maps `ROW_CHANGED` to `RowChangedError(fields)` (in
  `@/types`, next to `NoteChangedError`). Tests in each hook's cloud test file
  (`MockedProvider` mocks must match the new variables exactly).
- [ ] **4.3 `useEditBase`.** `hooks/useEditBase.ts` (design U1–U7): per field `draft`, `base`,
  `stored`, `changed`, `conflict`, `setDraft`, `useTheirs`, plus `patch()` (only changed fields
  and their base, Q5), `onRefused(fields)` and `onSaved(sent)`. The comparers come from
  `@p1i/types`. Rebuild `useDescriptionDraft` on it and keep its tests green. Test
  `useEditBase.test.ts`: follow while clean; keep while dirty; conflict on a new stored value;
  a live update does not move base (U7); `onRefused` moves base only for the named fields; Use
  theirs. Mutation: move base on every new stored value → the U7 test is red.
- [ ] **4.4 Components.** `components/shared/FieldChangedHint/` (design U5, the list form
  with + and −), `components/shared/EditConflictAlert/` (U6). Stories with several states,
  `.stories.test.tsx` smoke tests asserting the text and the button name.
- [ ] **4.5 i18n.** The keys of design section 8 in `en.json` and `tw.json` (the parity test).
- [ ] **4.6 Web guard.** `lib/editBase.guard.test.ts` (shape of `catalogNameReads.guard.test.ts`):
  every caller of the 11 hooks outside tests passes `base`, or is listed with a reason (for
  example the quick edit dialog, Q10). Starts with every caller listed as "PR 5a/5b/5c/6".

## PR 5a — draft forms

D1, D2, D8–D12. For each page: the form reads through `useEditBase`; Save sends `patch()`;
`RowChangedError` → `onRefused` + `EditConflictAlert`; each field shows `FieldChangedHint`;
`NOT_FOUND` → `editing.deleted` (U9).

- [ ] **5a.1** `VendorInfoForm` (drop its own `saved` map). Test in
  `vendors/$id.test.tsx`: a cloud refusal keeps the draft and shows the alert; the second Save
  sends the new base; a live refetch on a clean field follows.
- [ ] **5a.2** `RecipeInfoForm`. **5a.3** `TagInfoForm` (type and parent baselines move to
  the hook). **5a.4** the shelf Info tab (`savedNames` goes). **5a.5** `TagTypeInfoForm` /
  `EditTagTypeDialog`. **5a.6** the location page (its own description draft goes).
  **5a.7** `HouseholdNameCard` (never key it on a stored value, design 13).
- [ ] **5a.8** The unsaved-changes dialog: a refusal from its Save keeps the dialog open
  and shows the alert (U10). Extend `unsavedDialogSave.cloud.test.tsx`.
- [ ] **5a.9** E2E `e2e/tests/concurrent-editing.spec.ts`, tests 3, 4, 5 of design 10.2 on a
  vendor (cloud only; add to `CLOUD_SPECS` and to the `local` project's `testIgnore`).
  Mutations for the PR: send no base from `VendorInfoForm` → test 3 is red; move base on a
  live update → test 3 is red (the second Save is not needed).
- [ ] **5a.10** Update `apps/web/src/routes/settings/CLAUDE.md` (*Descriptions* known gap
  closed; a new *Editing together* section) and `hooks/CLAUDE.md`.

## PR 5b — vendor tap and tag drag

I1 (design 5.3a) and I6 (design U8). These two stay one press = one save.

- [ ] **5b.1 `useSetItemVendor`** (`hooks/useVendors.ts` or `useItems.ts`, next to the other
  item hooks): cloud sends `setItemVendor(itemId, vendorId, assigned)`; local changes the one
  item's `vendorIds` in one Dexie `rw` transaction. Tests in both modes.
- [ ] **5b.2 Vendor › Items** (`routes/settings/household/vendors/$id/items.tsx`,
  `handleToggle`): send `assigned` (the state the person wants), never the item's whole list.
  Test: the mutation gets `assigned`, not `vendorIds`. E2E test 6b of design 10.2. Mutation:
  send the old `updateItem(vendorIds)` → test 6b is red (the other vendor is lost).
- [ ] **5b.3 The tag drag and its Undo** (`routes/settings/household/tags/index.tsx`): send
  `base: { typeId }`; `RowChangedError` → refetch and `toast(t('editing.listChanged'))`; the
  move is not resent. The Undo's base is the type it moved to. Test: a refused move shows the
  toast.

## PR 5c — list tabs with Save

I2–I5 (design 5.6a, U12, owner answer Q6). May be split by tab if it grows past ~800.

- [ ] **5c.1 The draft of a list.** Extend `useEditBase` with a list field that keeps
  "added" / "removed" (and changed amounts for recipe items) and merges a new stored list
  (U12). Reuse `cleanUpRelationDraft` from `useRelationDraft` where it fits; do not write a
  second copy. Test: a new stored list with another person's row keeps it; the person's own
  adds and removes stay.
- [ ] **5c.2 Save in the top bar.** Recipe › Items, Shelf › Items, Shelf › Filters, Tag › Items
  render `TopBarSaveButton` into the layout's `saveSlot` and register `registerDirtyState` and
  `useRegisterSaveControl`, like the Info tabs (`routes/settings/CLAUDE.md`, *Save in the top
  bar*; `useRelationTabSave` is the item page's version of the same three things). Leaving with
  changes opens `UnsavedChangesDialog`.
- [ ] **5c.3 Recipe › Items.** One `updateRecipe(items, base)`. The `|| 1` default amount rule
  stays (`routes/CLAUDE.md`).
- [ ] **5c.4 Shelf › Items.** One `updateShelf(itemIds, base)`, order kept.
- [ ] **5c.5 Shelf › Filters.** One `updateShelf(filterConfig, base)`.
- [ ] **5c.6 Tag › Items.** One `updateItem(tagIds, base)` per changed item, one after another;
  refused items keep their draft and hint, saved items become clean (design 5.6a).
- [ ] **5c.7 Create from search** (Q14): the new item is created at once; its link joins the
  draft. The Add Item note line says the link is added on Save (new key, EN and TW).
- [ ] **5c.8 Tests.** Per tab: presses change the draft and send nothing; Save sends one write
  with `base`; Save off when clean; leaving with changes opens the dialog; a refusal keeps the
  draft and shows the alert. Extend `unsavedDialogSave.cloud.test.tsx` to the four tabs. E2E
  test 6 of design 10.2. Update `e2e/tests/settings/{tags,recipes,shelves}.spec.ts`: their
  press-saves-at-once steps now need Save (find them with `grep -n "Items" …`). Update
  `routes/settings/CLAUDE.md`, *The Items tabs are global assignment pages*. Mutation: drop the
  merge of 5c.1 → test 6 is red (X is lost).

## PR 6 — item page

D3–D7.

- [ ] **6.1** `ItemForm` reads its values through `useEditBase` instead of copying
  `initialValues` into `useState` once (design 5.6 trap). Keep every existing `ItemForm` test
  green first; this is the largest change.
- [ ] **6.2** Info tab: `updateItem` and `applyUnitSwitch` with `base`.
- [ ] **6.3** Stock tab: `upsertItemStock` with `base` and `exists`; send only changed fields
  (Q5). Test: a checkout between load and save does not refuse a target-only save and keeps
  the new quantity.
- [ ] **6.4** Tags, Vendors, Recipes tabs: `useRelationDraft` gives the base (`saved`);
  `RowChangedError` → the list hint ("Ana saved: + Organic, − Frozen") and the alert.
- [ ] **6.5** E2E test 7 of design 10.2. Update `apps/web/src/routes/items/CLAUDE.md`.

## PR 7 — presence (web), design guide, consistency audit

- [ ] **7.1 Hook.** `hooks/useEditingPresence.ts`: `useSubscription(EditorsDocument, { variables:
  { target, editing } })`, cloud only, skipped when signed out or no target; hides the list while
  the live socket is closed (listen through `liveSocketOf(client)`); on `RATE_LIMITED` stops for
  60 s. `QUERIES_BY_KIND` is not touched (presence is not a kind). Test with `MockedProvider`.
- [ ] **7.2 Component.** `components/shared/EditingPresenceHint/` (design 5.8 texts, 9 a11y:
  `role="status"`, announce only on join). Stories: one, two, many, me, none. Smoke tests.
- [ ] **7.3 Pages.** Every page of design 5.8, with `editing` = the form's dirty state (Q1);
  Vendor › Items (one-row taps) and read-only views watch only; the four list tabs of PR 5c
  announce `editing` while their draft is dirty. `NoteCard` (N1) once PR #570 is merged.
- [ ] **7.4 The "Ana saved" name.** `FieldChangedHint` uses `lastSave` when it came within 5 s
  of the conflict (P8), else "Someone saved".
- [ ] **7.5 E2E.** `concurrent-editing.spec.ts` tests 1, 2, 8, 9, 10 (design 10.2). Test 9
  counts socket messages with `routeLiveSocket` (`e2e/helpers/liveSocket.ts`).
- [ ] **7.6 Design guide.** `apps/design/src/content/docs/patterns/editing-together.mdx` with
  the three parts and live demos (design section 6), in the sidebar after *Forms*
  (`apps/design/astro.config.mjs`); links from `forms.mdx` and `detail-page-top-bar.mdx`.
  `pnpm design:build`.
- [ ] **7.7 Consistency audit.** Walk every page of design 4.1 and 4.2 against the checklist
  of design section 6; the web guard (4.6) must have no "PR 5a/5b/5c/6" reasons left. Put the
  table in the PR. Update `docs/INDEX.md` to ✅ when R2 is deployed.

---

## Later (owner answer Q10, 2026-12-09: later is OK, "remember to doc the todos")

Tracked in **issue #575** (milestone `v0.2.0 — Cloud Foundation`). Not in PRs 1–7. Each one
can be added on top of R1 with no breaking change.

| # | Todo | Why later | What it needs |
|---|---|---|---|
| L1 | **Pantry quick edit dialog** (`QuickUpdateDialog`): `base` on `upsertItemStock` and `updateItem`, the field hints, the alert, the presence line | not a Settings page | web only, after R1 |
| L2 | **Pantry bulk edit** (`BulkEditDialog`, `bulkUpdateItems`): a changed check for many items at once (for example a `base` per item) | needs its own small design; R1 already gives it the item locks (task 2.6) | server and web |
| L3 | **`applyUnitSwitch` stock rows** (design gap G4): check the stock quantities it converts | the item fields are checked in R1 | server and web |
| L4 | **Imports and relation rows** (design gap G7): imports that write `ItemTag` / `RecipeItem` take the item lock | imports are not drafts | server |
| L5 | **Presence and live events across server instances** (design gap G6): a shared store | one Railway instance today | server, before a second instance |
| L6 | **Q13 follow-up**, if the owner chooses one rule: `setItemTag(itemId, tagId, assigned)` like `setItemVendor` | the owner asked for a Save on Tag › Items | server and web |

When one is done, tick it in issue #575 and here.

---

## Traps (read before each PR)

| # | Trap | Where it bites | What to do |
|---|---|---|---|
| T1 | `Location.updatedAt` and `Household.updatedAt` move on side writes (design 4.5) | anyone who "simplifies" to `baseUpdatedAt` | do not; the design weighed it (C1) |
| T2 | `FOR UPDATE` on a missing row locks nothing | `upsertItemStock` with `exists: false` | `create`, and `P2002` → `ROW_CHANGED` (task 2.3) |
| T3 | Publishing or `presence.saved` inside the transaction reaches subscribers for a write that may still roll back | every resolver of PRs 1–3 | after the commit only; the tests of 1.5 and 3.4 |
| T4 | A fake that returns the stored object itself (not a copy) lets a test "change the row between load and save" without the resolver seeing it | every resolver test | the fakes return copies; `fakeCopies.test.ts` covers them |
| T5 | `pnpm codegen` writes nothing when one web document is invalid | PR 4 | check the generated file, not the "✔" line |
| T6 | A `MockedProvider` mock whose variables do not match exactly gives "No more mocked responses" | PR 4 hook tests | add `base` to every mock of the 11 mutations |
| T7 | `ItemForm` copies `initialValues` into `useState` once, so a refetch never reaches it | PR 6 | move it onto `useEditBase` first (6.1) |
| T8 | A form keyed on a stored value remounts on a refetch and loses the draft | `HouseholdNameCard` (#569 review) | never key a form on a stored value |
| T9 | `lint-staged` removes a `useEffect` dependency inside its own commit | PRs 4–7 | check each commit with `git show` |
| T10 | An absence ("B's line went", "C got no message") is satisfied by the loading state | E2E | assert something present first; count socket messages (test 9) |
| T11 | A warm-up refetch can show a later step | E2E tests 3, 6 | wait for the page's own refetch before the next step |
| T12 | The bare `pnpm test:e2e` starts all projects and starves the machine | every PR | `pnpm gate:e2e <paths> --project=cloud` |
| T13 | `a11y.spec.ts` does not run in `cloud` | PR 7 | axe scans inside `concurrent-editing.spec.ts` (test 10) |
| T14 | Presence is in memory, one process only | the day a second Railway instance is added | it is listed next to the live bus and the MCP rate limit (task 3.6) |
| T15 | GraphQL refuses an unknown argument for the WHOLE mutation | deploying R2 before R1 is active | the deploy order above |
| T16 | A "toggle" mutation undoes the other person's tap when both tap at once | `setItemVendor` (task 2.9) | send the wanted state (`assigned`), never "flip" |
| T17 | A list draft stored as a COPY of the list drops another person's new row on Save | PR 5c | store added / removed and merge (U12); the E2E test 6 mutation |
| T18 | Existing E2E steps expect a press on Tag, Recipe or Shelf › Items to save at once | PR 5c | update those specs in the same PR; run them in `local` and `cloud` |

## What the design may have got wrong (check during PR 1)

| Item | How to check |
|---|---|
| A shared `normalizeFilterConfig` may already exist under another name | search `apps/web/src/lib/` and `shelf.resolver.ts` before writing one (task 1.1) |
| `ownedRowFake` may not be the fake every catalog resolver test uses | read the existing `*-live-publish.resolver.test.ts` setup first |
| The location watch rule (`canOpenLocationPage`) exists only on the web | write the server form in `editors.resolver.ts` from `locationRoleOf` and `requireHouseholdRole`, not a new membership query |
