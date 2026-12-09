# Colour tokens audit (2026-12-09)

Owner rule, 2026-12-09: **"Always use design tokens and follow the design guide. Never
customise a colour (no raw hex/rgb, no Tailwind palette colours like `bg-gray-500`, no
one-off opacity tricks outside the tokens)."** The rule is in the design guide (*Tokens ›
Colors*, *Always use design tokens*) and in `apps/web/src/design-tokens/CLAUDE.md`. Branch
`fix/specific-wording-and-tokens`.

## How the audit was done

Over `apps/web/src`, without `design-tokens/`, tests, stories, `test/` and `generated/`:

| Search | What it finds |
|---|---|
| `#[0-9a-fA-F]{3,8}`, `rgba?(`, `hsla?(`, `oklch(` | raw colour values |
| `(bg\|text\|border\|ring\|fill\|stroke\|…)-(gray\|red\|yellow\|…)-NNN`, `-white`, `-black` | Tailwind palette colours |
| `(bg\|text\|border\|…)-<token>/NN` | an opacity added to a colour |
| `(bg\|text\|…)-[#…]`, `-[rgb(…)]` | arbitrary colour values |
| `style={{ color … }}` | inline colours |
| `opacity-NN` | element opacity (not a colour; listed for the record) |

The searches now run as a test: `apps/web/src/lib/colorTokens.guard.test.ts`.

## What was found

| # | Place | Found | Done |
|---|---|---|---|
| 1 | `components/ui/dialog.tsx` (the `Dialog` backdrop) | `bg-overlay/50` | **fixed**: `bg-overlay`; the token carries the alpha |
| 2 | `components/ui/alert-dialog.tsx` (the `AlertDialog` backdrop) | `bg-overlay/50` | **fixed**: the same |
| 3 | `components/notes/NotesPanel/NotesPanel.tsx` (the top bar notes panel backdrop) | `bg-overlay/50` | **fixed**: the same |
| 4 | `design-tokens/theme.css`, dark `--overlay` | `oklch(90% 4% 85)`: a LIGHT grey under a dark page | **fixed**: `oklch(5% 2% 85 / 60%)`, a near-black veil. Light is unchanged in look (`oklch(60% 4% 85 / 50%)` = the old value at `/50`) |
| 5 | `routes/cooking.tsx`, the search match `<mark>` | `bg-yellow-100 dark:bg-yellow-800` | **known gap 1**: no highlight token. Proposed: `--highlight-background` (light about `oklch(92% 12% 95)`, dark about `oklch(40% 10% 95)`), `bg-highlight-background`. Allowed in the guard with this reason |
| 6 | `routes/shopping/$vendorId.tsx`, the veil over the cart while checkout reads it again | `bg-background-surface/50` | **known gap 2**: no veil token. Proposed: `--veil` (the surface colour with alpha 50%, light and dark), `bg-veil`. Allowed in the guard with this reason |
| — | `components/shared/LocationSwitcher/LocationSwitcher.tsx` | `#787062` | in a COMMENT (an axe measurement), not code: nothing to fix. The guard skips comments |
| — | `bg-transparent`, `border-transparent`, `text-current`, `fill-current`, `stroke-current` (about 25 places) | | not colours: allowed |
| — | `text-[10px]`, `text-[length:inherit]` | | sizes, not colours |

**No raw hex, rgb, hsl or oklch value is used in a component.** All raw values are in
`design-tokens/`.

## Element opacity (known gap 3)

`opacity-NN` is on 39 places (measured 2026-12-09): disabled controls in `components/ui/`
(`opacity-50`, the shadcn default), dimmed cards (`ItemCard` and Cooking `opacity-80`,
`GroupCard` and `ItemStockSummary` `opacity-75`), a dragged row (`opacity-90`), menu
checks (`opacity-0` / `opacity-100`). It changes how strong an element looks, not its
colour, so the guard does not check it. It is still a number chosen per place.

Proposed tokens, one per meaning, if the owner wants them: `--opacity-disabled` (0.5),
`--opacity-dimmed` (0.8), `--opacity-dragging` (0.9), as Tailwind `opacity-disabled` and
so on. Not done here: about 39 places, and each needs a look at its meaning.

## Before and after (the backdrop)

| Mode | Before | After |
|---|---|---|
| Light | `bg-overlay/50` over `oklch(60% 4% 85)`: grey veil | `bg-overlay` = `oklch(60% 4% 85 / 50%)`: the same look |
| Dark | `bg-overlay/50` over `oklch(90% 4% 85)`: a light haze that washed the dark page out | `oklch(5% 2% 85 / 60%)`: the page under a dialog or the notes panel is darker, and the dialog stands out |

The dialog and the notes panel backdrop were already the same token and opacity (`/50`)
before this change; now the opacity lives in the token, so they cannot drift apart. A test
in `components/notes/NotesPanel/NotesPanel.test.tsx` checks that both use `bg-overlay` with
no opacity modifier.
