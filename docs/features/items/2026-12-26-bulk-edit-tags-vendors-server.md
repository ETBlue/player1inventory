# Bulk edit tags and vendors: the server part (BE-S)

Date: 2026-12-26. Status: ✅ built (branch `feature/bulk-edit-tags-vendors-server`). Issue
[#715](https://github.com/ETBlue/player1inventory/issues/715). Server only; the app UI does not
change. The web part (BE-W) is built in its own PR:
[`2026-12-29-bulk-edit-tags-vendors-web.md`](2026-12-29-bulk-edit-tags-vendors-web.md) (queue row 8 of
[`2026-12-26-interchangeable-groups-plan.md`](2026-12-26-interchangeable-groups-plan.md)).

Earlier work: the bulk edit design, section 6
([`2026-12-05-bulk-edit-items-design.md`](2026-12-05-bulk-edit-items-design.md)). This note
adds to it; it does not repeat it.

## The owner decision (issue #715, 2026-12-25)

In bulk edit there is one tick list of tags and one of vendors. A row is ticked (every picked
item has it), empty (none has it) or a dash (some have it). A tap gives the tag or vendor to
all picked items, or removes it from all. A row the person does not touch stays as it is.

So the server takes a CHANGE, not a full list: "add these, remove these". A full list
(`tagIds` as on `updateItem`) would wipe the links of every row the person did not touch.

## The input

Four new optional fields on `BulkUpdateItemsInput` (`apps/server/src/schema/item.graphql`):

| Field | Means |
|---|---|
| `addTagIds: [ID!]` | give each tag to every picked item; an item that has it keeps one link |
| `removeTagIds: [ID!]` | take each tag away from every picked item |
| `addVendorIds: [ID!]` | the same for vendors |
| `removeVendorIds: [ID!]` | the same for vendors |

Why these names and this shape:

- `add…` / `remove…` say what the server does with each id. They match one tap in the tick
  list: a tap to "ticked" is an add, a tap to "empty" is a remove.
- Top-level fields, not inside `settings`. `settings` holds item COLUMNS, written by one
  `item.updateMany`. Tags and vendors are rows of the link tables `ItemTag` and `ItemVendor`.
- `Ids` at the end, like `tagIds` / `vendorIds` on `CreateItemInput`.

Only new optional fields: no field is removed or changed, so `CLIENT_API_LEVEL` stays. No
migration.

## The checks (added to the design's checks, before the transaction)

| Check | Rule | Refusal |
|---|---|---|
| 1, the role | a list with at least one id is a catalog field: household `manager`. An empty list asks for nothing, so a web that always sends `[]` does not lock out a `member` who changes only stock | `FORBIDDEN` |
| 2, the limits | at most 100 ids in each list. Repeats in one list are removed, not refused | `BAD_USER_INPUT`, `BULK_LIMIT` |
| 2b, add or remove | one id in both `add…` and `remove…` of the same kind | `BAD_USER_INPUT`, `ADD_AND_REMOVE` (and `extensions.ids`) |
| 3, something to write | only empty lists, and nothing else | `BAD_USER_INPUT`, `NOTHING_TO_CHANGE` |
| 4b, the ids | every id goes through `requireCatalogIds`. An id to ADD must name a row of this household. An id to REMOVE that no row holds is allowed (another tab may have just deleted the tag) | another household's id: `FORBIDDEN`; an add id no row holds: `BAD_USER_INPUT` |

## The write

In the existing transaction, after the settings write. At most four queries, however many
items are picked:

1. `itemTag.deleteMany` where `itemId` in the picked items and `tagId` in `removeTagIds`;
2. `itemTag.createMany` of every (item, tag) pair, `skipDuplicates: true`;
3. and 4. the same for `itemVendor`.

`skipDuplicates` keeps a link an item already has (the primary key is the pair). 200 items × 100
tags is at most 20,000 rows in one `INSERT`.

## Live events and the activity log

- `CATALOG` once, after the commit, in the same call as before, when a link really changed
  (the counts of the four queries). A tag every picked item already had publishes nothing.
- No activity row: `bulkUpdateItems` writes none today, and neither does `updateItem`.

## Tests

- `apps/server/src/resolvers/item-bulk.resolver.test.ts`, *tags and vendors (issue #715)*: the
  checks, the write, the answer's `tagIds` / `vendorIds`, the rollback, the four-query count
  for 2 and for 5 items, and the live events. The link tables use the shared
  `createItemLinkTable` (`apps/server/src/test/referenceFake.ts`).
- `e2e/tests/bulk-update-items-api.spec.ts`, test 7: the same on real SQL, with a link an item
  already had (`ON CONFLICT DO NOTHING`).

## Known gaps

- A tag or vendor deleted between the checks and the write makes `createMany` fail on the
  foreign key. The transaction rolls back and the answer is an internal error, not a clear
  refusal. `createItem` and `updateItem` have the same gap.
- A link change does not touch `Item.updatedAt`, the same as `updateItem`.
- Two people changing the tags of the same items at once: each add or remove is kept. There
  is no "changed since you opened it" check (issue #676).
