# Bug: the shelves settings page never shows its empty state

Date: 2026-12-03

## Bug description

Settings › Shelves (`/settings/household/shelves`) has an empty state: "No shelves yet",
with "Add a shelf using the button above." (`settings.shelves.empty.*`). It never shows.
With no shelves and no items, the page shows only the virtual **Unsorted** row with
"0 items".

## Root cause

`apps/web/src/routes/settings/household/shelves/index.tsx` sets

```ts
const hasUnsorted = true // always show the virtual Unsorted row
```

The list then picks the empty state with `userShelves.length === 0 && !hasUnsorted`.
`!hasUnsorted` is always `false`, so that branch can never run. The constant has been
there since the page was first built (`f5589af5b`, 2026-04-19), together with the empty
state. So the empty state was dead code from the first day.

The design (`2026-04-13-design-shelf-view.md`) says only that Unsorted is "always last"
and holds every item on no shelf. It says nothing about an empty catalog. The plan
(`2026-04-13-plan-shelf-view.md`) asked for an "empty state" story, so an empty state was
meant to show at some point. The intent of the constant itself is not written down.

The pantry's shelf group view (`components/pantry/ShelfGroupView.tsx`) does NOT have the
same bug. It has no empty state, and its comment says on purpose that the Unsorted group
is never hidden, because it is the only way to reach items on no shelf.

## Fix applied

`showEmptyState` is `true` when both lists have loaded, there is no user shelf, and there
is no item. `hasUnsorted` is now `!showEmptyState`.

| Case | Before | After |
|---|---|---|
| no shelf, no item | Unsorted, "0 items" | "No shelves yet" + "Add a shelf using the button above." |
| no shelf, some items | Unsorted, "N items" | the same |
| shelves, any items | shelves, then Unsorted (also "0 items") | the same |
| still loading | Unsorted, "0 items" | the same (no empty state for a moment before the rows) |
| household member, no shelf, no item | the note, then Unsorted, "0 items" | "No shelves yet" with the read-only text as its description; the separate note is not shown, so the text shows once |

Rejected rules:

- Hide the Unsorted row whenever its count is 0. That changes the page when shelves
  exist, and the Unsorted row is the way to open the items on no shelf.
- Show the empty state whenever there is no user shelf. Then a catalog with items but no
  shelves would hide the Unsorted row, the only place those items are listed.
- Delete the empty state as dead code. The plan asked for one, and the owner asked for
  the fix.

## Test added

| File | Test |
|---|---|
| `apps/web/src/routes/settings/household/shelves/index.test.tsx` | *empty state*: no shelf and no item shows "No shelves yet" and no Unsorted row; items and no shelf show Unsorted "2 items"; a shelf and no item still shows Unsorted "0 items" |
| `apps/web/src/routes/settings/household/catalogReadOnly.test.tsx` | member and manager on an empty shelves page: the right description, and the read-only text once |
| `apps/web/src/routes/settings/household/shelves/index.stories.test.tsx` | the `Empty` story shows the empty state |
| `apps/web/src/routes/settings/household/settingsTexts.tw.test.tsx` | the TW empty state (尚未建立貨架) on an empty catalog, and the TW Unsorted row with one item. The old test expected the Unsorted row on an empty page; its comment said "The empty state cannot show" |
| `e2e/tests/settings/shelves.spec.ts` | a new test for the empty catalog, and the delete test now ends on "No shelves yet"; both run in `local` and `cloud` |

Mutation checks, each red: `hasUnsorted = true` again (4 unit tests, the TW test and both E2E
tests in `local`); no `items.length === 0` check (the "2 items" test); the note shown with the empty
state (the member test: 2 notes instead of 1).

## PR / commit

PR #483 (`fix/shelf-list-empty-state`): `db1f18d7` (fix and tests), `c6b449e8` (TW tests).
