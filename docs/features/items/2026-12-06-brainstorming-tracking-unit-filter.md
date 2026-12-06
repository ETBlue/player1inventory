# Brainstorming: the Unit filter (tracking unit)

Date: 2026-12-06. Design: [2026-12-06-tracking-unit-filter-design.md](2026-12-06-tracking-unit-filter-design.md).

## The request

The owner asked: "may I add another filter to the item list toolbar - track in
package or measurement?"

Context: in Bulk edit (#508), the **Unpacked** field shows only when every
picked item is consumable AND tracked in one unit (`unpackedAllowed` in
`apps/web/src/lib/bulkItemEdit.ts`, which uses `sameTrackingUnit` in
`packages/types/src/trackingUnit.ts`). The owner filtered the pantry to
"Consumable", pressed Select all, and Unpacked was hidden, because the items
mixed packages, g and ml.

## Question asked

Which choices should the filter offer?

| Option | Choices | Does Select all then show Unpacked? |
|---|---|---|
| kind only | All, Packages, Measurement | Packages: yes. Measurement: not when g and ml are mixed |
| **each unit** | All, Packages, then one choice per measurement unit in use (g, ml, kg…) | yes, for every choice |

## Answer

**Each unit.** The filter offers:

- All
- Packages (`targetUnit === 'package'`, or missing, as `sameTrackingUnit` reads it)
- a group headed "Measurement" with one choice per measurement unit in use
  among the items the list could show, in the app language

One choice at a time, like the Consumable filter. Picking "g" must give a list
where `sameTrackingUnit` is true, so selecting all under "Consumable" + "g"
(or "Packages") makes Bulk edit show Unpacked.

## Decisions made while building (not asked)

| Question | Decision | Why |
|---|---|---|
| How is a unit kept in the URL? | Its whole name map, trimmed and lower case: `f_unit=en:g\|tw:克` | It means the same unit after a language change. The name in one language would not |
| When do two items count as one unit? | `fitsUnit`: the item's map agrees with the unit's (`sameUnitNames`), has no language the unit lacks, and has the unit's first language | `sameUnitNames` alone is not transitive: `{ en: 'g', tw: '克' }` and `{ en: 'g', tw: '公克' }` each agree with `{ en: 'g' }` but not with each other. A filter on `sameUnitNames` alone could keep both, and Unpacked would stay hidden |
| Which choices does the menu list? | The widest map of each unit in use: `{ en: 'g' }` and `{ en: 'g', tw: '克' }` give ONE choice | So the usual case (a typed "g" and a template "g / 克") is one choice |
| Two choices with the same label | Each adds its other names: "克 (g)" | Rare (a TW-only "克" next to "g / 克"), but two equal labels could not be told apart |
