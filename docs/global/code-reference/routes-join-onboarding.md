# Routes: Join and Onboarding

> Full reference for part of `apps/web/src/routes/CLAUDE.md`, which keeps only the rules and an
> index. Moved here on 2026-12-14. Design rules are in the design guide
> (`apps/design/src/content/docs/`): link to them, do not repeat them. Guide paths below start
> there. **Keep it current:** when you change what a section describes, update it here. "Above"
> and "below" may point to a sibling file in this folder.

### Join Page (`/join/$token`, households H5b task G.7)

The page an invite link opens. Plan: `docs/global/permissions/2026-11-18-households-plan-h5b.md`.

| Mode, status | What shows |
|---|---|
| local | `join.needsCloud` and **Sign in to join**. It sets `data-mode` to `cloud`, never `migration-strategy` and never `migration-prompted`, then reloads. So no copy starts, and local data is not touched. The "Copy local data?" question waits on `/join/…`, `/sign-in` and `/sign-up` (`isCopyPromptPausedPath`), and **Join** adds the joined household to `migration-skip-households` (`skipCopyPromptIn`), so it is never asked there (O12-A). It still comes in any other household, for example the person's own. Until 2026-11-19 the button set `migration-prompted`, which turned the question off on the device for good (`docs/global/bugs/2026-11-19-bug-join-turns-off-copy-prompt.md`) |
| cloud, loading | the spinner |
| cloud, `VALID` | `join.title` with the household name, `join.invitedBy` (only when the invite has a name), then the roles as cards (`RoleRow`: an icon, the name as stored, never `capitalize`, and `join.yourRole` with the role). First a household card (`Home` icon), only when the invite has a household role. Then, only when there are location roles, an `h2` `join.locationsTitle` and a `ul` named by it through `aria-labelledby`, one `li` card per location (`MapPin` icon). Then **Join** |
| cloud, `ALREADY_MEMBER` | the household name, `join.alreadyMember`, a link to the pantry |
| cloud, `INVALID` | `join.invalid` and a link to the pantry. No name, even if one were sent |

**Join** runs `joinHousehold`, then `skipCopyPromptIn(id)`, then `switchToHousehold(id, { to: '/' })`, which ends on
the pantry. It must NOT reload the join page: the invite is used now, so `invitePreview`
answers INVALID and the person would read "This invite is no longer valid" right after
joining. A refusal with `extensions.reason` `INVITE_INVALID` or `ALREADY_MEMBER`
(`hasGraphQLErrorReason`) shows the matching text in an `<output>` (role `status`), and
focus moves to it (the Join button it replaces held the focus). An `OfflineWriteError`
shows no second toast (`offlineWriteLink` showed one). Any other error shows the toast
`join.error` and keeps the button. Every state has an `h1`: `join.heading` ("Join a
household") where there is no household name to show.

Three things could send a new person away from the link. Each is handled:

- **The onboarding redirect.** `shouldRedirectToOnboarding` returns `false` for `/join/…`
  (decision T25). Tested as a unit and on the real page with an empty database.
- **Sign-in and sign-up.** `CloudAuthGuard` sends a signed-out person to
  `/sign-in?redirect=<path>`, except on `/sign-in` and `/sign-up` themselves
  (`isAuthPage` in `lib/authPages.ts`). `/sign-in` follows `safeRedirectPath(redirect)`
  (`lib/safeRedirect.ts`) and passes the path to Clerk's `forceRedirectUrl`. Clerk's
  **Sign up** link goes to our own `/sign-up?redirect=<path>` (the `signUpUrl` prop;
  `authPageUrl`), and `/sign-up` passes the path to `<SignUp>`'s `forceRedirectUrl`. Its
  **Sign in** link goes back to `/sign-in` with the same `redirect`. `<SignUp>` uses
  `routing="hash"`, so the e-mail code step stays on `/sign-up?redirect=…`.
  `ClerkProvider` gets `signInUrl` and `signUpUrl` (`main.tsx`), so no Clerk flow falls
  back to Clerk's hosted pages (decision T24). **Until 2026-11-23 a sign-up did NOT
  return**: there was no `/sign-up` page, Clerk's link went to its hosted page, which
  keeps no `?redirect=`, and `signUpForceRedirectUrl` is not put on that link
  (`docs/global/bugs/2026-11-23-bug-join-redirect-lost-on-sign-up.md`). Only a manual check
  with real Clerk proves Clerk follows these props; E2E has no Clerk. `safeRedirectPath`
  resolves the path with `new URL` against this site and checks the RESULT, because
  `/..//evil.example` and `/%2e%2e//evil.example` pass a plain "starts with `//`" check
  and still resolve to another host.
- **Local mode**, the default for a new visitor: the row above.

`/join/…` is full-screen (`isFullscreenPage`).

**The household guard (decision T23).** `HouseholdChangeGuard` (`apollo/`) mounts in the
root in cloud mode, in the Clerk tree and the E2E tree. It acts only on a `GetHousehold`
answer from the SERVER (`networkStatus === ready`): the query is `cache-and-network`, and
the first answer may come from the cache restored from `Player1InventoryCloudCache`. When
the server answers a household id other than the one this tab saw first (or, before it has
seen one, the household this PAGE shows: `getShownHouseholdId()`, read from
`last-household-id` once on the page's first request; not the key read again now, which
another tab may already have changed — review of H7 task L.3, F2), it calls `switchToHousehold` with no target:
`clearCache()` (memory and the saved copy; `LAST_USER_ID_KEY` stays), remove
`active-location-id:cloud`, store the id, reload this page. If the cache cannot be cleared
it logs and does not reload.

**What reaches it, and what does not.** It sees any change that leaves the person in
ANOTHER household: a join made in another tab, or a leave or a removal when the person has
a second household. **A leave or a removal that leaves the person in NO household does not
reach it**: `GetHousehold` then fails with `NO_HOUSEHOLD`, there is no id, and the old
household's rows stay in memory and in `Player1InventoryCloudCache`. The no-household
screen clears them (see *No household* below). The join page calls `switchToHousehold` itself.

### Onboarding Page

Full-screen onboarding flow at `/onboarding` shown automatically to new users (empty DB).

**Empty-data redirect (in `__root.tsx`):** After all three data queries resolve (`useItems`, `useTags`, `useVendors`), if all are empty and the current path is not `/onboarding`, `__root.tsx` navigates to `/onboarding`. Guard: only fires after all queries have loaded (`data !== undefined`). E2E tests that pre-populate data set `localStorage.setItem('e2e-skip-onboarding', 'true')` via `addInitScript` to bypass this redirect. **Start from scratch** sets `onboarding-dismissed`, which turns it off too. In cloud mode it never fires while offline: an empty cache is not an empty account (`routes/shouldRedirectToOnboarding.ts`). **Since catalog templates plan PR T2 it works in cloud too**: the redirect is its own component, `OnboardingRedirect`, rendered INSIDE `ActiveLocationProvider`. Until then it sat in `RootComponent`, above the provider, so `useItems()` got the `'local'` sentinel, `PantryData` stayed skipped in cloud, and a new cloud account was never redirected (`docs/global/catalog-templates/2026-12-12-bug-cloud-onboarding-redirect.md`). It is not mounted on `/settings` or below, and `shouldRedirectToOnboarding` returns `false` there: a "Clear & import" restore or a purge empties the catalog for a moment and must finish on its page.

**Fullscreen page:** `isFullscreenPage` in `src/lib/layoutRules.ts` returns true for `/onboarding` on every screen size. `Layout`, `Navigation` and `Sidebar` all call it, so the bottom nav and the sidebar are hidden on this route.

**4-step state machine** (local `useState` — no URL params):
```ts
type OnboardingStep =
  | { type: 'welcome' }
  | { type: 'template-overview' }
  | { type: 'items-browser' }
  | { type: 'vendors-browser' }
```

**Step components** (`src/components/onboarding/`):
- `OnboardingWelcome` — language selector + "Choose from a template" / "Start from scratch" buttons
- `TemplateOverview` — shows item/vendor counts, links to browsers, Confirm button (inline loading + error state) **The form lock** (form lock plan task 5, 2026-12-15): the onboarding page owns the lock and wraps the overview in `FormLockProvider`; Confirm runs `setupMutation.mutateAsync` through `lock.run` and navigates to the pantry inside it (the `isSuccess` effect is gone). The two rows, Back and the stock box are off while it runs. Tests `routes/onboarding.lock.test.tsx`.
- `TemplateItemsBrowser` — tag filters, togglable search, Checked only (row 2: Filters, Checked only, Search; since 2027-01-01 Checked only is a filter: it counts in "Showing X of Y" and Clear filter turns it off), then the shared `SelectAllCheckbox` row ("Select all shown") under row 2, only while filtered or Checked only is on (since 2026-12-31; it was a "Select all visible" button), `TemplateItemRow` list. Story `Interactive` keeps real picks
- `TemplateVendorsBrowser` — Checked only before the always-visible search (a filter, counted in "Showing X of Y", cleared by Clear filter), then the shared `SelectAllCheckbox` row, only while filtered or Checked only is on (since 2026-12-31), `TemplateVendorRow` list. Story `Interactive` keeps real picks

**Template data** (`src/data/template/`, template v2 since catalog templates plan PR T1a, 2026-12-11): 2 tag types, 27 tags, 177 TW pantry items since plan PR T1b (125 after T1a: the 84 of v1, 40 new produce rows and brown rice; T1b added 41 義美-named and 16 healthy everyday items and removed 5 unhealthy v1 items), 47 stores with a kind and official links (design `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 6.6.1). Split by area: `tags.ts`, `vendors.ts`, `items/{produce,food,personalCare,household}.ts`, `emergencySources.ts`, `types.ts`, `tagIcons.ts`, `index.ts`. **The template loads on demand** (`lib/templateLoader.ts`: `loadTemplate()`, `useTemplate()`, `loadedTemplate()`), so it is not in the main bundle; only `tags.ts` is static. App code never imports `@/data/template` statically (`lib/templateLoader.guard.test.ts`). The onboarding browsers render no rows for the moment the chunk loads; `useOnboardingSetup` awaits `loadTemplate()`. (v1, 2026-11-29: 84 items and 19 vendors; 4 tags and 64 items added then, decisions D19 and D22.) **Any row may be changed or removed** under the content guideline (design 6.3.1, owner 2026-12-14); the one-time name fill reads its own frozen copy, `src/data/catalogNameFillPairs.ts`. Each row holds its own `names` map with both languages (`{ en, tw }`); the locale files hold no `template.*` keys since 2026-11-29. Every item also holds `packageUnit` and `measurementUnit` (keys of the unit table `src/data/units.ts`, typed `UnitKey`), `amountPerPackage`, `targetUnit` and `consumeAmount`. `tagKeys` is typed `TemplateTagKey`, so a typo fails `tsc`. `src/data/template/template.test.ts` checks the counts, unique keys and names, every reference, the links, the "left out" stores, the nutrient sources and the emergency rules (plan T1a.4, T1a.7). Onboarding writes the package and measurement unit names in the onboarding language, plus `amountPerPackage`, `targetUnit`, `consumeAmount` and a target of one package (decision D25: `amountPerPackage` for a measurement item, else 1). Onboarding writes `names[language]`, and both browsers search both languages with `namesInclude`. Deferred: "Import backup" option on welcome screen.

**Since catalog templates plan PR T2 onboarding runs "Add from template"** (`lib/addFromTemplate.ts`, the same plan and writer as Settings › General › Add from template), in both modes: in cloud it writes through the bulk imports (issue #347). It makes only the tags the picked items use, links each item to the picked stores of its kind, and writes the store links. The overview shows the stock box (`TemplateStockBox`), on by default, naming the active location; Confirm waits while the cloud location list loads, and the box is gone when the person has no location or may not write stock there (`useTemplateStockTarget`). A cloud household `member` sees `onboarding.templateManagersOnly` and Continue instead of the template buttons (design 7.3.1, Q23). Tests: `routes/onboarding.test.tsx`, `hooks/useOnboardingSetup.test.ts`, `hooks/useAddFromTemplate.test.tsx`.

**Files:**
- `src/routes/onboarding.tsx` — route + state machine
- `src/routes/onboarding.stories.tsx` — Storybook stories
- `src/data/template/` — template data (v2), loaded with `lib/templateLoader.ts`
- `src/hooks/useOnboardingSetup.ts` — the onboarding write: `planTemplateAdd` + `useRunTemplatePlan` (both modes since plan PR T2)
- `e2e/tests/onboarding.spec.ts` — E2E tests
