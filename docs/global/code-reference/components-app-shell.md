# App shell components

> Full reference for part of `apps/web/src/components/CLAUDE.md`, which keeps only the rules and
> an index. Moved here word for word on 2026-12-14. **Keep it current:** when you change one of
> these components, update its entry here. "Above" and "below" may point to a sibling
> `components-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Global Components

One-time structural components that appear once in the app shell.

**`Layout`** (`src/components/global/Layout/Layout.tsx`) — root shell that wraps every page. Uses a CSS grid layout (`h-dvh grid grid-cols-[auto_1fr]`):
- Column 1: Sidebar (desktop only, `hidden lg:flex`, `w-56`)
- Column 2: inner grid (`grid-rows-[1fr_auto]`) — main content area on top, Navigation on bottom
- Main element uses `[container-type:size]` enabling `cqh`-based container queries in children
- **One height rule: only `Layout` uses a viewport unit (`h-dvh`).** Every page sizes itself to `<main>` with `h-[100cqh]` or `min-h-[100cqh]`, never `h-screen`, `min-h-screen` or a `vh` / `svh` / `lvh` / `dvh` height. On iOS in home-screen mode `100vh` can be taller than `100dvh`, and when the bottom nav shows, `main` is shorter than the viewport. In both cases a `100vh` page gives empty space at the bottom (`docs/global/bugs/2026-11-24-bug-page-height-vh.md`). `src/lib/pageHeightRule.test.ts` reads every non-test, non-story source file and fails with the file, line and class of each break. Stories are not checked: they have no `Layout`
- A skip-to-main-content link is rendered inside a `<header>` landmark before the sidebar

**`Navigation`** (`src/components/global/Navigation/Navigation.tsx`) — mobile-only bottom navigation bar (`lg:hidden`). Renders 4 nav links (Pantry, Shopping, Cooking, Settings) in a `grid-cols-4` row. Hidden on fullscreen pages: there the component renders `null`, and no padding is added to the page. One function decides which pages those are: `isFullscreenPage(pathname, { desktop, search })` in `src/lib/layoutRules.ts`, called by `Layout`, `Sidebar` and `Navigation`. Change the rule there, not in a component. `desktop` is required and comes from `useIsDesktop()` (`src/hooks/useIsDesktop.ts`, the Tailwind `lg` width). `search` is required too (since 2026-12-05) and is `useLocation().search`, the parsed search params: the Pantry shelf, vendor and recipe views share the path `/` with the Pantry list. Both are read during render, so the bar is never drawn and then removed:

| Page | Desktop | Mobile |
| --- | --- | --- |
| `/onboarding`, `/items/*` | full-screen | full-screen |
| household detail pages (`/settings/household/<section>/<id>…`) | full-screen | full-screen |
| every household list page (`/settings/household`, `/settings/household/<section>`) | sidebar shown | **full-screen** |
| `/settings` (also `/settings/`) | redirects to `/settings/household` | **bars shown**, Settings tab active, no Back (since 2026-12-05; full-screen with Back from 2026-11-23 to then) |
| the cart page (`/shopping/<vendorId>`) and the Pantry shelf, vendor and recipe views (`/?groupBy=shelf\|vendor\|recipe&id=…`) | sidebar shown | **full-screen** (since 2026-12-05) |
| every other page (`/` with no `id`, `/shopping`, `/cooking`) | sidebar shown | bars shown |

**On a phone, a page with a Back button in its top bar has no bottom bar** (owner request, 2026-12-05; design `docs/global/navigation/2026-12-05-mobile-back-hides-nav-design.md`). The Back button is the way out. This rule is also in the design guide (*Patterns › Back navigation*, *Tokens › Layout*). A new page with a Back button in its top bar must be added to `isFullscreenPage`. On a full-screen page `Layout` drops its sr-only app-name `<h1>`, so the page must bring its own: the cart page's vendor name is its `<h1>` since that date (it was a `<span>`).

**`/settings` is a bottom bar tab page on mobile since 2026-12-05** (owner request, follow-up in `docs/global/navigation/2026-12-05-mobile-back-hides-nav-design.md`): like Pantry, Shopping and Cooking it shows the bottom bar (with the Settings tab active) and has no Back. `isSettingsRootPage(pathname)` in `layoutRules.ts` is true for `/settings` and `/settings/` only. Its title stays its `<h1>`, so `Layout` adds no sr-only app-name `<h1>` there (`Layout` checks `isSettingsRootPage` too).

**Every settings page BELOW `/settings` is full-screen on mobile since 2026-11-23** (owner request): no bottom bar, and each page has its own Back icon in its top bar. Until then only the tags, vendors, recipes and shelves lists were; `/settings/household`, Locations, Members and Activity kept the bottom bar. `isSettingsPage(pathname)` in the same file is true for `/settings` and everything below it. From 2026-11-23 to 2026-12-05 `/settings` was full-screen too, with a Back icon. Which Back each page has:

| Mobile page | Back | Where it goes |
| --- | --- | --- |
| `/settings` (the accordion) | none since 2026-12-05 (it had a **Back** icon, `useAppNavigation('/')`, from 2026-11-23) | the bottom bar is the way out |
| `/settings/household` (General) | **Go back** icon (`common.goBack`, `lg:hidden`), new | `useAppNavigation('/settings')`: the previous page, usually the `/settings` menu. The same Back as the other list pages |
| Members, Activity, Locations, Shelves, Vendors, Recipes, Tags lists | their own **Go back** icon (`lg:hidden`), unchanged | `useAppNavigation('/settings')` |
| detail pages (`…/<section>/<id>`) | their own back | `useAppNavigation(<the section list>)`; the location page's **Back to locations** too, since 2026-11-30 (it was a fixed link) |

No page has two Back buttons: the sidebar (with its Back) is not rendered on a full-screen page.

**Back: one rule for every Back button** (since 2026-11-30; design
`docs/global/navigation/2026-11-30-settings-link-back-levels-design.md`). Every in-app Back
calls `useAppNavigation(fallback).goBack` (`src/hooks/useAppNavigation.ts`), which asks
`backTarget` in `src/lib/backTarget.ts`. Pages have levels 1 to 6 (Pantry, Shopping and
Cooking are 1; a cart 2; an item 3; `/settings` 4; settings lists 5; one settings row 6).
Back skips the current page (all its tabs), takes the page it was opened from when that is
higher OR lower, and otherwise goes to the first page that is higher. Nothing found: the
fallback. Back cuts the stored history after the page it goes to. The same rule runs on
mobile and desktop. See `apps/web/src/hooks/CLAUDE.md` (`useAppNavigation`,
`useNavigationTracker`). Backs that are NOT this rule: the pantry group views' **Go back**,
the onboarding steps, `UserSidebar`'s Back (closes a panel), the Activity no-access link, and
the **Nevermind** Cancel of the Cooking and cart confirm dialogs.

`isHouseholdSettingsPage(pathname)` in the same file is true for `/settings/household` and `/settings/household/<section>` only. **Tests:** `src/test/setup.ts` mocks `matchMedia` as always `false`, so every test renders the mobile layout. Call `mockScreen({ desktop: true })` from `src/test/viewport.ts` to test the desktop one.

**`Sidebar`** (`src/components/global/Sidebar/Sidebar.tsx`) — desktop-only left sidebar (`hidden lg:flex flex-col w-56`). Same fullscreen-page suppression as Navigation (returns `null`, so fullscreen pages have no switcher either). Top to bottom: "Player 1 Inventory" `<h1>`, the `LocationSwitcher` with `variant="full"` (desktop home of the active-location selector — the page toolbars carry the `lg:hidden` compact copy), then the 3 **location-aware** nav links (Pantry, Shopping, Cooking) with icon + label side-by-side. Active: `text-foreground-emphasized bg-background-elevated`.

**🏠 the household entry is pinned to the bottom**, in its own block (`mt-auto`) below the three. It links to `/settings/household`. Its label is `HouseholdLabel` (`src/components/settings/HouseholdLabel/`): the household's name in cloud mode, "My data" (`settings.household.title`) in local mode and while the name loads (households H3a task 3.13). The label is passed to the shared link renderer as its optional second argument and truncates, because a household name can be 100 characters long. It is global, not location-aware, so it is kept away from the switcher and the routes the switcher scopes. Both blocks share one link renderer, so it has the same styling, icon size and active-state logic. Below it are two user entries (since MCP plan PR 3a), each a **button**, not a link:

| Button | Icon | Label | Opens |
|---|---|---|---|
| 👤 Account | `User` | `AccountLabel`: the Clerk user's name in real cloud mode; "Account" / 「帳號」 (`settings.account.title`) in local mode, in E2E cloud mode and when that name is empty | `UserSidebar view="account"` with `AccountPanel compact` |
| ⚙ Preferences | `Settings2` | "Preferences" / 「偏好設定」 (`settings.user.title`) | `UserSidebar view="preferences"` with `PreferencesPanel compact` |

**`UserSidebar`** (`Sidebar/UserSidebar.tsx`) takes `view: 'account' | 'preferences'` (type `UserView`): one row with the Back icon and a heading with the same label as the button, then the matching panel. Back shows only its `ArrowLeft` icon; its accessible name is still "Back" (`aria-label={t('navigation.back')}`). Which view is open is `useState<UserView | null>` in `Sidebar` (`userView`) — no route, a reload closes it, opening it does not navigate. **Any pathname change closes it** (adjust-state-during-render, so no frame shows it on the new page); a search-string change does not. Focus moves to Back on open, and on Back it returns to **the button that opened the view** (`Sidebar` keeps `focusButton: UserView`, because that button was unmounted while the view was open).

**The two user panels** are shared by `UserSidebar` and the mobile `/settings` accordion, so the two places cannot drift. Both take `compact` (the 224 px sidebar). Until MCP plan PR 3a they were one panel, `UserSettingsPanel`, under one 👤 "Preferences" entry.

- **`AccountPanel`** (`src/components/settings/AccountPanel/`): the account details card, titled "Account details" / 「帳號資料」 (real cloud: name, email, last sign-in, account created, via `formatDate`; E2E cloud: the test user id; local: none), then, in cloud only, the **Access tokens** card (`ConnectedAccessTokensCard`, below; MCP plan PR 3b), then `DataModeCard`. So in local mode it holds only `DataModeCard`: that is where a local user signs in to cloud (MCP design 9.3). It also exports `AccountLabel`. Clerk's `useUser()` is called only inside its `…WithUser` children, which render only in real cloud mode — `useUser()` throws without a `ClerkProvider`, and local mode and E2E cloud mode have none (plan P8, the same split as `DataModeCard`; the `useUserSource` helper decides).
- **`PreferencesPanel`** (`src/components/settings/PreferencesPanel/`): `ThemeCard`, then `LanguageCard`. The same in both modes. No data mode card.

**`AccessTokensCard`** (`src/components/settings/AccessTokensCard/`, MCP plan PR 3b, design `docs/global/mcp/2026-12-06-mcp-shopping-design.md` 9.3) — personal access tokens for the read-only `/mcp` endpoint. Cloud only. `AccessTokensCard` takes its data as props (`tokens`, `isError`, `households`, `onCreate`, `onRevoke`, `compact`, `now`); `ConnectedAccessTokensCard` wires the hooks of `hooks/useAccessTokens.ts` and `useMyHouseholds()`, and is what `AccountPanel` renders.

| Part | What |
|---|---|
| heading | an `h3` "Access tokens" / 「存取權杖」 with `tabIndex={-1}`: focus goes there after a revoke (the row's button is gone) |
| intro | one line and a **How to connect** link to the public guide (`MCP_GUIDE_URL` in `lib/mcpEndpoint.ts`: `https://design.player1inventory.etblue.tw/guides/mcp/`, source `apps/design/src/content/docs/guides/mcp.mdx`) |
| rows | stacked text, no table (224 px): the name and a Revoke icon button (`DeleteButton`, "Revoke {name}", a confirm); `p1i_pat_…AbCd` (`maskedToken`) · the household name as stored (no `capitalize`); "Expires {date}" or "Never expires" · "Last used {relative}" or "Never used". `tokenState`: revoked and expired rows say so, have a muted name and no Revoke; a `hasAccess: false` row says "No access to {household}" and keeps Revoke. The 5 newest (`TOKENS_SHOWN_FIRST`), then "Show all ({n})" |
| New token | off at 20 open tokens (`ACCESS_TOKENS_OPEN_MAX` from `@p1i/types`), with `limitReached` named in `aria-describedby`. Full width in `compact` |
| `NewAccessTokenDialog` | mounted only while open. The form: Name (max `ACCESS_TOKEN_NAME_MAX`), Expires (90 days first), Household (a select, starts on the `isActive` household, off while the list loads; help line). A refusal: `showSaveError`, the form stays. Then the one-time step: the warning, **Your token** (read-only, select on focus) with a **Copy** button in the same row (since 2026-12-09; in the footer before; its visible text is `common.copy`, "Copy" / 「複製」, and its `aria-label` is "Copy token"; `copyText` from the field, an `<output>` under the row says "Token copied." or how to copy by hand), **Server URL** (`mcpEndpointUrl()`, so the public guide never names the server host) with a **Copy** button in its row (`aria-label` "Copy server URL") and its own `<output>` ("Server URL copied.", since 2026-12-09), **Claude Code command** (since 2026-12-07: a read-only `textarea`, select on focus, holding `claudeCodeCommand(url, token)` from `lib/mcpEndpoint.ts`, the guide's `claude mcp add` command on ONE line; a help line; its own **Copy command** and `<output>`, "Command copied.") and **Done**, the one footer button, filled, on the right (`justify-end`; design guide *Components › Dialog*). Each copy row is `data-copy-row`. Only the `<output>` of the last copy speaks, so the person knows which one was copied. The plain token lives only in this component's state |

Tests `AccessTokensCard.test.tsx` (21), stories `Empty`, `SeveralTokens`, `RevokedAndExpired`, `NoAccess`, `ManyTokens`, `Compact`, and `NewAccessTokenDialog.stories.tsx` (`NewTokenDialog`, `HouseholdsLoading`, `TokenShownOnce`). A story that shows the Account panel in cloud needs `accessTokenStoryMocks` (`src/test/accessTokenMocks.ts`) in its `MockedProvider`. E2E: `e2e/tests/account-tokens.spec.ts` (cloud).

The mobile `Navigation` bar does **not** mirror this: it still has a Settings tab to `/settings`.

**Two views, chosen by the URL.** When `isHouseholdSettingsPage(pathname)` is true (`/settings/household` and its five list pages), `Sidebar` renders **`HouseholdSidebar`** (`Sidebar/HouseholdSidebar.tsx`) inside the same `<nav>` instead of the main view. It has no app title and no `LocationSwitcher`. Top to bottom:

- **Back** and the heading share ONE row (since 2026-11-23): Back shows only its `ArrowLeft` icon (`size="icon"`), and its accessible name is still "Back" (`aria-label={t('navigation.back')}`), so role queries by name keep working. It calls `useAppNavigation('/').goBack`: the one Back rule (*Back* above), so it can return to an item page, not only to Pantry, Shopping or Cooking (since 2026-11-30; before, `lastAppPage` in `lib/layoutRules.ts`, now deleted). Fallback `/`, never `/settings`: on desktop `/settings` redirects to General, so that Back would go nowhere.
- the heading `HouseholdLabel`, an `<h2>` next to the Back icon: the household's name in cloud mode, "My data" (`settings.household.title`) in local mode and while the name loads. A long name wraps inside its own column (`min-w-0 flex-1 break-words`), so it never widens the 224px sidebar and never pushes the icon away
- seven links: General, Locations, Shelves, Vendors, Recipes, Tags, **Missing names** (catalog templates plan PR T3, with its count, `MissingNamesCount`), from `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`, since 2026-12-10; the mobile accordion and `HouseholdPageTitle` read the same list). In cloud mode a seventh, **Members**, is second (households H5b task G.9). It has `cloudOnly: true` and local mode filters it out, because local mode has no members (design, *Local mode*). **Activity** is eighth, after Tags (households H6 task J.6). It has `cloudOnly: true` and `readsActivity: true`: it shows only when `usePermissions().canReadActivity` is true, so to every known household role in cloud mode since 2026-12-09 (owner or manager until then). Local mode does not see it. Because of `usePermissions`, a test or story of `HouseholdSidebar` needs a `QueryClientProvider` (local mode reads the location list through TanStack Query). Active state comes from TanStack's own match (`activeOptions` + `activeProps`), so `aria-current="page"` and the active styling cannot disagree. General uses `exact: true`, so it is active only on `/settings/household` itself. Last comes item 9, **`HouseholdSwitcher`** (households H7 task L.4): a button, not a link, shown in cloud mode for every household role and not in local mode. Since 2026-11-23 it is NOT in the link list: it has its own block, a direct child of the `<nav>`, pinned to the bottom with `mt-auto` (like the 🏠 and 👤 block of the main sidebar). The `<nav>` is a flex column at least as tall as the screen (`min-h-[100cqh]`; the sidebar is in no size container, so `cqh` means the viewport), inside the `overflow-y-auto` column of `Layout`. So with few links the switcher sits at the bottom of the screen, and with many links the whole panel scrolls and the switcher comes after them. See *HouseholdSwitcher* below.

The five list pages keep their own Back button on mobile only (`lg:hidden`), because on desktop the sidebar has Back.
