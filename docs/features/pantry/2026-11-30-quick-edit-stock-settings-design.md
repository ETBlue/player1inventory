# Design: stock settings in the quick edit dialog

Date: 2026-11-30. Status: approved by the owner (2026-11-30).
Brainstorming log: `2026-11-30-brainstorming-quick-edit-stock-settings.md` (same folder).
Branch: `feature/quick-edit-stock-settings`, from `develop` at `f2b571f3`. Web only. No
server, GraphQL or Dexie change.

## The problem

The quick edit dialog (the pantry's quick update) is the place people use most. To change
whether an item is consumable, its package unit or its consume amount, they must open the
item, go to the Info tab, change it, and come back.

## What the user gets

- A **Stock settings** section at the bottom of the quick edit dialog, closed each time the
  dialog opens. One tap opens it. It holds the three fields of the Info tab's *Stock
  Settings* block: **Consumable**, **Package unit**, **Consume amount**.
- The dialog reacts at once, like the Info tab: Consumable off hides the Opened row and
  "Expires on" (their values are kept); a new package unit changes the Packed row's unit.
- One Save, as today. When a setting was changed, a confirm dialog says first that the
  settings apply to every location of the household (local mode: to every location).
- A household member who may change the stock but not the catalog sees the three settings
  read-only.

## What the developer gets

- The three fields come from one place, shared with `ItemForm`, so the dialog and the Info
  tab cannot drift apart (see *Shared fields*).
- Cost: the quick update `onSubmit` grows from one write to up to two, and every caller of
  `QuickUpdateDialog` must pass the item settings write too.

## The dialog

| Topic | Decision |
|---|---|
| Fields | Consumable (switch), Package unit (text, with today's suggestions if `ItemForm` has them), Consume amount (`QuantityStepper`). Same labels, hints and validation as the Info tab |
| Place | a folded section below "Expires on", above Cancel and Save. Its trigger reads "Stock settings" and shows open or closed (`aria-expanded`) |
| Open or closed | **always closed** when the dialog opens. Nothing is remembered (owner answer 4) |
| Live effects | Consumable off: the Opened row and "Expires on" are hidden, their values kept. Package unit: the Packed row's unit label and its `aria-label` use the new unit. Consume amount: no other field changes |
| Read-only | in cloud, when `usePermissions()` says the caller may not edit the catalog: the three fields are read-only (like the catalog pages for a member), and the section can still be opened |
| Local mode | no roles: everything can be edited |

## Saving

1. Save is pressed.
2. If none of the three settings changed: write the stock, as today. Done.
3. If a setting changed: a confirm dialog opens.
   - Title: "Change settings for all locations?"
   - Text, cloud: "Consumable, package unit and consume amount are shared by every location
     in this household. The change applies to all of them." Local: "… shared by every
     location. The change applies to all of them."
   - Buttons: **Cancel** (back to the quick edit dialog, every value kept) and **Apply**.
4. Apply: write the item settings (`updateItem` with only the changed fields), then the
   stock (the existing write). Both use today's hooks.
5. A failed write: the dialogs stay open with every value kept and today's "not saved"
   message. Save again writes both again; both writes are safe to repeat.
6. A member (read-only settings) never sees the confirm dialog, because they cannot
   change a setting.

The confirm shows every time a setting changed, also when the household has one
location: the rule is about the data, not the number of locations.

## Shared fields

The Info tab renders these three fields inside `ItemForm`. The plan decides whether to
move them into a small shared component used by both, or to reuse `ItemForm` parts.
Whatever it picks, one test suite covers the fields' rules once.

## Tests

- Unit: the section starts closed; it opens; the live effects; Save with no setting change
  writes the stock only and shows no confirm; Save with a change shows the confirm; Cancel
  keeps the values and writes nothing; Apply writes the settings then the stock; a failed
  settings write and a failed stock write; a member sees read-only fields and no confirm;
  local mode wording.
- Stories: closed, open, read-only, not consumable, the confirm dialog.
- E2E, local and cloud: change the package unit in the quick edit dialog, Apply, open the
  item's Info tab and see it.
- Axe scans: the dialog with the section open, and the confirm dialog, light and dark.
- Mutation checks: open by default; the confirm skipped; the settings written when
  unchanged; the member's fields editable.
