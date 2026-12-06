# Item counts by tag in one query — design

Date: 2026-12-05. Status: PR 1 (server) and PR 2 (web) built, on two branches. PR 2 merges only after PR 1 is released.

## Problem

Owner report (2026-12-05): "on production, a bunch of ItemCountByTag queries are sent on
entering settings > household > tags page. can we reduce the amount of requests?"

Settings › Tags (`apps/web/src/routes/settings/household/tags/index.tsx`) shows every tag as
a `TagBadge`. Each badge, and each tag row's delete button, calls `useItemCountByTag(tag.id)`
(`apps/web/src/hooks/useTags.ts`). In cloud that is one `ItemCountByTag` GraphQL request
per call. `ItemCountByTag` is also in `QUERIES_BY_KIND.CATALOG`
(`apps/web/src/apollo/liveUpdates.ts`), so every catalog change in the household sends all
of them again.

Measurement (cloud E2E, 2026-12-05, a page with 3 tags; the E2E test below run once on the
old page and once on the new one):

| Page | `ItemCountByTag` requests on load | `ItemCountsByTag` requests on load |
|---|---|---|
| before (PR 1's web) | **3**, one per tag (each tag calls the hook twice, in `DraggableTagBadge` and in `TagBadge`; Apollo joins the two) | 0 |
| after (PR 2) | **0** | **1** |

So a household with N tags sent N requests on load, and N more on every catalog change in
the household (live updates). Now it sends 1 and 1.

## Decision

Owner decision: **merge them into one GraphQL query, `ItemCountsByTag`, which returns all
counts.**

| Part | Choice | Why |
|---|---|---|
| field | `itemCountsByTag: [TagItemCount!]!` on `Query`, in `schema/item.graphql`, next to `itemCountByTag` | the plural of the existing field, so the two are found together |
| row type | `TagItemCount { tagId: ID!, count: Int! }` | a list of pairs, like `LocalizedName`; GraphQL has no map type. `tagId` is `ID!` because it is a row id (the old argument is `String!`, from before the schema used `ID`) |
| role | `requireCatalogRole(ctx, 'member')` | the same as `itemCountByTag`: a catalog read |
| count | direct assignments only, the household's items only | the same as `itemCountByTag`. The shelf filter's descendant count is `useTagItemCounts`, a different number |
| SQL | ONE `prisma.itemTag.groupBy({ by: ['tagId'], where: { item: { householdId }, tag: { householdId } }, _count: { _all: true } })` | one round trip for the whole page |
| zero counts | NOT in the list. The web reads a missing tag id as 0 | a `GROUP BY` over junction rows has no row for a tag with no item. Adding them needs a second read of the tag table, or a `select` with a filtered `_count` that the test fakes do not model. The web already has the tag list, so a default of 0 costs nothing |
| `tag: { householdId }` | in the `where` | before issue #273 a client could attach another household's tag to its own item. Without this filter that tag's id would appear in the answer. It does not change the count of any of the household's own tags |
| `itemCountByTag` | kept | old web bundles still send it, and the tag detail page still uses it for one tag |
| live guard | no change | the guard lists `Mutation` fields only; this is a query |

## Two PRs, server first

The web document `ItemCountsByTag` selects a field the deployed server does not know. A new
web bundle on the old server would fail GraphQL validation on Settings › Tags. So (root
`CLAUDE.md`, *When the web needs a server change first, put them in two releases*):

| PR | Branch | What | Order rule |
|---|---|---|---|
| 1 | `perf/item-counts-by-tag-server` | the field, the resolver, unit tests, `e2e/tests/item-counts-api.spec.ts` | merges and is released first |
| 2 | `perf/item-counts-by-tag-web` | the document, `useItemCountsByTag`, Settings › Tags passes `count` to every badge, `QUERIES_BY_KIND` | merges only after PR 1 is released and Railway shows that deploy active |

PR 1 is safe alone: adding a field breaks no web document.

## As built — PR 1 (server)

- `apps/server/src/schema/item.graphql`: `TagItemCount` and `itemCountsByTag`.
- `apps/server/src/resolvers/item.resolver.ts`: the resolver, as above.
- Tests: `item.resolver.test.ts` (the exact `groupBy` call, once, and no `count` call);
  `catalog-household.resolver.test.ts` (three people, two households: a cross-household
  junction row in each direction; a tag with no item; one `groupBy` read). The junction
  fake there gained `groupBy` (one key column, `_count: { _all: true }` only; any other
  shape throws) and the `tag: { householdId }` relation filter.
- E2E: `e2e/tests/item-counts-api.spec.ts`, cloud only, no browser, two households.

## As built — PR 2 (web)

- `apps/web/src/apollo/operations/items.graphql`: `query ItemCountsByTag`.
- `useItemCountsByTag()` in `apps/web/src/hooks/useTags.ts`: `ReadonlyMap<tagId, number>`.
  Cloud: the one query, `cache-and-network`. Local: `getItemCountsByTag()` in
  `apps/web/src/db/operations.ts`, one pass over `db.items`, query key
  `['items', 'countsByTag']` (so every `['items']` invalidation refreshes it). A tag id written
  twice on one item counts once, like the cloud `(itemId, tagId)` key.
- Settings › Tags: `TagSettings` calls it once; `DroppableTagTypeCard` gets the map,
  `DraggableTagBadge` gets `itemCount` and passes it to `TagBadge` as `count` (both the link
  and the drag form) and to the delete confirm. The drag overlay badge gets `count` too.
- `QUERIES_BY_KIND.CATALOG` lists `ItemCountsByTag` (and the comment table above it).
  `ItemCountByTag` stays in the list: the tag page still uses it.
- `useDeleteItem` (cloud): refetches `ItemCountsByTag` ONCE when the deleted item had a tag.
  It refetched one `ItemCountByTag` per tag of the item until then. The vendor part (one
  `ItemCountByVendor` per vendor) is unchanged: the vendors list already reads counts from
  `useVendorItemCounts`, so it is not a per-row request on a page.
- Kept: `useItemCountByTag` and `ItemCountByTag`, for the tag page (one tag) and for
  `TagBadge` with no `count`.
- Tests: `tags/index.test.tsx` (three badges show 2, 5 and 0 from the map; the per-tag hook,
  mocked to answer 9, is never asked for a real tag id), `useTags.test.ts`,
  `db/operations.test.ts`, `useItems.test.ts`, `liveUpdates.test.ts`. E2E:
  `e2e/tests/settings/tags.spec.ts`, *user sees every tag count on the tags page from one
  request* (cloud only).
