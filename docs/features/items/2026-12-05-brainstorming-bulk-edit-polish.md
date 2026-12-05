# Brainstorming: bulk edit polish

Date: 2026-12-05. Branch: `feature/bulk-edit-polish`, from `develop` at `6c581408`.
Design: [`2026-12-05-bulk-edit-polish-design.md`](2026-12-05-bulk-edit-polish-design.md).
Plan: [`2026-12-05-bulk-edit-polish-plan.md`](2026-12-05-bulk-edit-polish-plan.md).
Earlier work: bulk edit items ([design](2026-12-05-bulk-edit-items-design.md),
[plan](2026-12-05-bulk-edit-items-plan.md), [brainstorming](2026-12-05-brainstorming-bulk-edit-items.md)).

## The request (owner, 2026-12-05, as written)

1. Visual polish for bulk edit

   Path `/`:
   - On desktop: put the same toolbar buttons in the 2nd row, the same as mobile. For UX
     alignment.
   - On mobile: move the Select button to the 2nd row. For UX alignment with Pantry ›
     shelf / vendor / recipe grouped list.

   Path `/`, Pantry › shelf / vendor / recipe page:
   - On desktop and mobile: apply the general row 1 / row 2 styles to the new 2nd rows. The
     general styles are the ones on the shopping cart page, the cooking page, and Settings ›
     selection shelf items / vendor items / recipe items / tag items pages.
   - Write the row 1 / row 2 styles in the design guide. Extract shared components to keep
     every item list page the same, if needed.

   Bulk edit dialog:
   - Use the same grid width for the Target / Refill inputs as the quick edit dialog. Extract
     a shared component if needed.
   - Use the same heading style as the item Info tab (centered, with a line on the left and
     the right) for the headings (Stock settings, Advanced stock settings). Add a rule to the
     design guide: headings that fold vs headings that do not fold, in item forms.

   Bulk edit mode:
   - On desktop and mobile: replace the 1st row (top bar) with the bulk edit toolbar (info /
     select all / cancel / edit).
   - Use the regular button style for "Select all".
   - Use the regular button size for the bulk edit buttons.

2. Function changes for bulk edit

   Bulk edit dialog:
   - Add the packed / unpacked amount inputs to the dialog.

   Bulk edit mode:
   - Let the person leave the mode with the Esc key.

## Questions and owner answers

| # | Question | Owner answer |
|---|---|---|
| P1 | The amounts: set only, or set and log? | **Set and log.** Each picked item gets the typed amount (change only what you touch; **Mixed** when the items differ). Each item whose amount changed gets ONE stock count log row, the same as quick edit (`stockCountChange`, `STOCK_COUNT_LOG_KEY`). Unpacked shows only when all picked items track the same unit (the number rule of the first design, Q3 / B10) |
| P2 | How many PRs? | **Three.** PR A server: amounts and logs in `bulkUpdateItems`. The local Dexie batch is web, so it goes in PR C, not PR A. PR B web: all visual polish and Esc, no server change, can merge any time. PR C web: the amount inputs and the local Dexie amounts and logs; released only after PR A is live on Railway |
| P3 | In Select mode, does row 2 stay? | **Keep it.** Row 2 (sort, filters, search, Select) stays, so the person can filter and then Select all |
| P4 | What does Esc do? | Text in the search field: Esc clears the search (as today). Search empty, or the focus anywhere else: Esc ends Select mode. An open dialog closes first; Select mode stays. Owner's words: "in bulk edit mode, when the search is empty, pressing esc could exit the select mode" |
| P5 | Where is the location switcher on desktop? | FYI from the owner: on desktop the switcher is in the sidebar, not in the top bar (row 1 has the `lg:hidden` copy only) |
| P6 | Row 2 on the Settings item tabs scrolls with the list. Fix it? | **Yes.** "Add to design guide and fix inconsistency: all toolbars should not scroll away with the list." Fix in PR B, plus a design guide rule |

## Defaults (main session; the owner saw them and did not object)

| Topic | Default |
|---|---|
| The model row styles | the shopping cart page. Row 1 = `Toolbar` default (surface background, `border-b-2`). Row 2 = no background, no border, then a 1px `h-px bg-accessory-default` line. One shared component for the header rows; the rule in the design guide |
| `/`, every width | row 1 = switcher (`lg:hidden`), `ViewToggle`, Add. Row 2 = sort, direction, relations, filters, search, Select at the end |
| shelf / vendor / recipe detail views | row 1 = switcher (`lg:hidden`), Back, title, settings link. Row 2 = sort … search, Select |
| Select mode | the bulk edit bar REPLACES row 1: info text, Select all, Cancel, Edit. The bottom `SelectModeBar` row goes away. All buttons default size. Select all is `neutral-outline` (like Cancel), not ghost |
| The bulk dialog | Target / Refill in the same grid as quick edit, through one shared component. All three headings ("At {location}", Stock Settings, Advanced Stock Settings) are centered with lines (the Info tab style), through a new shared `SectionHeading`. It also replaces the private copies (`ItemForm`, `NewItemDialog`, `TagTypeSection`, the shelf filters page) where the look is the same |
| Design guide rule | a heading that folds = a left-aligned accordion title with a chevron (quick edit). A heading that does not fold = centered with lines (Info tab, bulk dialog) |
| PR C | Packed / Unpacked at the top of "At {location}", above Target / Refill, in the same grid as quick edit. Unpacked only for consumable items (as quick edit) |

## Decisions made while writing the design (from reading the code)

These are not owner answers. Each is in the design with its reason. The owner may change them.

| # | Decision | Why |
|---|---|---|
| D1 | Packed and Unpacked are **location fields** (`stock`), so a household `member` who is a participant here may set them too | Quick edit already lets a participant set them (`upsertItemStock` asks `participant`). Owner answer O4 of the first design gives a member the "At {location}" fields |
| D2 | **Packed** needs no same-unit check. **Unpacked** goes through the same-unit rule (check 9b) | Packed is always a count of packages. Unpacked is in the tracking unit (`unpackedUnit` in `QuickUpdateDialog.tsx` l.518), so "2" means 2 g for one item and 2 ml for another |
| D3 | `stock` with Packed or Unpacked may NOT go with `stockConversions` (refused) | The conversions exist only for Consumable off, which rewrites Unpacked. The web locks every number while Consumable changes (B12), so this is never sent. Refusing it keeps the log rule simple: one log per item, from one write |
| D4 | For an item that ends not consumable: Unpacked must be 0 and Packed a whole number | Quick edit floors Packed for such an item (`normalizePacked`), and `checkStockConversions` already refuses a non-zero Unpacked |
| D5 | The Settings item tabs keep row 2 on screen with `position: sticky`, not a portal into `LayoutInnerPages` | One wrapper class on four pages. A portal slot needs a context in four detail layouts |
| D6 | Esc ends Select mode only when nothing else used the key (`event.defaultPrevented` is false) | Radix dialogs and menus mark the Escape they use. The search field marks the Escape that cleared text. One rule covers all three cases of P4 |
