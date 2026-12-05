# Brainstorming: one style for Cancel in every top bar

Date: 2026-12-05. Branch: `feature/top-bar-cancel-style`.

## Owner request

"use the same button style for cancel across all top bars. add this rule to design guide"

## What was there

| Top bar | File | Cancel |
|---|---|---|
| Shopping cart | `apps/web/src/routes/shopping/$vendorId.tsx` | `destructive-ghost` (red ✕, no border) |
| Cooking | `apps/web/src/routes/cooking.tsx` | `destructive-ghost` |
| Select mode bar | `apps/web/src/components/pantry/SelectModeBar/SelectModeBar.tsx` | `neutral-outline` (grey, with a border) |

## Question

Which style should every top-bar Cancel use?

| Option | Look | Note |
|---|---|---|
| A. `destructive-ghost` (recommended) | red ✕, no border | already on the cart and cooking bars. Red says "you lose what you picked", which is true in all three bars |
| B. `neutral-outline` | grey ✕ with a border | the Select mode bar today. Two pages would change |
| C. `neutral-ghost` | grey ✕, no border | quiet. Three pages would change |

## Answer

Option A. Every top-bar Cancel uses `variant="destructive-ghost"` with the `X` icon. The
main action of the bar (Done, Edit, Save) stays the filled primary button.

Only the Select mode bar changes. Dialog footers (`AlertDialogCancel` and dialog Cancel
buttons) are not top bars and keep `neutral-outline`.

## Not changed

The onboarding template lists have a **Clear** button in their top bar
(`TemplateItemsBrowser`, `TemplateVendorsBrowser`, `neutral-outline`, `X`). It clears the
picks but does not leave a mode, so it is not a Cancel. It keeps its style until the owner
says otherwise.
