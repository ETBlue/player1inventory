# App shell components

> Full reference for part of `apps/web/src/components/CLAUDE.md`, which keeps only the rules and
> an index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. **Keep it current:** when you change one of
> these components, update its entry here. "Above" and "below" may point to a sibling
> `components-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Global Components

One-time structural components that appear once in the app shell.

**`Layout`** (`src/components/global/Layout/Layout.tsx`) — root shell that wraps every page. Uses a CSS grid layout (`h-dvh grid grid-cols-[auto_1fr]`):
- Column 1: Sidebar (desktop only, `hidden lg:flex`, `w-56`)
- Column 2: inner grid (`grid-rows-[1fr_auto]`) — main content area on top, Navigation on bottom
- Main element uses `[container-type:size]` enabling `cqh`-based container queries in children
- **One height rule:** design guide `tokens/layout.mdx`, *Page layout patterns* (bug: `docs/global/bugs/2026-11-24-bug-page-height-vh.md`). `src/lib/pageHeightRule.test.ts` reads every non-test, non-story source file and fails with the file, line and class of each break. Stories are not checked: they have no `Layout`
- A skip-to-main-content link is rendered inside a `<header>` landmark before the sidebar

**`Navigation`** (`src/components/global/Navigation/Navigation.tsx`) — mobile-only bottom navigation bar (`lg:hidden`). Renders 4 nav links (Pantry, Shopping, Cooking, Settings) in a `grid-cols-4` row. Hidden on fullscreen pages: there the component renders `null`, and no padding is added to the page. One function decides which pages those are: `isFullscreenPage(pathname, { desktop, search })` in `src/lib/layoutRules.ts`, called by `Layout`, `Sidebar` and `Navigation`. Change the rule there, not in a component. `desktop` is required and comes from `useIsDesktop()` (`src/hooks/useIsDesktop.ts`, the Tailwind `lg` width). `search` is required too (since 2026-12-05) and is `useLocation().search`, the parsed search params: the Pantry shelf, vendor and recipe views share the path `/` with the Pantry list. Both are read during render, so the bar is never drawn and then removed:

**Which pages show the bars:** design guide `patterns/back-navigation.mdx`, *A page with a Back button has no bottom bar on a phone*. The code also makes `/onboarding` and `/join/…` full-screen at every width. On a full-screen page `Layout` drops its sr-only app-name `<h1>`, so the page must bring its own: the cart page's vendor name is its `<h1>` (since 2026-12-05; it was a `<span>`).

**`/settings` is a bottom bar tab page on mobile since 2026-12-05** (follow-up in `docs/global/navigation/2026-12-05-mobile-back-hides-nav-design.md`). `isSettingsRootPage(pathname)` in `layoutRules.ts` is true for `/settings` and `/settings/` only. Its title stays its `<h1>`, so `Layout` adds no sr-only app-name `<h1>` there (`Layout` checks `isSettingsRootPage` too).

**Settings pages on mobile.** `isSettingsPage(pathname)` in the same file is true for `/settings` and everything below it. Which page has a Back, and its fallback: design guide `patterns/back-navigation.mdx`, *The rule* and *Mobile and desktop*. In code: `/settings/household`, Members, Activity, Locations, Shelves, Vendors, Recipes and Tags each have a **Go back** icon (`common.goBack`, `lg:hidden`) that calls `useAppNavigation('/settings')`; a detail page calls `useAppNavigation(<the section list>)`.

**Back: one rule for every Back button** (since 2026-11-30; design
`docs/global/navigation/2026-11-30-settings-link-back-levels-design.md`). The page levels, the rule,
the fallbacks and the Backs that do not follow it: design guide `patterns/back-navigation.mdx`.
In code every in-app Back calls `useAppNavigation(fallback).goBack` (`src/hooks/useAppNavigation.ts`),
which asks `backTarget` in `src/lib/backTarget.ts`. See `apps/web/src/hooks/CLAUDE.md`
(`useAppNavigation`, `useNavigationTracker`).

`isHouseholdSettingsPage(pathname)` in the same file is true for `/settings/household` and `/settings/household/<section>` only. **Tests:** `src/test/setup.ts` mocks `matchMedia` as always `false`, so every test renders the mobile layout. Call `mockScreen({ desktop: true })` from `src/test/viewport.ts` to test the desktop one.

**`Sidebar`** (`src/components/global/Sidebar/Sidebar.tsx`) — desktop-only left sidebar (`hidden lg:flex flex-col w-56`). Same fullscreen-page suppression as Navigation (returns `null`, so fullscreen pages have no switcher either). Top to bottom: "Player 1 Inventory" `<h1>`, the `LocationSwitcher` with `variant="full"` (desktop home of the active-location selector — the page toolbars carry the `lg:hidden` compact copy), then the 3 **location-aware** nav links (Pantry, Shopping, Cooking) with icon + label side-by-side. Active: `text-foreground-emphasized bg-background-elevated`.

**🏠 the household entry is pinned to the bottom**, in its own block (`mt-auto`) below the three. It links to `/settings/household`. Its label is `HouseholdLabel` (`src/components/settings/HouseholdLabel/`): the household's name in cloud mode, "My data" (`settings.household.title`) in local mode and while the name loads (households H3a task 3.13). The label is passed to the shared link renderer as its optional second argument and truncates, because a household name can be 100 characters long. It is global, not location-aware, so it is kept away from the switcher and the routes the switcher scopes. Both blocks share one link renderer, so it has the same styling, icon size and active-state logic. Below it are two user entries (since MCP plan PR 3a), each a **button**, not a link:

| Button | Icon | Label | Opens |
|---|---|---|---|
| 👤 Account | `User` | `AccountLabel`: the Clerk user's name in real cloud mode; "Account" / 「帳號」 (`settings.account.title`) in local mode, in E2E cloud mode and when that name is empty | `UserSidebar view="account"` with `AccountPanel compact` |
| ⚙ Preferences | `Settings2` | "Preferences" / 「偏好設定」 (`settings.user.title`) | `UserSidebar view="preferences"` with `PreferencesPanel compact` |

**`UserSidebar`** (`Sidebar/UserSidebar.tsx`) takes `view: 'account' | 'preferences'` (type `UserView`): one row with the Back icon and a heading with the same label as the button, then the matching panel. Back shows only its `ArrowLeft` icon; its accessible name is still "Back" (`aria-label={t('navigation.back')}`). Which view is open is `useState<UserView | null>` in `Sidebar` (`userView`) — no route, a reload closes it, opening it does not navigate. **Any pathname change closes it** (adjust-state-during-render, so no frame shows it on the new page); a search-string change does not. Focus moves to Back on open, and on Back it returns to **the button that opened the view** (`Sidebar` keeps `focusButton: UserView`, because that button was unmounted while the view was open).

**The two user panels** are shared by `UserSidebar` and the mobile `/settings` accordion, so the two places cannot drift. Both take `compact` (the 224 px sidebar). Until MCP plan PR 3a they were one panel, `UserSettingsPanel`, under one 👤 "Preferences" entry.

- **`AccountPanel`** (`src/components/settings/AccountPanel/`): the account details card, titled "Account details" / 「帳號資料」 (real cloud: name, email, last sign-in, account created, via `formatDate`; E2E cloud: the test user id; local: none), then, in cloud only, a link row to the **Access tokens** page (`AccessTokensLink`, a `SettingsNavCard` to `/settings/access-tokens`; a card with the whole list until 2026-12-28), then `DataModeCard`. Its stories and tests wrap it in `WithRouterContext` (the row is a router link). So in local mode it holds only `DataModeCard`: that is where a local user signs in to cloud (MCP design 9.3). It also exports `AccountLabel`. Clerk's `useUser()` is called only inside its `…WithUser` children, which render only in real cloud mode — `useUser()` throws without a `ClerkProvider`, and local mode and E2E cloud mode have none (plan P8, the same split as `DataModeCard`; the `useUserSource` helper decides).
- **`PreferencesPanel`** (`src/components/settings/PreferencesPanel/`): `ThemeCard`, then `LanguageCard`. The same in both modes. No data mode card.

**`AccessTokenList`** (`src/components/settings/AccessTokens/`, MCP plan PR 3b, design `docs/global/mcp/2026-12-06-mcp-shopping-design.md` 9.3; was `AccessTokensCard` in the Account panel until 2026-12-28) — one tab of the Access tokens page (`routes/settings/access-tokens.tsx`), for the `/mcp` endpoint. Cloud only. `AccessTokenList` takes its data as props (`view`, `tokens`, `isError`, `households`, `onCreate`, `onRevoke`, `now`); `ConnectedAccessTokenList({ view })` wires the hooks of `hooks/useAccessTokens.ts` and `useMyHouseholds()`, and is what each tab route renders.

| Part | What |
|---|---|
| `view` | `active`: the open tokens (`isOpen`: not revoked, not expired; "No access" rows too), the intro and **New token**. `revoked`: the revoked and the expired tokens, no intro, no New token |
| intro (Active only) | one line and a **How to connect** link to the public guide (`MCP_GUIDE_URL` in `lib/mcpEndpoint.ts`, source `apps/design/src/content/docs/guides/mcp.mdx`) |
| heading | an `h2` with the count, "Active tokens (n)" or "Revoked and expired tokens (n)", `tabIndex={-1}`: focus goes there after a revoke (the row moves to the Revoked tab) |
| rows | stacked text, no table: the name and a Revoke icon button (`DeleteButton`, "Revoke {name}", a confirm); `p1i_pat_…AbCd` (`maskedToken`) · the household name as stored (no `capitalize`); "Expires {date}" or "Never expires" · "Last used {relative}" or "Never used". `tokenState`: revoked and expired rows say so, have a muted name and no Revoke; a `hasAccess: false` row says "No access to {household}" and keeps Revoke. The 5 newest of the tab, then "Show all ({n})" |
| New token (Active only) | off at 20 open tokens (`ACCESS_TOKENS_OPEN_MAX` from `@p1i/types`), with `limitReached` named in `aria-describedby` |
| `NewAccessTokenDialog` | mounted only while open. The form: Name (max `ACCESS_TOKEN_NAME_MAX`), Expires (90 days first), Household (a select, starts on the `isActive` household, off while the list loads; a pick counts only while the list holds it: bug doc `docs/global/bugs/2026-12-26-bug-new-account-household-list.md`). The token step: three `CopyField` rows (design guide *Components › Dialog*, *A copy field*): the token (hidden as `TOKEN_MASK`, Show token, Copy token), the server URL (Copy server URL), the Claude Code command (`claudeCodeCommand(url, TOKEN_MASK)` while hidden, Show command, Copy command; help line). One `copyState` for the dialog, so only the last copy's status line speaks. Done alone at the right |

Tests `AccessTokenList.test.tsx`, `NewAccessTokenDialog.test.tsx`, `routes/settings/access-tokens.test.tsx`; stories `AccessTokenList.stories.tsx` (`Empty`, `SeveralTokens`, `ActiveOfMixed`, `RevokedAndExpired`, `NothingRevoked`, `NoAccess`, `ManyTokens`), `NewAccessTokenDialog.stories.tsx` (`NewTokenDialog`, `HouseholdsLoading`, `TokenShownOnce`, `TokenRevealed`) and the page stories `routes/settings/access-tokens.stories.tsx` (`ActiveTab`, `RevokedTab`, with `accessTokenStoryMocks` from `src/test/accessTokenMocks.ts`). E2E: `e2e/tests/account-tokens.spec.ts` (cloud) and the page object `e2e/pages/AccessTokensPage.ts`.

The mobile `Navigation` bar does **not** mirror this: it still has a Settings tab to `/settings`.

**Two views, chosen by the URL.** When `isHouseholdSettingsPage(pathname)` is true (`/settings/household` and its five list pages), `Sidebar` renders **`HouseholdSidebar`** (`Sidebar/HouseholdSidebar.tsx`) inside the same `<nav>` instead of the main view. It has no app title and no `LocationSwitcher`. Top to bottom:

- **Back** and the heading share ONE row (since 2026-11-23): Back shows only its `ArrowLeft` icon (`size="icon"`), and its accessible name is still "Back" (`aria-label={t('navigation.back')}`), so role queries by name keep working. It calls `useAppNavigation('/').goBack`: the one Back rule (*Back* above), so it can return to an item page, not only to Pantry, Shopping or Cooking (since 2026-11-30; before, `lastAppPage` in `lib/layoutRules.ts`, now deleted). Fallback `/`, never `/settings`: on desktop `/settings` redirects to General, so that Back would go nowhere.
- the heading `HouseholdLabel`, an `<h2>` next to the Back icon: the household's name in cloud mode, "My data" (`settings.household.title`) in local mode and while the name loads. A long name wraps inside its own column (`min-w-0 flex-1 break-words`), so it never widens the 224px sidebar and never pushes the icon away
- seven links: General, Locations, Shelves, Vendors, Recipes, Tags, **Missing names** (catalog templates plan PR T3, with its count, `MissingNamesCount`), from `HOUSEHOLD_SETTINGS_PAGES` (`lib/householdSettingsPages.ts`, since 2026-12-10; the mobile accordion and `HouseholdPageTitle` read the same list). In cloud mode a seventh, **Members**, is second (households H5b task G.9). It has `cloudOnly: true` and local mode filters it out, because local mode has no members (design, *Local mode*). **Activity** is eighth, after Tags (households H6 task J.6). It has `cloudOnly: true` and `readsActivity: true`: it shows only when `usePermissions().canReadActivity` is true, so to every known household role in cloud mode since 2026-12-09 (owner or manager until then). Local mode does not see it. Because of `usePermissions`, a test or story of `HouseholdSidebar` needs a `QueryClientProvider` (local mode reads the location list through TanStack Query). Active state comes from TanStack's own match (`activeOptions` + `activeProps`), so `aria-current="page"` and the active styling cannot disagree. General uses `exact: true`, so it is active only on `/settings/household` itself. Last comes item 9, **`HouseholdSwitcher`** (households H7 task L.4): a button, not a link, shown in cloud mode for every household role and not in local mode. Since 2026-11-23 it is NOT in the link list: it has its own block, a direct child of the `<nav>`, pinned to the bottom with `mt-auto` (like the 🏠 and 👤 block of the main sidebar). The `<nav>` is a flex column at least as tall as the screen (`min-h-[100cqh]`; the sidebar is in no size container, so `cqh` means the viewport), inside the `overflow-y-auto` column of `Layout`. So with few links the switcher sits at the bottom of the screen, and with many links the whole panel scrolls and the switcher comes after them. See *HouseholdSwitcher* below.

The five list pages keep their own Back button on mobile only (`lg:hidden`), because on desktop the sidebar has Back.
