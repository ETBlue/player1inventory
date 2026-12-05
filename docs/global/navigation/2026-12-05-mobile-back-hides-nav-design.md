# Design: on a phone, a page with a Back button has no bottom bar

Date: 2026-12-05. Owner: ETBlue. Brainstorming:
[2026-12-05-brainstorming-mobile-back-hides-nav.md](2026-12-05-brainstorming-mobile-back-hides-nav.md).

## The rule

On a phone, a page with a Back button in its top bar has no bottom navigation bar. The
Back button is the way out. On desktop the sidebar follows its own rule, which this
change does not touch.

## Where it lives

`isFullscreenPage(pathname, { desktop, search })` in `apps/web/src/lib/layoutRules.ts`.
`search` is new and required: the parsed search params of the router location
(`useLocation().search`). `Layout`, `Sidebar` and `Navigation` pass it.

| Page | Phone (`desktop: false`) | Desktop |
|---|---|---|
| cart, `/shopping/<vendorId>` | full-screen (new) | sidebar, unchanged |
| Pantry shelf, vendor or recipe view: `/` with `groupBy` `shelf`, `vendor` or `recipe` AND an `id` | full-screen (new) | sidebar, unchanged |
| `/` with `groupBy` but no `id` (the group lists) | bottom bar, unchanged | sidebar |
| `/` with any other `groupBy` value | bottom bar, unchanged | sidebar |
| `/shopping` (the list) | bottom bar, unchanged | sidebar |
| settings, item, household detail, onboarding, join pages | full-screen, unchanged | unchanged |

## Side effect: the page `<h1>`

`Layout` drops its sr-only app-name `<h1>` on a full-screen page, because such a page has
its own. So every newly full-screen page must have exactly one `<h1>`:

- The pantry shelf, vendor and recipe views already have one in row 1, and an sr-only one
  (`ListHeaderRows title`) while the Select mode bar replaces row 1.
- The cart page had none: the vendor name was a `<span>`. It becomes the page `<h1>`, with
  the same look.

## What the user gets

On a phone, the cart and the shelf, vendor and recipe views use the whole screen height
for the list. The Back button in the top bar is the way out, the same as on every settings
and item page.

## What the developer gets

- One rule, in one function, for all "inner" pages on a phone.
- `search` is a required argument, so a new caller cannot forget it (`tsc` fails).
- The rule is written in the design guide (*Patterns › Back navigation* and
  *Tokens › Layout*).

## Follow-up (2026-12-05): `/settings` is a tab page on a phone

Owner request, the same day, after #499 merged: "on mobile: path `/settings` renders no
back button on top bar, instead show the bottom navbar".

Settings is one of the four bottom bar tabs. So on a phone the `/settings` page itself is a
level-1 page, like Pantry, Shopping and Cooking. The rule is now:

- The four bottom bar tab pages (`/`, `/shopping`, `/cooking`, `/settings`) show the bottom
  bar on a phone, and no Back button.
- A page with a Back button in its top bar has no bottom bar (unchanged).

| Page | Phone | Desktop |
|---|---|---|
| `/settings` (also `/settings/`) | bottom bar, Settings tab active, no Back (new) | unchanged: it moves to `/settings/household` |
| every page below `/settings` (`/settings/household`, `/settings/household/…`) | full-screen with Back, unchanged | unchanged |

Where it lives: `isFullscreenPage` in `apps/web/src/lib/layoutRules.ts` gives `false` for
`/settings` and `/settings/` (`isSettingsRootPage`). The page (`routes/settings/index.tsx`)
drops its Back button.

The page `<h1>`: `/settings` keeps its visible title "Settings" as its one `<h1>`. `Layout`
does not add its sr-only app-name `<h1>` there (`isSettingsRootPage`), so there is still
exactly one `<h1>`. Pantry, Shopping and Cooking have no visible title, so they keep the
sr-only one.

What the user gets: on a phone, the settings menu is reached and left like the other three
tabs. The bottom bar shows which tab is open.

What the developer gets: the bottom bar's Settings tab active check in `Navigation` is used
again (it was dead code from 2026-11-23 to this change).
