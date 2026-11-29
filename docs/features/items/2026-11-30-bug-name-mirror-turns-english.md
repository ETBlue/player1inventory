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

*TBD*

## Test added

*TBD*

## Rows already changed

*TBD* (rows saved between the release and the fix keep an EN mirror).

## PR / commit

*TBD*
