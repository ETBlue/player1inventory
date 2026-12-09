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

## Follow-up after #577 (branch `fix/token-names-and-cloud-shots`)

The owner closed gaps 1 to 3 and asked that every new token name follow the existing
naming rule (group, then role, then an optional variant; see
`apps/web/src/design-tokens/CLAUDE.md`, *Token names*).

| Gap | Proposed in #577 | Done | Naming rule it follows |
|---|---|---|---|
| 1, Cooking `<mark>` | `--highlight-background` | `--background-highlight` (light `oklch(92% 16% 95)`, dark `oklch(40% 14% 85)`), `bg-background-highlight` | group `background`, new variant word `highlight`, like `base` / `surface` / `elevated` |
| 2, checkout veil | `--veil` | no new token: `bg-overlay`. The veil does the job of the backdrop (a see-through layer that says the content under it cannot be used now) | `--overlay` is one of the two bare names |
| 3, element opacity | `--opacity-disabled`, `--opacity-dimmed`, `--opacity-dragging` | a new group, `--opacity-disabled` (50%), `--opacity-muted` (80%, the existing variant word instead of "dimmed"), `--opacity-dragging` (90%) | group `opacity`, then the state |

No opacity scale existed before: not in `design-tokens/`, not in a Tailwind config (the
app has none; Tailwind v4 reads `@theme`), not in the design guide.

### Element opacity, place by place (measured 2026-12-09: 39 uses in 25 files)

| Uses | Was | Now |
|---|---|---|
| 13 disabled controls (`button`, `checkbox`, `input`, `radio-group`, `switch`, `select` ×2, `dropdown-menu` ×3, `DescriptionField`, `FilterStatus`, `ItemFilters`) | `opacity-50` | `opacity-disabled` |
| a recipe badge that cannot be pressed (`routes/items/$id/recipes.tsx`), a recipe badge a Not consumable rule turns off (`shelves/$shelfId/filters.tsx`) | `opacity-50` | `opacity-disabled` |
| inactive cards (`card.tsx`, `ItemCard` ×2) and the unavailable recipe card (`cooking.tsx`) | `opacity-80` | `opacity-muted` |
| the dragged row (`LocationList`, `shelves/index.tsx`) | `opacity-90` | `opacity-dragging` |
| check marks shown or hidden (`LocationSwitcher`, `HouseholdSwitcher`), `hover:opacity-100` | `opacity-0` / `opacity-100` | unchanged: not a level |
| 3 comments (`GroupCard`, `StockProgressRow`, `ItemStockSummary`) | text | unchanged |

**Known gaps, allowed in the guard with their reasons (`OPACITY_ALLOWED`):**

| Place | Value | Why it did not move |
|---|---|---|
| `components/ui/button.tsx`, a button at rest | `opacity-90` | the known contrast defect; it has its own fix plan (`e2e/helpers/axe.ts`, REMOVAL CONDITION) |
| `components/ui/dialog.tsx`, the close icon | `opacity-75` | an icon level; no token |
| `components/ui/dropdown-menu.tsx`, a shortcut text | `opacity-60` | an icon level |
| `components/ui/select.tsx`, the chevron | `opacity-50` | an icon at rest, not disabled |
| `EntitySwitcher`, `LocationSwitcher`, `HouseholdSwitcher`, chevrons | `opacity-70` | icon levels |
| `components/ui/label.tsx`, a label next to a disabled control | `peer-disabled:opacity-70` | 0.7, not 0.5: moving it changes how it looks; needs a visual check |
| `routes/cooking.tsx`, an item of an open recipe that is not stocked | `opacity-50` | 0.5, but the recipe card uses 0.8 for the same meaning; needs an owner decision |

### A bug the screenshots found: `dark:` never followed the app theme

The app has no `@custom-variant dark`, so Tailwind's `dark:` follows the operating
system's colour scheme, not the app's `.dark` class. The before screenshot of Cooking in
the app's dark mode (on a light system) shows the light `bg-yellow-100`, not
`dark:bg-yellow-800`. That was the only `dark:` in `apps/web/src`. Now there are none, and
the guard fails on a new one. The design guide (*Tokens › Theming*) said `dark:` was fine
for one-off cases; it now says never.

The new dark highlight first showed black text on the dark background, because a browser
draws `<mark>` text black. The `<mark>` now has `text-foreground-emphasized`.

A possible next step: one icon token (`--opacity-icon`, about 70%) for the four chevrons,
the close icon and the shortcut text. Not done: the values differ (50 to 75), so it would
change how they look.

## Follow-up after #582 (branch `fix/icon-and-card-opacity`, 2026-12-10)

The owner's words:

1. "let's give all icons in buttons (or actionable element like expandable/collapsible
   heading) the same opacity-75. for icons elsewhere, the opacity may be different depends
   on the context. so there shouldn't be an universal icon opacity across the app. add this
   rule to design guide"
2. "cooking page recipe card with no stock should share the same opacity as item card. and
   the opacity should be the same as inactive item card in pantry page"

### Icons in actionable elements

**Review of #583 (owner, 2026-12-10): 90%, not 75%.** "set --opacity-icon-actionable back
to 90% please, sorry for the wrong direction". The first round used the "opacity-75" of the
request; the token is now 90%.

A new token, `--opacity-icon-actionable` (90%), named by the rule: group `opacity`, role
`icon`, context `actionable`. Not `--opacity-icon`: that name would read as one icon level
for the whole app, which the owner ruled out. Not a Tailwind number (`opacity-90`): the rule since
#582 is no opacity numbers in a component, and a token keeps the value in one place.

It is set in two places, never on an icon:

| Place | Covers |
|---|---|
| `components/ui/button.tsx`, `[&_svg]:opacity-icon-actionable` | every `Button`, and every link built with `buttonVariants` or `asChild` |
| `index.css`, `@layer base`, `:where(…) svg` | a plain `<button>` (Radix triggers, the dialog close, the accordion heading, drag handles), a toggle badge (`role="button"` with `aria-pressed`), a `<summary>`, a link in a `<nav>` (the sidebar and the bottom bar) |

Left out on purpose: a checkbox, radio or switch (their mark is the state), a clickable
card (`role="button"` with no `aria-pressed`: `GroupCard`, `VendorCartCard`; its icons
describe the content), menu items.

| Gap in the list above | Was | Now |
|---|---|---|
| `components/ui/dialog.tsx`, the close button | the whole button `opacity-75`, `hover:opacity-100` | the icon at 90% by the base rule; no hover change |
| `components/ui/select.tsx`, the chevron | `opacity-50` | 90% by the base rule (the trigger is a button) |
| `EntitySwitcher`, `LocationSwitcher`, `HouseholdSwitcher` chevrons | `opacity-70` | 90% by the base rule or by `Button` |
| `components/ui/dropdown-menu.tsx`, the shortcut text | `opacity-60` | unchanged: text, not an icon, in a menu item. Still allowed in the guard |

New guard: `lib/iconOpacity.guard.test.ts` (the token value, the base rule's selector, the
`Button` class, and no component sets the token by hand). A raw opacity number on an icon
already fails `colorTokens.guard.test.ts`.

### Dimmed cards

The Pantry inactive card uses `opacity-muted` (0.8) on its header and content. The Cooking
recipe card with nothing stocked here already used `opacity-muted` (0.8) since #582. The
Cooking recipe item not stocked here was the odd one: its wrapper added `opacity-50`, and
`ItemCard` dims a row not stocked here with `opacity-muted` too (such a row reads
inactive), so it showed at 0.5 × 0.8 = 0.4. Pantry's value wins: the wrapper now adds no
opacity, and the item shows exactly like the Pantry inactive card. A test in
`routes/cooking.test.tsx` checks one dimmed layer only.

**Review of #583 (owner, 2026-12-10): one way, too.** "either whole card or text & bar
works, just be consistent". The recipe card dimmed the WHOLE card (background too); the
item cards dim only their header and content. Chosen: text and bar for all three. The
recipe card's `opacity-muted` moved from `Card` to its `CardContent`, one line in
`cooking.tsx`. The other way (the whole card) would change `ItemCard`, which every item
list uses. The test now also fails when a dimmed layer carries the card background
(`bg-…`).

### Known gaps left

| Place | Value | Why |
|---|---|---|
| `components/ui/button.tsx`, a button at rest | `opacity-90` | the known contrast defect, its own fix plan. An icon in a button at rest is 0.9 × 0.9 = 0.81 until it is fixed |
| `components/ui/label.tsx`, a label next to a disabled control | `peer-disabled:opacity-70` | needs a visual check before it moves to `opacity-disabled` |
| `components/ui/dropdown-menu.tsx`, the shortcut text | `opacity-60` | text, not an icon |
