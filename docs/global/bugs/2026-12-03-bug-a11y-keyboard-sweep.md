# Bug: keyboard and screen reader defects (a11y sweep, 2026-12-03)

## Bug description

A sweep of `apps/web/src` for controls that work with a mouse but not with a keyboard,
or whose state a screen reader cannot hear. It started from the shelf Filters badge bug
(branch `fix/shelf-filter-badges-keyboard`, which owns `filters.tsx`; not touched here).

| Where | Symptom | Who |
|---|---|---|
| Settings › Tags, a tag that can be dragged | Tab reaches the tag, but Enter starts a drag. There is no key that opens the tag page | owner, manager (local mode: everyone) |
| Settings › Tags, a tag that cannot be dragged | the tag takes no focus at all. Only a mouse can open it | a household `member` (every tag); everyone for a child tag (depth ≥ 1) |
| Settings › Tags | `id="dnd-instructions"` is repeated once per tag type card, and the text says Enter picks a tag up | screen reader users |
| Pantry, shelf, cart and settings item lists (`ItemListToolbar`): Toggle relations, Toggle filters, Toggle search | on or off is shown by color only | screen reader users |
| Cooking (`CookingControlBar`): Toggle search | the same | screen reader users |
| Onboarding items browser (`TemplateItemsBrowser`): Filters, Search | the same | screen reader users |

The full list of what was checked, with the places that needed no fix, is in the
sweep's inventory (in the PR description).

## Root cause

| Bug | Cause |
|---|---|
| draggable tag, Enter | dnd-kit's `KeyboardSensor` starts a drag on Enter AND Space by default. Its `onKeyDown` is spread on the same wrapper whose child (`TagBadge`) opens the page on click, so Enter never reached a "click" |
| tag that cannot be dragged | when drag is off, the wrapper gets no dnd-kit `attributes`, so it loses `role="button"` and `tabIndex 0`. `TagBadge` is a `<div>` with `onClick` only. Biome's a11y rules do not look inside a component like `Badge`, so lint never saw it |
| repeated id | the instructions `<p>` with a fixed id sat inside `DroppableTagTypeCard`, which renders once per tag type |
| toggles | the buttons changed only their `variant` (`neutral` vs `neutral-ghost`), and the label ("Toggle filters") stays the same, so nothing said the state |

## Fix applied

| Bug | Fix |
|---|---|
| draggable tag, Enter | `DraggableTagBadge` spreads `dragListeners`: dnd-kit's `listeners` with its own `onKeyDown` first. Enter opens the tag page while no drag runs (`!isDragging`, no repeat). Any other key, and Enter during a drag, goes on to dnd-kit, so Space still picks up and Enter still drops |
| tag that cannot be dragged | it is a real `Link` to `/settings/household/tags/$id`. A member gets a link (reading the tag page is allowed), not a button |
| repeated id | `useId()` per card, passed to each tag as `instructionsId`. Text: "Press Enter to open a tag. Press Space to pick up a tag, use arrow keys to move it, and press Space or Enter again to drop it." |
| toggles | `aria-pressed` on all six buttons |

Why not a `<button>` for the drag wrapper: `TagBadge` renders a `<div>`, which is not
allowed inside a `<button>`, and a native button fires `click` on Space, which would open
the page at the same moment dnd-kit picks the tag up. Why not a separate grip handle
(like Settings › Locations and Shelves): it changes the look of the compact tag badges.

## Test added

| Test | What it proves |
|---|---|
| `apps/web/src/routes/settings/household/tags/index.keyboard.test.tsx` (5) | manager and member can Tab to a top-level tag and a child tag and open it with Enter; a manager's Space picks a tag up and Enter then drops it without opening the page |
| `apps/web/src/routes/settings/household/catalogReadOnly.test.tsx` | selector changed from the fixed id to `[aria-roledescription="sortable"]`; still 1 for a manager, 0 for a member |
| `ItemListToolbar.stories.test.tsx` (+3), `CookingControlBar/index.stories.test.tsx` (+1), `TemplateItemsBrowser.stories.test.tsx` (+2) | each toggle's `aria-pressed` flips on a press |
| `e2e/tests/settings/tags.spec.ts`, *user can open a tag from the keyboard on the tags list* (local and cloud) | in a real browser, with dnd-kit's sensor active, Enter on a focused tag opens its page |

Mutation checks (each went red):

| Mutation | Red test |
|---|---|
| Enter branch removed (`false`) | *household manager can open a top-level tag with the keyboard* |
| `!isDragging` removed | *household manager picks up a tag with Space and drops it with Enter* (path became the tag page) |
| the `Link` replaced by a `div` with `onClick` | 3 tests: member top-level, member child, manager child (*No Tab stop shows the tag*) |
| each of the six `aria-pressed` pinned to `false` | the matching toggle test, 6 of 6 |

## Known gaps (fixed)

The sweep left four gaps open. All four are fixed on branch `fix/a11y-remaining-gaps`;
see `docs/global/bugs/2026-12-03-bug-a11y-remaining-gaps.md`.

| Gap | State |
|---|---|
| `GroupCard`: `aria-label={name}` hid the counts from a screen reader | fixed |
| Cooking: the recipe chevron had no `aria-expanded` | fixed |
| `ItemCard`: the badge key handlers had no `event.repeat` check | fixed (they use `pressOnEnterOrSpace`) |
| `LoadingSpinner`: no role and no text | fixed |

## PR / commit

Branch `fix/a11y-keyboard-sweep`: `765a246b` (tags), `9ee45858` (toggles). PR: #480.
