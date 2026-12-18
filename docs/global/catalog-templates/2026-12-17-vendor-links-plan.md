# Vendor links: the "map" kind and AI link suggestions — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Tick a
> task in this file when its commit lands. Every subagent brief passes down the plain-English
> rule, the owner rules of the root `CLAUDE.md`, the report format
> (`docs/global/ai-sop/2026-12-14-pr-and-report-format.md`) with **What the plan got wrong**,
> and the rule that heavy commands run only through `pnpm gate:*`.

**Goal:** a "map" link kind on vendors and carts, and AI agents that propose vendor links
through the MCP endpoint for a manager to review (owner request, 2026-12-17).

**Architecture:** `map` joins `VENDOR_LINK_KINDS` in `@p1i/types`. The server accepts it one
release before the web offers it. A new model, `LinkSuggestion`, holds an agent's proposals;
a new MCP tool, `suggest_links`, writes only that model through a server function; four new
manager mutations accept, reject, restore and delete. The web adds a Suggested links page
(cloud only).

Design: [`2026-12-17-vendor-links-design.md`](2026-12-17-vendor-links-design.md).
Brainstorming log: [`2026-12-17-brainstorming-vendor-links.md`](2026-12-17-brainstorming-vendor-links.md).

**Start:** after PR N3b of the [catalog templates plan](2026-12-10-catalog-templates-plan.md)
is merged; before L3 and N4 (owner answer 3). One feature PR at a time (root `CLAUDE.md`).

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| S server | V1a the `map` kind, server side (kept out of the form) | `feature/vendor-links-v1a-map-kind` | `origin/develop` | N3b merged | ~150 | ✅ deployed (#668) in release #671 (merge `a1851fc8c`, 2026-12-18) |
| S server | V1b link suggestions: model, GraphQL, `suggest_links`, `list_vendors` links, instructions | `feature/vendor-links-v1b-suggestions-server` | after V1a merged | V1a | ~1000 | ✅ deployed (#669) in release #671 (merge `a1851fc8c`, 2026-12-18) |
| W web | V2a the `map` kind in the forms, the map host pick | `feature/vendor-links-v2a-map-kind-web` | after release S is ACTIVE on Railway | V1a deployed | ~200 | ✅ merged (#672) |
| W web | V2b the Suggested links page, the Info tab line, the sidebar count | `feature/vendor-links-v2b-suggestions-web` | after V2a merged | V1b deployed, V2a | ~900 | 🟡 PR open (#675), ~930 changed code lines |
| later | AI proposals for cart links | own design | – | V2b | – | 🔲 |

Sizes count changed lines of code, not tests, stories, docs or generated files. A PR that
grows past its target is split at a task boundary, and the PR says so.

**Release order (server first, root `CLAUDE.md`, *Workflow*):**

| Order | Release | Content | Gate before it merges to `main` |
|---|---|---|---|
| 1 | S | V1a, V1b (with whatever else is on `develop`) | full gate + `pnpm gate:e2e:all`; after the merge, check that Railway started a deploy of that commit and that it is ACTIVE |
| 2 | W | V2a, V2b | needs S ACTIVE. A web that sends `kind: "map"` to an older server gets `LINK_KIND_INVALID` for the whole save; a web that selects `linkSuggestions` fails GraphQL validation on an older server |

**`CLIENT_API_LEVEL`: no bump in any PR here.** Every PR only adds a kind value (a
`String`), types, a query, mutations and an enum value. If a PR finds it must change or
remove a field a deployed bundle uses, it stops, and this plan gets a new row.

**Between S and W** an agent can send link suggestions that nobody can see in the app. The
owner decided this is fine (design Q5, ETBlue, 2026-12-17). Ship W soon after S.

**Owner decisions (ETBlue, 2026-12-17), design section 6:** Apple Maps picks "Map" too (Q1);
no icon for "map" (Q2); one Suggested links page plus a line on the vendor Info tab (Q3);
rejected link suggestions are not in backups (Q4); the gap between S and W is fine (Q5).

Every PR targets `develop`. Each starts in its own worktree in `.worktrees/`: check the base
with `git log --oneline -1`; copy both `.env` files if the worktree was made by hand.

---

## Rules every PR checks

- TDD: a failing test first, then the code. Every behaviour claim gets a mutation check
  (root `CLAUDE.md`, *Proving a Test Works*); the PR lists the mutations and that each went red.
- Finish each PR with the focused `pnpm gate` (never `--full` for a `develop` PR) and the E2E
  specs listed in its section, through `pnpm gate:e2e <paths> --project=<local|cloud>`.
- `pnpm codegen` is all-or-nothing: the server schema change and the web documents that use it
  go in one commit.
- A new model: `deleteHouseholdData`, the `/e2e/cleanup` SQL, `CLEANUP_MODEL_KEYS` (server and
  `e2e/`), `purge-coverage.test.ts`; `emptyHouseholdWhere` is left out on purpose and pinned
  (design 4.3).
- Every `Mutation` field in `publishes` of `live-publish.guard.test.ts`.
- Docs in the same PR: the links as-built
  ([`2026-12-14-links-nutrients-effects-as-built.md`](2026-12-14-links-nutrients-effects-as-built.md)),
  the [MCP as-built](../mcp/2026-12-07-mcp-endpoint-as-built.md) (V1b), the design guide (V2a,
  V2b), the code reference entries of changed components and hooks, `docs/INDEX.md`.

---

## PR V1a — the `map` kind, server side (release S)

Design 3.

- [x] **V1a.1 The kind.** `packages/types/src/links.ts`: add `'map'` to `VENDOR_LINK_KINDS`
  (last). Add `LINK_KINDS_NOT_OFFERED = ['map']` with a comment: the web form leaves these
  out until release W; V2a deletes it. `LinksField` filters its dropdown with it. Update the
  kind comments in `schema.graphql` and `vendor.graphql`.
  Tests: `checkLinks` accepts `map` on `vendor` and `cart` and refuses it on `item`;
  `LinksField` does not offer "Map". Mutations: leave `map` out of the list → the accept test
  is red; drop the filter → the `LinksField` test is red.
- [x] **V1a.2 Labels.** `links.kinds.map`: EN "Map", TW "地圖". A read-only `map` link with no
  title shows "Map" (`LinkList` test). Mutation: remove the key → red.
- [x] **V1a.3 Server writers.** `vendor-links.resolver.test.ts` and the cart description tests:
  `createVendor`, `updateVendor`, `setCartDescription` and the vendor import keep a `map` link.
- E2E: `e2e/tests/links-api.spec.ts` (cloud): a vendor and a cart keep a `map` link.
- Gate: focused (`pnpm gate`).

**As built (V1a):** `LinksField` lists a not-offered kind for the ONE row that already has it
(a map link sent by the API or by a newer app). Without this, that row's dropdown showed an
empty value, because the plan's filter also hid the row's own kind. The other rows and a new
row still do not offer Map.

## PR V1b — link suggestions, server (release S)

Design 4. Server only, apart from the generated web types and the activity key.

- [x] **V1b.1 `@p1i/types`.** `linkUrlKey(url)` (`new URL(url.trim()).href`) and
  `isMapUrl(url)` (design 3.2, including Apple Maps, owner decision Q1; used by V2a, written here so the pure tests live with the kind
  list). Tests: case of the host, default port, trailing slash kept; each host row of
  design 3.2 and a near miss (`google.com/search`, `maps.example.com`).
- [x] **V1b.2 Model and migration.** `LinkSuggestion`, enum `LinkSuggestionState`, FK to
  `Vendor` with cascade, `@@unique([vendorId, urlKey])`. Run `pnpm --filter server
  e2e:db:migrate`. `deleteHouseholdData`, `e2eCleanupSql.ts` (one `DELETE` before the vendor
  delete), `CLEANUP_MODEL_KEYS` (server and `e2e/`), `purge-coverage.test.ts`; NOT in
  `emptyHouseholdWhere` (pin in `invite-join.resolver.test.ts`). A shared
  `linkSuggestionFake` in `apps/server/src/test/` (unique key, `P2002`).
- [x] **V1b.3 GraphQL.** `schema/linkSuggestion.graphql`, `resolvers/linkSuggestion.resolver.ts`:
  `linkSuggestions(state)` (member), `acceptLinkSuggestions`, `rejectLinkSuggestions`,
  `restoreLinkSuggestions`, `deleteLinkSuggestions` (manager), at most 500 ids
  (`TOO_MANY_IDS`). Accept: one transaction, vendor rows locked, append through
  `linksForWrite`, skips `NOT_FOUND`, `ALREADY_LINKED` (row deleted), `LINKS_TOO_MANY` (row
  stays), `recordActivity` `LINKS_ADDED` `{ count }` last. The web activity key
  `linksAdded` (EN and TW) in the same commit as codegen.
  Mutations: drop each role check → red; accept another household's id → red; accept
  replaces instead of appends → red; no `LINKS_TOO_MANY` skip (a vendor with 10 links) → red;
  delete a pending row → red; restore a row whose address is a link now → red.
- [x] **V1b.4 `updateVendor`.** Delete the vendor's pending suggestions whose `urlKey` is now in
  its links, in the same transaction. Mutation: skip the delete → red.
- [x] **V1b.5 Live updates.** The four mutations in `publishes` (`CATALOG`), only when
  something changed; a resolver test per mutation. Mutation: no publish → red.
- [x] **V1b.6 `suggest_links`.** `lib/linkSuggestions.ts` `createLinkSuggestions(prisma,
  caller, input)` and `lib/mcp/tools/suggestLinks.ts`: the steps, skip reasons and limits of
  design 4.5 (50 entries, 10 per vendor, 500 pending). `WRITE_TOOL_NAMES` gets the tool.
  Tests: `linkSuggestions.test.ts`, and `suggestLinks.writeOnly.test.ts` (writes throw for
  every model but `linkSuggestion`). Mutations: skip `requireCatalogIds` (a fixture of TWO
  households) → red; no `REJECTED_BEFORE` → red; no `kind` check → red; write another model
  → red; no publish → red.
- [x] **V1b.7 Read tool.** `VENDORS` adds `links { url kind title }`; `readOnly.test.ts`.
- [x] **V1b.8 Instructions.** The lines of design 4.9; `server.test.ts` checks each. Mutation:
  keep the old "One tool writes" line → red.
- E2E (cloud): new `e2e/tests/mcp-link-suggestions-api.spec.ts` (add it to `CLOUD_SPECS`:
  suggest, skip reasons, accept, reject, restore, delete forever, a second household's id);
  `cleanup-endpoint.spec.ts` (seed through the real `suggest_links`);
  `household-invites.spec.ts`; and every spec that pins the tool names
  (`mcp-shopping-api.spec.ts`, `access-tokens-api.spec.ts`, `account-tokens.spec.ts`,
  `mcp-suggestions-api.spec.ts`).
- Gate: focused; the PR changes a schema and a migration, so `pnpm gate` picks the server
  tier.

**As built (V1b):**

- Migration `20261221000000_add_link_suggestions`: the table, its enum and the activity
  action `LINKS_ADDED`, made with `prisma migrate diff` (no database) and applied to the local
  E2E database only.
- Accept takes PENDING rows only. A rejected id is `NOT_FOUND`, like another household's id:
  the Rejected list offers Restore, not Add.
- The `SERVER_INSTRUCTIONS` rejection rule for links is a NEW line, not a change of the name
  rejection line (design 4.9): the name line stays word for word.
- The web change is only the activity sentence `linksAdded` (EN "{{actor}} added 2 suggested
  store links", TW "{{actor}} 加入了 2 個建議的商店連結"), in the codegen commit.
- `e2e/tests/mcp-shopping-api.spec.ts` pins the `list_vendors` answer, so it needed the new
  `links: []` too.
- `linkUrlKey` keeps the trailing slash (the design's choice). No agent has sent both forms
  yet; the question in *What the design may have got wrong* stays open until there is data.
- Root `CLAUDE.md` *MCP* still says "One tool writes: suggest_names". This plan did not ask to
  change it, so V1b left it; the MCP as-built doc has the new rule.

## PR V2a — the `map` kind in the forms (release W)

Design 3.

- [x] **V2a.1** Delete `LINK_KINDS_NOT_OFFERED` and its filter. "Map" shows in the kind
  dropdown of the vendor Info tab and the cart description editor (vendor Notes tab).
  `VendorLinkKind` in `data/template/types.ts` gets `map`.
- [x] **V2a.2** The host pick: when the address of a row changes, the row still has the
  default kind and the person has not picked one, and `isMapUrl(url)`, the row's kind becomes
  `map`. Tests: a pasted Google Maps short link picks Map; a picked "Online shop" is not
  changed. Mutation: drop the "not picked" check → red.
- [x] **V2a.3** Design guide `patterns/forms.mdx`, *A links field*: the map kind and the host
  pick. Stories of `LinksField` and `LinkList` with a map link.
- E2E: `e2e/tests/cart-description.spec.ts` (cloud: a map link on a cart);
  `e2e/tests/notes.spec.ts` (a read-only map link shows "Map"); `e2e/tests/a11y.spec.ts`
  (local).
- Before and after screenshots at 390 px.

**As built (V2a):**

- Radix `Select` calls no `onValueChange` when the person picks the kind the row already
  has. So "the person picked Website" cannot be seen from a pick. The form counts every
  close of a row's kind list as a pick: the map pick then leaves that row alone.
- The map pick also skips a Custom link (a link with a title): its kind does not show, so a
  change would be silent. A stored kind other than Website is never changed.
- A stored Website link whose address the person changes to a map address also becomes Map
  (the person did not pick a kind in this form). It is only a guess the person can change.
- The read-only cart link (the notes panel) already showed "Map" since V1a; V2a adds the
  `NoteAbout` story `CartWithMapLink` for it.

## PR V2b — the Suggested links page (release W)

Design 4.7.

- [x] **V2b.1 Hook.** `hooks/useLinkSuggestions.ts`: the query (cloud only; local mode answers
  an empty list) and the four writes. `LinkSuggestions` in `QUERIES_BY_KIND.CATALOG` and its
  comment table.
- [x] **V2b.2 Page.** `routes/settings/household/link-suggestions.tsx`: grouped by vendor,
  Waiting and Rejected, Add, Reject, Add all shown, Restore, Delete forever, the skipped
  count ("1 link was not added: the store has 10 links"). Each row: the AI title (marked as
  from the AI), the kind label, the host in bold, the full address. `ReadOnlyNote` for a
  `member`. A `vendor` search parameter filters to one vendor. Stories and story tests.
  Mutations: Add calls reject → red; the member sees Add → red.
- [x] **V2b.3 Entry points.** `HOUSEHOLD_SETTINGS_PAGES` gets the page with the waiting count,
  hidden in local mode; the vendor Info tab line "{{count}} suggested links wait for review."
  with a link to the page for that vendor. `lib/layoutRules.ts` if the page has a Back button.
- [x] **V2b.4 Words.** The access tokens card text and `apps/design/src/content/docs/guides/mcp.mdx`:
  a token can send link suggestions. The design guide page for the review page and the rule
  that a reviewer sees the full address (design 4.8).
- E2E (cloud): new `e2e/tests/mcp-link-suggestions.spec.ts` (`suggest_links` through `/mcp`,
  the page lists it, Add puts it on the vendor, Reject, Rejected, Restore, Delete forever, a
  live update in a second tab, an axe scan with `e2e/helpers/axe.ts`);
  `account-tokens.spec.ts`; `settings-link-back.spec.ts` if the page has a Back button.
- Before and after screenshots at 390 px.

**As built (V2b):**

- **What people see.** Settings › Suggested links (cloud only; local mode moves to
  `/settings/household`, like Members), after Missing names, with the count of waiting links
  in the sidebar and on the phone `/settings` card. The rows are grouped by store. Each row:
  the AI title with "(Title written by the AI)", the kind, the host in bold as a link that
  opens a new tab, the full address, and who sent it. A store's Info tab has the line
  "2 suggested links wait for review." with **Review**, which opens the page for that store
  only (`?vendor=<id>`, with **Show all stores**).
- **A member** sees the page and the Info tab line, read only, with `ReadOnlyNote`. This
  answers the open question below: the member sees the page.
- **Add all shown** sends every shown id in one call; the hook splits at 500 ids, so there is
  no "N more wait" message as on Missing names. A skipped Add says why: the store has 10
  links (the suggestion keeps waiting), the store had the address (the suggestion is gone),
  or the suggestion was gone.
- **Reuse.** The Waiting/Rejected filter row moved out of `names.tsx` into
  `components/shared/FilterGroup`; both pages use it. The row follows
  `RejectedSuggestionLine` (the buttons are named after the host and the store; Delete
  forever is a `DeleteButton` with a confirm). `VendorInfoForm` got an `aboveLinks` slot.
- **The design guide.** No new page: `guides/mcp.mdx` has a *Link suggestions* section (the
  review, the address check), and `patterns/forms.mdx` names the review page as the one
  exception to "a read-only link never shows its address".
- **Not changed:** `lib/layoutRules.ts` (its list-page pattern already covers the path) and
  `settings-link-back.spec.ts` (it passes as it is). `settings-global-pages.spec.ts` got the
  new sidebar link.

**What the plan got wrong (V2b):**

- The brief and the plan named `SuggestionList` for reuse. It is the combobox list under a
  text field, not a review list; the review parts that were reused are the filter row and
  the row pattern above.
- V2b.3 asked to check `lib/layoutRules.ts`: no change was needed.

---

## Traps (read before each PR)

- `@p1i/types` is shared: a kind added there is offered by the web at once. Keep
  `LINK_KINDS_NOT_OFFERED` until V2a.
- `suggest_links` is not a `Mutation` field, so the live-publish guard cannot see it. Its own
  test checks the publish.
- `requireCatalogIds` reads with the global client: call it before the transaction.
- `acceptLinkSuggestions` and a person's vendor Save can race. The accept appends to the
  stored list; a Save from a form opened before the accept sends the old list and drops the
  new link. This is the same gap as two people editing one vendor today. Known gap, not fixed
  here.
- A test of the 10-link limit needs a fixture vendor with exactly 10 links, and one with 9.

## What the design may have got wrong (check in V1b)

- Whether `linkUrlKey` should also drop a trailing slash: the design keeps it. If agents send
  both forms of one address, change the key and add a migration that fills it again.
- Whether a `member` should see the Suggested links page at all. V2b: yes, read only, like
  Missing names.
