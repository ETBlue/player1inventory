# Design Tokens & Theme System

## Always use design tokens (owner rule, 2026-12-09)

**Always use design tokens and follow the design guide. Never customise a colour.** No raw
value (`#hex`, `rgb(…)`, `hsl(…)`, `oklch(…)`) outside this folder, no Tailwind palette
colour (`bg-gray-500`, `text-yellow-800`, `bg-white`, `text-black`), and no one-off opacity
on a colour (`bg-overlay/50`, `bg-background-surface/50`). A see-through colour is a token
with its alpha built in. A new need gets a new token here, with a light and a dark value.
Design guide: *Tokens › Colors*, *Always use design tokens*.

- **Guard:** `src/lib/colorTokens.guard.test.ts` reads every source file outside this
  folder (not tests, stories, `test/`, `generated/`; comments are skipped) and fails on a
  raw value, a palette class or an opacity modifier on a colour utility. Its `ALLOWED`
  list holds the known exceptions with their reasons; an entry no longer in the source
  fails too.
- **Audit and the known exceptions:** `docs/global/ui-polish/2026-12-09-colour-tokens-audit.md`.
- **The backdrop:** `--overlay` (`bg-overlay`) carries its alpha (light `oklch(60% 4% 85 /
  50%)`, dark `oklch(5% 2% 85 / 60%)`). `Dialog`, `AlertDialog` and the top bar notes panel
  all use `bg-overlay` with no `/50`. Until 2026-12-09 each added `/50`, and the dark value
  was a light grey (`oklch(90% 4% 85)`), which washed the dark page out.
- **The search highlight** (since the follow-up PR after #577): `--background-highlight`
  (`bg-background-highlight`), light `oklch(92% 16% 95)`, dark `oklch(40% 14% 85)`, on
  Cooking's search `<mark>`, with `text-foreground-emphasized` (the browser draws `<mark>`
  text black, which is dark on dark). It replaced `bg-yellow-100 dark:bg-yellow-800`, whose
  `dark:` half never followed the app theme (see the rule on `dark:` below).
- **The checkout veil** on the cart page uses `bg-overlay` (it was
  `bg-background-surface/50`): it does the same job as the dialog backdrop, a see-through
  layer that says the content under it cannot be used now.

## Token names

Every token name is **group, then role, then an optional variant**, with words the system
already has. Pick an existing word before you make a new one.

| Group | Pattern | Words in use |
|---|---|---|
| background | `--background-<layer>` | `base`, `surface`, `elevated`, `highlight` |
| foreground | `--foreground-<level>` | `muted`, `default`, `emphasized`, `colorless`, `colorless-inverse` |
| accessory | `--accessory-<level>` | `muted`, `default`, `emphasized` |
| importance | `--importance-<level>-<role>` | levels `primary`, `secondary`, `destructive`, `neutral`; roles `background`, `foreground`, `accessory` |
| status | `--status-<level>-<role>[-muted\|-emphasized\|-inverse]` | levels `ok`, `warning`, `error`, `inactive`; `-muted` and `-emphasized` on `accessory`, `-inverse` on `background` |
| tag | `--tag-<hue>-<role>[-inverse]` | 10 hues |
| opacity | `--opacity-<state>`, or `--opacity-<role>-<context>` | states `disabled`, `muted`, `dragging`; `icon-actionable` (role `icon`, context `actionable`) |

- `--overlay` and `--outline` are the only bare names (one token each, no family).
- The Tailwind mappings add the `--color-` prefix (`--color-background-highlight`), plus
  the shadcn aliases `--color-foreground`, `--color-accessory`, `--color-popover` and
  `--color-popover-foreground`, and the `--color-inventory-*` aliases of the status colours.
  These are aliases, not new names to copy.
- `highlight` is the one new variant word of the background group. No existing word meant
  "marks a match in a text".

## Element opacity (owner rule, 2026-12-09)

**Never pick an opacity number in a component.** Use the `--opacity-*` tokens, in their own
`@theme` block in `theme.css`. Tailwind reads the `--opacity-*` namespace, so they are
utilities: `opacity-disabled`, `disabled:opacity-disabled`, `opacity-muted`,
`opacity-dragging`. They are the same in light and dark mode.

| Token | Value | Use |
|---|---|---|
| `--opacity-disabled` | 50% | a control that cannot be used now (`disabled:`, `data-[disabled]:`), a badge that cannot be pressed |
| `--opacity-muted` | 80% | a card or row shown as inactive, or not available at this location |
| `--opacity-dragging` | 90% | the copy of a row that follows the pointer while it is dragged |
| `--opacity-icon-actionable` | 90% | an icon inside an actionable element (rule below) |

**Icons in actionable elements (owner rule, 2026-12-10).** Every icon inside a button, an
icon button, a link styled as a button, a toggle badge, a `<summary>`, a nav link or a
clickable expand/collapse heading shows at `--opacity-icon-actionable` (90%; it was 75% for one review round of #583, and the owner asked for 90%). **It is set in
two places only, never on the icon:**

- `components/ui/button.tsx`: `[&_svg]:opacity-icon-actionable` in `buttonVariants`, so a
  link built with `buttonVariants` or `<Button asChild>` gets it too.
- `index.css`, `@layer base`: `:where(button:not([role='checkbox'], [role='radio'],
  [role='switch']), [role='button'][aria-pressed], summary, nav a) svg`. A checkbox, radio
  or switch mark is the control's state, not an icon. A clickable card (`role="button"`
  with no `aria-pressed`: `GroupCard`, `VendorCartCard`) is left out: its icons describe the
  content. `:where()` and the base layer keep the rule weak, so a class on the icon wins.

**There is no app-wide icon opacity.** An icon outside an actionable element keeps the
level its context needs (or none). Menu items (`DropdownMenuItem`, `SelectItem`) are not in
the rule. `lib/iconOpacity.guard.test.ts` checks the token, the base rule, and that no
component sets the token by hand. A raw opacity number on an icon (`opacity-75`, `opacity-90`) fails
`colorTokens.guard.test.ts`, like any opacity number.

**Dimmed cards: one level, one way (owner rule, 2026-12-10).** An inactive Pantry card,
a Cooking recipe card with nothing stocked here, and a Cooking recipe item not stocked here
all use `opacity-muted` (80%) on the card's CONTENT, never on the card itself, so the card
background stays: `ItemCard` puts it on its header and content (`showsInactive`), and
`cooking.tsx` puts it on the recipe card's `CardContent` (until 2026-12-10 it was on the
whole `Card`). The test *user sees an unavailable recipe and an unavailable recipe item
dimmed like an inactive pantry card* (`routes/cooking.test.tsx`) fails when one of them
dims the whole card, dims twice, or not at all. The Cooking item gets it from `ItemCard` itself (a row not stocked
here reads inactive), so `cooking.tsx` adds no opacity of its own: a second layer would
stack (it was `opacity-50` × `opacity-muted` = 0.4 until 2026-12-10).

- `opacity-0` and `opacity-100` are fine: they show or hide a thing (a check mark), they
  choose no level.
- The guard checks it: `colorTokens.guard.test.ts` fails on `opacity-<number>` (with its
  variant prefix kept, so `disabled:opacity-50` is judged on its own). Its
  `OPACITY_ALLOWED` list holds the places with no token yet, each with its reason (the
  button at rest, the menu shortcut text, the disabled label). The audit doc lists them as
  known gaps.

## Design Tokens

Token system for theme, colors, shadows, and borders:

```
src/design-tokens/
  ├── theme.css      # OKLCH semantic color variables + @theme inline Tailwind mappings
  ├── shadows.css    # Shadow scale
  ├── borders.css    # Border definitions
  ├── index.css      # Imports all
  └── index.ts       # TypeScript exports (colors, statusColors, inventoryStates, backgroundLayers)
```

**Theme system:**
- `:root` defines OKLCH values for light mode semantic colors
- `.dark` overrides for dark mode
- `@theme inline` maps CSS variables to Tailwind utilities (e.g. `bg-background-base`, `text-foreground`, `bg-status-ok-background`)
- Two-layer approach preserves theming flexibility
- OKLCH format (`oklch(L% C% H)`) enables perceptually uniform contrast reasoning via the L channel
- L% values are calibrated for WCAG AA compliance (minimum 4.5:1 contrast ratio for text)
- All 10 hue colors are normalized to L=65% in light mode and L=75% in dark mode for visual balance and guaranteed AA contrast
- **Removed from prior system:** amber, lime, red, yellow — use orange/green/rose as nearest equivalents

**Background layers:**
Three-level system for surface elevation hierarchy:
- `--background-base` / `bg-background-base`: Base page background
- `--background-surface` / `bg-background-surface`: Toolbars, sticky headers, popovers
- `--background-elevated` / `bg-background-elevated`: Cards, panels, list items

Light mode: L=90% → L=95% → L=98% (progressively lighter in OKLCH)
Dark mode: L=10% → L=20% → L=30% (progressively lighter in OKLCH)

**Token categories:**

### Baseline (background / foreground / accessory)
- `--background-base/surface/elevated` — three elevation layers
- `--foreground-muted/default/emphasized/colorless/colorless-inverse` — text hierarchy
- `--accessory-muted/default/emphasized` — borders and decorative elements
- `--overlay`, `--outline` — the modal backdrop (alpha built in: `bg-overlay`, never `bg-overlay/50`) and focus rings

### Importance tokens (semantic CTA colors)
Five importance levels, each with three sub-variants:
- `--importance-primary-background` (base fill color)
- `--importance-primary-foreground` (text on foreground surface)
- `--importance-primary-accessory` (borders, muted fills)

Levels: `primary`, `secondary`, `destructive`, `neutral`

Tailwind classes: `bg-importance-primary-background`, `text-importance-primary-foreground`, `border-importance-primary-accessory`, etc.

### Status tokens
Four status levels, each with six sub-variants:
- `--status-ok-foreground` (text on surface)
- `--status-ok-background` (solid fill: badges, icons)
- `--status-ok-accessory-emphasized` (the packed part of a stock bar, count squares)
- `--status-ok-accessory` (borders, the card's edge stripe)
- `--status-ok-accessory-muted` (the unpacked part of a stock bar, subtle borders)
- `--status-ok-background-inverse` (tinted background for status cards)

Levels: `ok`, `warning`, `error`, `inactive`. The `inactive` level is a warm grey.

Lightness, in the order foreground, background, accessory-emphasized, accessory,
accessory-muted, background-inverse: light 40/60/70/80/85/97% (inactive 30/50/60/75/85/97%);
dark 85/75/65/60/50/30% (inactive 85/75/75/65/50/30%). Until 2027-01-01 there was a `-background-muted` variant; the owner's retune
replaced it with `-accessory-emphasized`. Design guide: *Tokens › Colors*, *Stock bar colors*.

Tailwind classes: `bg-status-ok-background`, `bg-status-ok-accessory-emphasized`, `text-status-ok-foreground`, `bg-status-ok-background-inverse`, etc.

### Tag colors
10 tag color presets, each with four sub-variants:
- `--tag-orange-background` → `bg-tag-orange-background` (fill — for solid tag badges)
- `--tag-orange-foreground` → `text-tag-orange-foreground` (colored text on neutral surface)
- `--tag-orange-accessory` → `border-tag-orange-accessory` (muted border)
- `--tag-orange-background-inverse` → `bg-tag-orange-background-inverse` (light tint background)

Tags: orange, brown, green, teal, cyan, blue, indigo, purple, pink, rose

### Inventory state mappings
Defined at the bottom of theme.css using `--color-` prefix for direct Tailwind consumption:
- `--color-inventory-low-stock` → alias for `--color-status-warning-background`
- `--color-inventory-expiring` → alias for `--color-status-error-background`
- `--color-inventory-in-stock` → alias for `--color-status-ok-background`
- `--color-inventory-out-of-stock` → alias for `--color-status-inactive-background`

## Badge & Button Variant System

**Badge variants** (`src/components/ui/badge.tsx`):
- Tag solid: `tag-orange`, `tag-brown`, `tag-green`, ..., `tag-rose` (10 total)
- Tag inverse: `tag-orange-inverse`, ..., `tag-rose-inverse` (light tint + colored border/text)
- Status solid: `ok`, `warning`, `error`, `inactive`
- Status inverse: `ok-inverse`, `warning-inverse`, `error-inverse`, `inactive-inverse`
- Importance solid: `primary`, `secondary`, `destructive`, `neutral`
- Importance outline: `primary-outline`, ..., `neutral-outline`

**Button variants** (`src/components/ui/button.tsx`):
Importance group: `primary`, `secondary`, `destructive`, `neutral` + `-outline`, `-ghost`, `-link` suffixes (16 variants)
Tag group: `tag-orange`, ..., `tag-rose` + `*-inverse` (20 variants)

**Sizes:** `xs`, `sm`, `default`, `lg`, `icon-xs`, `icon-sm`, `icon`, `icon-lg`

## Usage Examples

```tsx
// Background layers
<div className="bg-background-base">         {/* Page */}
  <div className="bg-background-surface">    {/* Toolbar/header */}
    <div className="bg-background-elevated"> {/* Card/list item */}

// Status-aware components
<Card variant="ok">        {/* bg-status-ok-background-inverse + green left bar */}
<Card variant="warning">   {/* bg-status-warning-background-inverse + orange left bar */}
<Card variant="error">     {/* bg-status-error-background-inverse + red left bar */}
<Card variant="inactive">  {/* bg-status-inactive-background-inverse + gray left bar */}

// Stock bars: packed stock uses -accessory-emphasized, unpacked stock -accessory-muted
<div className="bg-status-ok-accessory-emphasized" />
<div className="bg-status-warning-accessory-emphasized" />

// Tag badges use tag variants (inverse = light tint; solid = bold)
<Badge variant="tag-teal-inverse">Storage</Badge>   {/* light tint bg, colored border */}
<Badge variant="tag-orange">Category</Badge>        {/* bold orange fill */}

// Importance buttons
<Button variant="primary">Save</Button>
<Button variant="neutral-outline">Cancel</Button>
<Button variant="destructive">Delete</Button>

// TypeScript access to token values (for inline styles)
import { colors, statusColors, inventoryStates } from '@/design-tokens'
// colors.orange.default  → 'var(--color-tag-orange-background)'
// colors.orange.inverse  → 'var(--color-tag-orange-background-inverse)'
// statusColors.ok        → 'var(--color-status-ok-background)'
// inventoryStates.inStock → 'var(--color-inventory-in-stock)'
```

## Theme System

Three-state theme system (light/dark/system) with automatic OS preference detection and manual override.

**Hook:**
```tsx
import { useTheme } from '@/hooks/useTheme'

function MyComponent() {
  const { preference, theme, setPreference } = useTheme()
  // preference: 'light' | 'dark' | 'system' (user's choice)
  // theme: 'light' | 'dark' (actual applied theme)
  // setPreference: (pref) => void (updates localStorage and DOM)
}
```

**How it works:**
- Inline script in `index.html` applies theme before React loads (prevents flash)
- Theme stored in localStorage as `theme-preference`
- System preference detected via `matchMedia('(prefers-color-scheme: dark)')`
- `dark` class applied to `<html>` element when dark theme active

**Guidelines:**
- Use semantic Tailwind colors (`bg-background-base`, `text-foreground`, etc.) that adapt to theme
- Avoid hardcoded colors like `bg-white` or `bg-gray-900`
- Test components in both light and dark modes
- **Never use the `dark:` prefix.** The app has no `@custom-variant dark`, so `dark:` follows the OS colour scheme, not the app theme (`.dark`). Make a token with a dark value instead. `colorTokens.guard.test.ts` fails on `dark:`
