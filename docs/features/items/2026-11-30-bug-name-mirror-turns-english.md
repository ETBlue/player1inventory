# Bug: a TW user's item, tag or unit name turns English after a save

Date: 2026-11-30. Area: items (catalog names). Found by the review of catalog names PR 3
task W.3, by reading the code. Not yet reproduced in production.

## Bug

Since release #459 (catalog names PR 2, merge `eb697c3e`, 2026-11-29), a cloud user who
works in TW can see a Chinese name or unit change to English after a save.

1. The item 牛奶 with the unit 瓶 is a template row. The migration
   `20261130000000_add_catalog_names` filled `names = { en: 'Milk', tw: '牛奶' }` and
   `packageUnitNames = { en: 'bottle', tw: '瓶' }`. The old columns stayed `牛奶` and `瓶`.
2. The user changes only the note on the item Info tab and presses Save. Today's web
   (`buildInfoUpdates` in `routes/items/$id/index.tsx`) always sends `name: '牛奶'` and
   `packageUnit: '瓶'`.
3. The server keeps the map and writes the mirror `name = mirrorName(names)`, which is
   the EN value first: `Milk`. The same for the unit: `bottle`.
4. Every screen still reads `name` (until catalog names PR 4), so the item now shows
   "Milk" and "bottle".

The same happens when a TW user renames a tag, tag type, vendor, recipe or shelf whose
map also has an EN name.

## Root cause

`apps/server/src/lib/catalogNames.ts`: in the "only `name`" branch of `namesForWrite`
(and of `unitNamesForWrite`), the mirror is `mirrorName(map)`, EN first. For a client that
sends only `name`, the mirror must be the value it sent: that client reads the mirror
back and shows it. The test `catalog-names.resolver.test.ts` "user on an old bundle can
rename a … and keep the other language" pins the wrong mirror (`'Milk'` after a TW
rename).

## Fix applied

Commit `bebb9602`, in `apps/server/src/lib/catalogNames.ts` only. When a write sends only
the old field, the mirror is now the trimmed value that was SENT:

| The write sends | The map | The mirror |
|---|---|---|
| only `name` (not blank) | `namesWithLegacyName(stored, name)`, unchanged: the other language stays | `name.trim()` (was `mirrorName(map)`) |
| only `packageUnit` / `measurementUnit` (not blank) | the same, for the unit map | the trimmed unit (was `mirrorName(map)`) |
| a blank `name` | the stored map, unchanged | `mirrorName(map)`, as before |
| a `null` or blank unit | `{}` (the unit is cleared), as before | `null`, as before |
| `names` (or a unit map) | as before | `mirrorName(map)`, as before (decision D2). No client sends `names` yet |

Both helpers are the only path for every catalog write, so the fix covers the 13 create
and update writers (`applyUnitSwitch` included) and the 12 imports. A create with only
`name` already mirrored the sent value (the map holds only that name); a test confirms it
still does. No web code changed: the web does not use `mirrorName` yet.

The comment on `mirrorName` (`packages/types/src/catalogNames.ts`) now says the server
uses it only for a whole map.

## Test added

Commit `bebb9602`. Server tests 3239 → 3269.

| File | Tests |
|---|---|
| `apps/server/src/resolvers/catalog-names.resolver.test.ts` | changed: "user on an old bundle can rename a … and keep the other language" now expects `name` 鮮奶 (6 models), "… can change a unit …" expects 罐, the `applyUnitSwitch` test expects 罐 and 鮮奶. New, for each of the 6 models: "user in TW can save a … without changing its name and still sees the TW name" (the production scenario: mirror 牛奶, map `{ en, tw }`, the web sends 牛奶), "user in EN can save … and still sees the EN name" (a negative control), "a blank name … keeps the stored map, with the mirror of the map". New for units: "user in TW can save an item without changing its units and still sees the TW units" (the Info tab save: name, both units and a note), and an EN negative control |
| `apps/server/src/resolvers/import-names.resolver.test.ts` | new: "upsert: a row with only a TW name keeps the other language, and the mirror is the TW name" (6 import pairs), "bulkUpsertItems: an old-style TW unit keeps the other language, and the mirror is the TW unit" |
| `apps/server/src/lib/catalogNames.test.ts` | the two "keeps the stored other language" tests now expect the sent value; new: the trimmed sent name, the trimmed sent unit, and a blank name |
| `e2e/tests/catalog-names-api.spec.ts` | test 2 now expects `name` 鮮奶 on real SQL |

Mutation check: `mirrorName(map)` put back in both branches made **26** tests red, for
example `expected 'Milk' to be '牛奶'` and `expected 'bottle' to be '罐'`. Only the unit
branch put back made **6** red, including the TW units test with `expected 'bottle' to be
'瓶'`. The two EN tests stay green under both, as negative controls should.

`pnpm test:e2e --project=cloud e2e/tests/catalog-names-api.spec.ts` on 2026-11-30, on the
local E2E database: 7 passed (6.4s).

## Rows already changed

Rows saved between release #459 and this fix keep an EN mirror. **They are not repaired.**

- From the data alone such a row cannot be told apart from a row an EN user saved: both
  are `names = { en: 'Milk', tw: '牛奶' }` with `name = 'Milk'`. `updatedAt` moves on any
  save, a catalog edit writes no log row, and the server does not know a person's app
  language.
- Catalog names PR 4 makes every screen read `names` in the app language, so a wrong
  mirror stops showing then.
- Until then, an affected user can save the row once more after this fix is deployed:
  the TW name they send becomes the mirror again.

## PR / commit

PR #460 (into `develop`). Fix `bebb9602`, docs `f881e3ed` and the next docs commit. Released with the rest of catalog names (owner decision 2026-11-30), not on its own.
