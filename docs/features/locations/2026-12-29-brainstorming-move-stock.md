# Move stock: brainstorming log

Design: [`2026-12-28-move-stock-design.md`](2026-12-28-move-stock-design.md). PR #750.

## The request (owner, 2026-12-28)

- Move an amount of an item's stock from one location to another, in one action.
- Between all locations the person can use, not only into sub-locations (House → Car,
  House → House › Go bag, Car → Office).
- The dates come along. Date mode: the `dueDate`. "Days from purchase" mode: the target
  counts from the source's purchase date, not from the move.
- Why: checkout always stocks the root location (W2b, #749), and people then move stock
  to bags by hand. Today that is two unrelated edits, and no date is carried.

## Questions and answers (owner, 2026-12-29)

| # | Question | Options offered | Agent's recommendation | Owner's answer |
|---|---|---|---|---|
| MQ1 | Which role is needed to move? | A. `participant` at both. B. `organizer` at the source. C. `participant` at the source, `viewer` at the target | A | **A** |
| MQ2 | The target already has the item with a different date. Which date wins? | A. The earliest. B. The target's. C. The moved stock's. D. Ask each time | A | **D** |
| MQ3 | The target has never held the item. What target and refill level? | A. None (0). B. Copy from the source. C. Ask in the dialog | A | **C** |
| MQ4 | The item is inactive at the target. | A. Turn it on. B. Refuse | A | **Own answer:** inactive items can hold stock. Tell the person, and let them choose to make it active or keep it inactive |
| MQ5 | Where is the Move button? | A. Quick edit dialog and the Stock tab. B. Only the Stock tab. C. A plus bulk move now | A | **A** |
| MQ6 | How is the amount entered? | A. Packed and unpacked fields. B. One total | A | **A** |
| MQ7 | Does a move count as "checked"? | A. Yes, at both. B. No. C. Only at the target | A | **A** |

## Decisions that follow from the answers

- **MQ2.** The dialog shows three radio buttons, each with the date it gives: "Keep the
  earliest", "Keep {target}'s date", "Use the moved stock's date". "Keep the earliest" is
  picked at first, because it is the safe one. The dialog does not ask when the dates are
  the same, when the item tracks no expiry, or when the target holds 0. In "days from
  purchase" mode the choice picks the purchase date, and each choice shows the expiry it
  gives. The server works out the date itself from the choice.
- **MQ3.** Two number fields, target and refill level, both 0 at first. Shown only when
  the target has no row for the item. The new row is active.
- **MQ4.** A line says the item is not active at the target, with a checkbox "Make {item}
  active at {location}", off at first. A hint says that an inactive place shows no expiry
  or low stock warning. The move works either way.
- **"Inactive with stock" in the rest of the app** (checked in the code): the Pantry lists
  it in the inactive section with its amount; the total view counts its amount but not its
  date or status; the location warnings ignore it (so no Expiring warning); Shopping never
  lists it as a need; cooking "Take from" (#749) still offers it; a group still counts its
  amount. No code change is needed for this; the hint covers the one thing a person can
  miss.

## Rationale

- `participant` at both places matches every other stock edit.
- Asking for the date (MQ2) and the target (MQ3) adds fields to the dialog, but only in
  the cases where the answer is not clear. Most moves (into an empty bag) show neither.
- Keeping an inactive place inactive by default respects the person's earlier choice.
