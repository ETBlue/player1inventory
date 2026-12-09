# Dialog button audit (2026-12-09)

Owner request, 2026-12-09: improve the new access token dialog (Copy token next to the
token, a new Copy server URL, Done on the right), then find the button pattern of every
dialog and fix the ones that do not follow it.

The rules are in the design guide: `apps/design/src/content/docs/components/dialog.mdx`
(*Components › Dialog*). This file keeps the audit table behind them.

## How it was measured

Every `DialogFooter` and `AlertDialogFooter` in `apps/web/src` (no tests, no stories, no
`components/ui/`), plus the two dialogs with a `DialogContent` and no footer. Both footer
components are `flex justify-between gap-2`, so with two buttons the first is on the left
and the last on the right, and with ONE button it is on the left. No dialog makes its
footer buttons full width on a phone. There is no sheet or drawer component in the app.

## The majority pattern

- The way out (Cancel, Back, Don't copy) is first, on the left, `neutral-outline`.
- The main action is last, on the right, filled (`primary`, or `destructive` for a delete).
- Other actions sit between them, as outline buttons.
- Not full width on a phone; `flex-wrap` with three or more buttons.

37 of the 45 rows below followed it. "Done on the right" does not conflict with it: Done is the
action that ends the dialog after the work, so it belongs on the right with the other
main actions. 5 rows put a lone Done (or Done before a copy button) on the left, and 3
tag dialogs had their Save in the form body.

**Update after notes plan PR 6 (#569, merged at `24f853f2`).** That PR gave
`TagTypeInfoForm` an `onCancel`: with it, the form ends with Cancel on the left and Save on
the right. The Edit Tag Type dialog (row 43) uses it, so it follows the rule now. This PR
passes `onCancel` in the New Tag Type dialog too (row 44). Only Add Tag (row 45) is left.

**Update after #566 (branch `fix/tag-dialog-buttons`, owner request 2026-12-09).** All
three tag dialogs (rows 43 to 45) now put Cancel (left) and Save (right) in the
`DialogFooter`, the same as every other dialog. Save is `DialogSaveButton`
(`components/shared/DialogSaveButton`): the form's own Save, portalled into the footer,
`type="submit"` with the `form` attribute. `TagTypeInfoForm` and `TagInfoForm` take
`footerSlot`; `TagTypeInfoForm`'s `onCancel` (from #569) is gone, because each dialog draws
its own Cancel. No tag dialog is a gap any more.

## The table

| # | Dialog | File | Before | Matches |
|---|---|---|---|---|
| 1 | Copy offline data? (confirm), can copy | `components/global/PostLoginMigrationDialog/PostLoginMigrationDialog.tsx` | Don't copy · Copy into this household | yes |
| 2 | Copy offline data? (confirm), cannot copy | same | Done alone, on the LEFT | no, fixed |
| 3 | Copy offline data? (prompt), can copy | same | Don't copy · Copy | yes |
| 4 | Copy offline data? (prompt), cannot copy | same | Done alone, on the LEFT | no, fixed |
| 5 | The copy failed | same | Done alone, on the LEFT | no, fixed |
| 6 | Create household | `components/household/CreateHouseholdDialog/CreateHouseholdDialog.tsx` | Cancel · Create | yes |
| 7 | Invite someone (form) | `components/household/InviteDialog/InviteDialog.tsx` | Cancel · Create invite link | yes |
| 8 | Invite someone (link) | same | Done (left) · Copy link (right, filled) | no, fixed |
| 9 | Transfer ownership confirm | `components/household/MemberList/MemberList.tsx` | Cancel · Transfer | yes |
| 10 | Create a household (no household screen) | `components/household/NoHouseholdScreen/NoHouseholdScreen.tsx` | Cancel · Create | yes |
| 11 | Bulk edit | `components/item/BulkEditDialog/BulkEditDialog.tsx` | Cancel · Update | yes |
| 12 | Bulk edit, converted amounts | same | Cancel · Next | yes |
| 13 | Bulk edit, confirm | same | Cancel · Apply | yes |
| 14 | Add item | `components/item/NewItemDialog/NewItemDialog.tsx` | Cancel · Create "name" (only when Create is offered) | yes |
| 15 | Quick update | `components/item/QuickUpdateDialog/QuickUpdateDialog.tsx` | Cancel · Update | yes |
| 16 | Quick update, settings confirm | same | Cancel · Apply | yes |
| 17 | Add person (location) | `components/location/AddLocationPersonDialog/AddLocationPersonDialog.tsx` | Cancel · Add person | yes |
| 18 | New recipe | `components/recipe/NewRecipeDialog/NewRecipeDialog.tsx` | Cancel · New Recipe | yes |
| 19 | New access token (form) | `components/settings/AccessTokensCard/NewAccessTokenDialog.tsx` | Cancel · Create | yes |
| 20 | New access token (token shown) | same | Done (left) · Copy token (right, filled) | no, fixed |
| 21 | Import conflict | `components/settings/ConflictDialog/ConflictDialog.tsx` | Cancel · Skip · Replace · Clear (destructive), `flex-wrap` | yes |
| 22 | Copy to cloud? | `components/settings/DataModeCard/DataModeCard.tsx` | Cancel · Start fresh · Copy, `flex-wrap` | yes |
| 23 | Cloud has data | same | Cancel · Append · Replace, `flex-wrap` | yes |
| 24 | Sign out while offline | same | Cancel · Just sign out · Switch to offline | yes |
| 25 | Copy to this device? | same | Cancel · Skip · Copy, `flex-wrap` | yes |
| 26 | Enable cloud | same | Cancel · Enable | yes |
| 27 | Copy local data? | same | Cancel · No · Yes | yes |
| 28 | Import strategy | same | Cancel · Skip · Overwrite · Clear and import (all three filled) | yes (order); see *Other notes* |
| 29 | Import into which location? | `components/settings/ImportLocationDialog/ImportLocationDialog.tsx` | Cancel · Confirm, `flex-wrap` | yes |
| 30 | Add name (tag, vendor, recipe) | `components/shared/AddNameDialog/AddNameDialog.tsx` | Cancel · Add | yes |
| 31 | Delete confirm | `components/shared/DeleteButton/DeleteButton.tsx` | Cancel · Delete (destructive) | yes |
| 32 | Unsaved changes | `components/shared/UnsavedChangesDialog/UnsavedChangesDialog.tsx` | Cancel · [Discard · Save] | yes |
| 33 | Add shelf | `components/shelf/AddShelfDialog/AddShelfDialog.tsx` | Cancel · Add shelf | yes |
| 34 | Clear recipe filters? | `components/shelf/ClearRecipeFiltersDialog/ClearRecipeFiltersDialog.tsx` | Cancel · Remove and continue (destructive) | yes |
| 35 | Add to shelf (filter picks) | `components/shelf/ShelfFilterPicksDialog/ShelfFilterPicksDialog.tsx` | Cancel · Add | yes |
| 36 | Cart amount | `components/shopping/CartAmountDialog/CartAmountDialog.tsx` | Cancel · Save | yes |
| 37 | Cooking, Done confirm | `routes/cooking.tsx` | Back · Confirm | yes |
| 38 | Cooking, Cancel confirm | same | Back · Confirm | yes |
| 39 | Recipe amounts after a unit change | `routes/items/$id/index.tsx` | Cancel · Update | yes |
| 40 | Delete a parent tag | `routes/settings/household/tags/$id/index.tsx` | Cancel · [Keep children · Delete children (destructive)], the group stacks below `sm` | yes |
| 41 | Abandon cart | `routes/shopping/$vendorId.tsx` | Back · Confirm (destructive) | yes |
| 42 | Checkout | same | Back · Confirm | yes |
| 43 | Edit tag type | `components/tag/EditTagTypeDialog/EditTagTypeDialog.tsx` | Cancel alone in the footer; Save full width in the form body | no; #569 put Cancel and Save at the end of the form; `fix/tag-dialog-buttons` moved both into the footer |
| 44 | New tag type | `routes/settings/household/tags/index.tsx` | no footer; Save full width in the form body; no Cancel | no; #566 added Cancel at the end of the form; `fix/tag-dialog-buttons` moved both into the footer |
| 45 | Add tag | same | no footer; Save full width in the form body; no Cancel | no, fixed in `fix/tag-dialog-buttons` (Cancel and Save in the footer) |

(45 rows: 41 footers, the two branches of rows 1 to 4 counted apart, plus the two
dialogs with no footer.)

## What was fixed in this PR

| Rows | Fix |
|---|---|
| 20 | Copy token moved into the row of the token field, `neutral-outline`. New **Copy server URL** in the row of the Server URL field, with its own status line. Done is the one footer button, filled, `justify-end` |
| 8 | Copy link moved into the row of the link field, `neutral-outline`. Done is the one footer button, filled, `justify-end` |
| 2, 4, 5 | The lone Done gets `justify-end` |
| 44 | The New Tag Type dialog passes `onCancel={() => setNewTagTypeDialog(false)}` to `TagTypeInfoForm` (added by #569): Cancel on the left, Save on the right, in one row at the end of the form |
| 8, 20 | Owner feedback on the PR, 2026-12-09: the in-row copy buttons show only "Copy" / 「複製」 (`common.copy`), to make them narrower. Their `aria-label` keeps the full name ("Copy token", "Copy server URL", "Copy link"). Copy command sits under its text area, not in a row, so it keeps its text |

## The three tag dialogs (rows 43 to 45)

Fixed in `fix/tag-dialog-buttons` (see the second update above the table). Enter in a
field still saves: the footer Save is the form's submit button through the `form`
attribute. jsdom's user-event does not follow that attribute, so Enter is checked in E2E
(`e2e/tests/settings/tags.spec.ts`, *tag dialogs: Cancel and Save in the footer*). A form
with ONE text field (New Tag Type, Add Tag) still submits on Enter in jsdom, by implicit
submission, so the old unit test of Enter in New Tag Type still passes and was kept.

## Other notes

- Row 28 has three filled buttons on the right. The order follows the rule; the look
  does not say which one is the main action. Not changed.
- At 390 px a long value is cut at the edge of its field (the token, the invite link).
  Since the copy buttons show only "Copy", the server URL `http://localhost:4000/mcp` fits.
  The field selects the whole value on focus, so copying by hand still works.
