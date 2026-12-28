# Bulk edit tags and vendors: the web part (BE-W)

Date: 2026-12-29. Status: ✅ built (branch `feature/bulk-edit-tags-vendors-web`). Issue
[#715](https://github.com/ETBlue/player1inventory/issues/715). Web only, no server change.
The server part (BE-S) is deployed:
[`2026-12-26-bulk-edit-tags-vendors-server.md`](2026-12-26-bulk-edit-tags-vendors-server.md).
There is no separate design doc: the owner decision is in that note and in the issue.

## What a person sees

The design rule is in the design guide, *Patterns › Forms*, *A tick list for many items at
once*. In short:

- An owner or manager sees two more sections at the end of the bulk edit dialog: **Tags
  (applies to every location)** and **Vendors (applies to every location)**. A household
  member does not see them, like the other catalog sections (decision B21).
- Tags are grouped by tag type, in the item Tags tab order, a child tag under its parent.
  Vendors are one list sorted by name. A section with no tag or no vendor is left out.
- Each row is ticked (every picked item has it), empty (none has it) or a dash (some have
  it). A line under each heading says what the dash means.
- A tap on a dash: ticked, then empty, then the dash again. A tap on a ticked or empty row
  toggles it. A row back at its start is "not changed", so there is no Reset button.
- The confirm lists "Add tags", "Remove tags", "Add vendors" and "Remove vendors" under
  **Changes for every location**, each with the names.

## Where it is

| Part | Where |
|---|---|
| the pure rules | `lib/bulkItemEdit.ts`: `bulkLinkState`, `nextLinkChoice`, `bulkLinkChanges`; `bulkInput` sends only the non-empty lists |
| the tick list | `components/item/BulkLinkChecklist` (new; stories and story tests) |
| the dialog | `components/item/BulkEditDialog`; the reads (`tagTypes`, `tags`, `vendors`) in `hooks/useBulkItemEdit.ts` |
| local mode | `bulkUpdateItemsBatch` (`db/operations.ts`): the same checks as the server (at most 100 ids per list, one id not in both lists, an id to add must exist, a removed id may be gone), written in the same Dexie transaction |
| cloud mode | `toBulkUpdateItemsInput` and `useBulkUpdateItems` (`hooks/useItems.ts`): the four lists, then `ItemCountByTag`, `ItemCountsByTag`, `ItemCountByVendor` read again by name. The server publishes `CATALOG` for the other tabs |
| E2E | `bulk-edit-items.spec.ts` test 14 (`local` and `cloud`); the `a11y.spec.ts` bulk edit scan holds the tick lists and the confirm's tag lines |

## Choices made while building

- **A row deleted in another tab while the dialog is open** is dropped from the save. The
  server refuses an add of a missing row, so sending it would fail the whole save.
- **No new third-party package.** The dash is the shared `Checkbox` with
  `checked="indeterminate"`, the same as **Select all shown**.

## Known gaps and later steps

- **Vendor categories** (VC2 to VC4) are not built in the web yet, so vendors are one flat
  list. When vendor categories come, the list can be grouped like the tags.
- No search in the lists. A household with very many tags or vendors scrolls the dialog.
- Two people changing the tags of the same items at once: each add or remove is kept (issue
  #676), the same as the server note says.
