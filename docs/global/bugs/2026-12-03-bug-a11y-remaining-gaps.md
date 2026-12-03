# Bug: four remaining a11y gaps (2026-12-03)

These four were left open as known gaps by the keyboard and screen reader sweep
(`docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md`, PR #480). The owner asked to
fix all of them.

## Bug description

| # | Where | Symptom | Who |
|---|---|---|---|
| 1 | Pantry group views (tag, vendor, recipe, shelf): `GroupCard` | a screen reader hears only the group name. It does not hear the totals ("5 / 9 pack") or the counts ("2 / 5 active", "1 empty", "1 low stock") | screen reader users |
| 2 | Cooking: the recipe expand button (chevron) | the label changes from "Expand X" to "Collapse X", but the button has no `aria-expanded`, so it does not say that it opens a region, or whether that region is open | screen reader users |
| 3 | `ItemCard`: the tag, vendor and recipe badges (filter toggles) | a held Enter or Space presses the badge again and again, so the filter flips on and off | keyboard users |
| 4 | `LoadingSpinner` (page loading) | the spinner has no text and no role. A screen reader says nothing while a page loads | screen reader users |

## Root cause

| # | Cause |
|---|---|
| 1 | `aria-label={name}` on the clickable `CardContent`. An `aria-label` replaces the whole accessible name, so the visible text inside the button is not read |
| 2 | the `Button` only got a translated `aria-label`. Nobody added `aria-expanded` |
| 3 | the three badges had their own copy of the Enter / Space handler. It has no `event.repeat` check. `pressOnEnterOrSpace` (`apps/web/src/lib/pressKeys.ts`) has one, but `ItemCard` did not use it |
| 4 | `LoadingSpinner` renders only a `Loader2` icon in a `div` |

## Fix applied

| # | Fix |
|---|---|
| 1 | `GroupCard`'s button has `aria-labelledby` (the title) and `aria-describedby` (the totals line and the counts line), and no `aria-label`. The NAME is still the group name only, so `getByRole('button', { name, exact: true })` (E2E `PantryPage.getGroupCard`) still matches. A screen reader says the description after the name, for example "Pasta, button, 5 / 9 pack 2 / 5 active 1 empty". The `·` between counts is `aria-hidden`, and a `{' '}` before each part keeps the words apart in the description (jsdom and browsers join inline spans with no space; a whitespace node in a flex row adds no visible space) |
| 2 | the chevron `Button` has `aria-expanded={isExpanded}`, and `aria-controls="recipe-items-{recipe.id}"` only while the item list is rendered. The list `div` got that id. When collapsed the list is not in the DOM, and an `aria-controls` id that points at nothing is not a valid reference |
| 3 | the three `onKeyDown` copies in `ItemCard` are replaced by `pressOnEnterOrSpace(() => onXClick(id))` |
| 4 | `LoadingSpinner` is an `<output>` (implicit role `status`; Biome's `useSemanticElements` asks for `<output>` over `role="status"` on a div), the `Loader2` icon is `aria-hidden`, and a `sr-only` span says `common.loading` ("Loading…" / 「正在載入…」, new key). No caller wraps the spinner in its own status region, so nothing is said twice |

Options that were not chosen for gap 1:

| Option | Why not |
|---|---|
| remove the `aria-label` only | the accessible name becomes the whole card text ("Pasta 5 / 9 pack 2 / 5 active…"), so every locator by exact name breaks (E2E `getGroupCard` uses `exact: true`; 3 unit tests read the names) |
| a translated `aria-label` with the counts | a second copy of every count text to keep in step with the visible one, and the same locator break |

Callers and tests that changed because of the fixes:

- The three pantry group view tests listed card names from `[role="button"][aria-label]`. They now read `[role="button"][aria-labelledby]` and the text of the labelling element.
- A page can now hold more than one `status` region while it loads (gap 4). Two tests in `routes/index.stories.test.tsx` and the offline banner scan in `e2e/tests/a11y.spec.ts` (pwa only) looked for THE status region; they now find the one that says "Offline". Before the change to the story test, the full web suite failed there with `Found multiple elements with the role "status"`.

## Test added

| # | Test | Mutation | Red message |
|---|---|---|---|
| 1 | `GroupCard.test.tsx`, *user with a screen reader hears the totals and counts after the group name* | `aria-describedby` removed | `expect(element).toHaveAccessibleDescription()` … `Received:` (empty) |
| 2 | `cooking.test.tsx`, *user with a screen reader hears whether a recipe is expanded* | `aria-expanded` removed | `expect(element).toHaveAttribute("aria-expanded", "false")` |
| 2 | the same | the list's `id` removed | `AssertionError: expected null not to be null` |
| 3 | `ItemCard.test.tsx`, *user holding Enter or Space on a badge presses it once, not once per repeat* (keydown, then two keydowns with `repeat: true`) | `if (event.repeat) return` removed from `pressOnEnterOrSpace` | `expected "vi.fn()" to be called 2 times, but got 6 times` (the same message before the fix) |
| 4 | `LoadingSpinner.test.tsx` (new), *user with a screen reader hears that the page is loading*; the story smoke test also checks the status text | `<output>` changed to `<div>` | `Unable to find an accessible element with the role "status"` |
| 4 | the same | the `sr-only` span removed | `expect(element).toHaveTextContent()` |

## PR / commit

PR #484 (`fix/a11y-remaining-gaps`): `bd606dbc` (GroupCard), `571abc25` (cooking), `fdff7d37` (ItemCard), `b382c6ae` (LoadingSpinner).
