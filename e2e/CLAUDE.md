# E2E: Agent Rules

Playwright specs for the full stack. This file holds the rules and an index. The full text is in
`docs/global/code-reference/e2e-*.md` (5 files). Each section below names its file.

- **Before you change a spec, a helper or a database step, read its entry in the reference doc.**
  Find it with `grep -n 'name' docs/global/code-reference/e2e-*.md`, then read only that part.
- **When you change one, update its entry there.** Change this file only when a rule or the index
  changes.
- Keep new detail, history, dates, counts and reasons out of this file.

Root `CLAUDE.md` has the rest: *E2E in the gate* (what to run and when, how to prove a phantom
failure), *E2E Test Format* (page objects, test names, the `tx.oncomplete` rule, teardown), *A11y
Testing*, and *Proving a Test Works*. Design rules (what the user sees and why) are only in the
design guide, `apps/design/src/content/docs/`.

## Only one E2E suite may run on this machine at a time

Full text: `e2e-environment-databases.md`.

- **Start every run through the lock, never with a bare `pnpm test:e2e`.** The ports and the cloud
  databases are shared by all worktrees and sessions.

```bash
pnpm gate:e2e e2e/tests/shopping.spec.ts --project=local   # some files, one project
pnpm gate:e2e:all                                          # the release gate
pnpm gate:status                                           # who holds the lock, or "free"
pnpm test:e2e --project=cloud --list | tail -3             # collect only; starts nothing
```

- The sign of a collision is not a port error. Many specs fail with
  `net::ERR_CONNECTION_REFUSED`. That run is void: run it again alone before you believe a failure.
- A run started outside the lock can still collide. Check who owns the four ports, and **never kill
  another session's server**:

```bash
for p in 5175 5174 5176 4001; do lsof -nP -iTCP:$p -sTCP:LISTEN; done
ps -o command -p <pid>    # the path names the worktree
```

- A server left on port `5176` is worse than a refused start: outside CI the `pwa` project REUSES it
  (`reuseExistingServer: !process.env.CI`), so it can test another worktree's build. The other three
  servers never reuse one.
- The ports are constants in `e2e/constants.ts`, with no env override.
- The cloud web app's live socket must go to port `4001` (`VITE_GRAPHQL_WS_URL` in
  `e2e/playwright.config.ts`). Without it the socket goes to the dev server on `4000`, and the
  live-update specs fail as if the code were broken.

### The Mac slept during the run

- The signs: many tests of one project fail at the same time with connection errors, and the run
  has a long gap with no output. Look for Sleep and Wake in that time: `pmset -g log`.
- Start a long gate with `caffeinate -i`, for example `caffeinate -i pnpm gate:e2e:all`.
- Seen on 2026-12-14 (release #654): 17 `cloud-neon` failures. The same commit passed all 50
  without sleep.

## A filtered run starts only the servers that project needs

| Command | Servers |
|---|---|
| `--project=local` | `5175` |
| `--project=cloud` | `5174` (web) and `4001` (API) |
| `E2E_DATABASE=neon … --project=cloud-neon` | `5174` and `4001` |
| `--project=pwa` | `5176`, after a production build |
| no `--project`, `--ui`, `--debug`, or a glob | all of them |

- A test that opens another project's server needs a **describe-level** `test.skip` that reads
  `test.info().project.name`. A skip in the test body runs after the file's `beforeEach`, which is
  too late. Example: `offline banner a11y` in `a11y.spec.ts`.
- `--list` also counts skipped tests. To see the effect of a skip, compare "passed / skipped".

### Adding a spec file to a project

- Runs in `local` and `cloud`: add it to `CLOUD_SPECS` in `e2e/playwright.config.ts`.
- Cloud only: add it to `CLOUD_SPECS` AND to the `local` project's `testIgnore`.
- Two files share the name `shelves.spec.ts`, so write `**/tests/shelves.spec.ts` or
  `**/settings/shelves.spec.ts`, never `**/shelves.spec.ts`.
- Add it to `NEON_SPECS` (`e2e/neonSpecs.ts`) only when the Neon pooler, the slower queries, a lock
  race or a socket can change the result. Give the reason there.
- Count the list, do not quote a number:
  `awk '/^const CLOUD_SPECS = \[/,/^\]/' e2e/playwright.config.ts | grep -c "spec\.ts'"`

## `pnpm test:e2e:all` runs four rows in one command

- `e2e/run-all.sh` runs `local`, `cloud` (local database), `cloud-neon` (the `NEON_SPECS` files on
  Neon) and `pwa`, one after another. It runs every row even after a failure.
- `pnpm test:e2e:all:neon` runs three rows: `local`, the WHOLE cloud list on Neon, and `pwa`.
- Reports: `playwright-report/<row>`. Times: `e2e-results/<row>.json`. Failure files:
  `e2e-results/test-results-<row>/`.
- **Do not pass `--reporter=…`.** It replaces the config's reporters, so the times are lost.

## A stale `generated/graphql.ts` breaks E2E with symptoms that point elsewhere

- `apps/web/src/generated/graphql.ts` is gitignored, so it can be older than the code. Then the app
  does not boot, and nothing in the error says "codegen".
- **If a page renders nothing, or a run fails on missing landmarks or on `NotFoundError: One of the
  specified object stores was not found`, run `pnpm codegen` from the repo root first.**

## Cloud E2E is not database-isolated

Full text: `e2e-environment-databases.md`.

- Cloud E2E never uses the dev database. But each E2E database is ONE shared database: the local one
  for every worktree on this Mac, the Neon test branch for every machine.
- Rows are kept apart by user, not by database. **Every E2E user id starts with `e2e-`**
  (`E2E_USER_ID`, or an id built from `E2E_SECOND_USER_ID`).
- `/e2e/cleanup` deletes only the rows of the listed users. Do not say that it wipes the database.
- **A mutation check on a purge must stay inside the spec's own users.** A purge with its scope
  simply removed deletes every household's rows in the shared database. Widen the scope to this
  spec's users instead.

## The local E2E database

Full text: `e2e-environment-databases.md`.

The server picks the database with `E2E_DATABASE` and never falls back to another one:

| `E2E_DATABASE` | Database | Variable in `apps/server/.env` |
|---|---|---|
| `local`, or unset | Postgres on this Mac | `E2E_LOCAL_DATABASE_URL` |
| `neon` | the Neon test branch | `TEST_DATABASE_URL` |

- **After every new migration run `pnpm --filter server e2e:db:migrate`.** Nothing else migrates the
  local E2E database. A cloud run stops at the start when the database is behind.
  `pnpm --filter server e2e:db:status` shows the state.
- Both scripts set `DATABASE_URL` and `DIRECT_URL` to the local URL. **Never run
  `prisma migrate deploy` by hand with only `DATABASE_URL` changed**: Prisma Migrate uses
  `DIRECT_URL`, so it would change the dev database.
- The URL's host must be this computer, and it must not name the same database as another `*_URL`
  variable. Never print a connection string or a host.

### It must match Neon

PostgreSQL 17, locale provider `builtin`, locale `C.UTF-8`, time zone UTC. Specs check the order of
names that SQL sorts. Nothing checks these settings at run time.

### Set it up (a person runs these; no agent does)

Installing Postgres, `createdb`, the URL in `.env` and the checks:
[e2e-environment-databases.md](../docs/global/code-reference/e2e-environment-databases.md), *Set it
up*. An agent that finds no local database stops and asks.

## Which database each cloud project uses

Full text: `e2e-environment-databases.md`.

Only one of the two cloud projects exists in one Playwright run.

| Command | Runs |
|---|---|
| `pnpm gate:e2e <files> --project=cloud` | cloud files on the local database |
| `E2E_DATABASE=neon pnpm gate:e2e <files> --project=cloud-neon` | files of `NEON_SPECS` on Neon |
| `E2E_DATABASE=neon E2E_NEON_FULL=1 pnpm gate:e2e <file> --project=cloud-neon` | any cloud file on Neon. **Without `E2E_NEON_FULL=1` a file outside `NEON_SPECS` selects nothing** |

- `e2e/global-setup.ts` runs before the first test of a cloud run. It checks the database kind and
  the migrations (`GET /e2e/database`), then deletes every E2E user left by an earlier run.

### `cloud` green on the local database is not Neon green

- Only Neon shows pooler limits, races that need slow queries, and waits that are too short.
- **A red `cloud-neon` row with a green `cloud` row is a real signal.** Do not run it again until it
  passes.
- If you changed a file outside `NEON_SPECS` that depends on timing or locks, run it once on Neon.

## Every cloud spec uses `cleanupCloudData`

Full text: `e2e-cloud-cleanup.md`.

- Call `cleanupCloudData(request, [A, B, E2E_USER_ID])` (`e2e/helpers/cloudTeardown.ts`) **in
  `beforeEach` only**, guarded on `baseURL === CLOUD_WEB_URL`. The helper does not guard itself.
- **Pass EVERY user of the spec in ONE list.** A household goes when a listed user owns it, or when
  all its members are listed. Include `E2E_USER_ID` when the spec opens browsers as other users.
- With no argument it cleans `E2E_USER_ID`.
- `afterEach` closes the contexts and clears IndexedDB, `localStorage` and `sessionStorage`. It does
  not call the cloud cleanup.
- Never write the `DELETE /e2e/cleanup` request by hand. The helper throws when the cleanup fails.
- **After a cleanup in the MIDDLE of a test, when a page has already loaded, call
  `forgetDeletedHousehold(page)`.** Else the app reloads the page soon after the next load, and what
  the test started is lost with no error.

### What every cloud test starts with

- No `User` row, no household and zero locations. The first GraphQL request makes them, with one
  location, "Home" (local mode starts with "My Home"; use `homeLocationName(baseURL)`).
- A seed that needs a location id calls `ensureCloudHomeLocation(request)` first.
- A cloud location is never "the default". "First" means by `order`, then by `id`.
- An import must name a real location for every log and cart, and the importer must be a household
  `manager`.

### `/e2e/cleanup`: when you add a model

Change all of these together. The route is SQL, not Prisma:

1. the `DELETE FROM` statement in `apps/server/src/lib/e2eCleanupSql.ts`, children before parents;
2. `CLEANUP_MODEL_KEYS` in `apps/server/src/lib/e2eCleanup.ts` and in `e2e/helpers/cloudTeardown.ts`;
3. a seeded row in `cleanup-endpoint.spec.ts`.

### `purge-coverage.test.ts` is a SOURCE-TEXT check

It runs no SQL. It checks that each delete is there and the text of its filter. It cannot see a wrong
VALUE. `cleanup-endpoint.spec.ts` (every count at least 1) and `purge-two-households.spec.ts` (the
other household's rows survive) are the checks on real SQL.

## A seed that writes an item must also write its stock — in BOTH modes

Full text: `e2e-seeding-helpers.md`.

The pantry lists stocked items only. An item with no stock row does not show there, and the test
fails much later on a missing card.

| Mode | After the item write |
|---|---|
| local | `splitInlineStock(page)` (`e2e/helpers/locationSeed.ts`). It does nothing for cloud |
| cloud | `upsertItemStock` after each `createItem`, with the id from `ensureCloudHomeLocation`. Seed different items in parallel, or a long list times out |

## Seeding a fixture that runs in both modes

Full text: `e2e-seeding-helpers.md`.

- **Describe the data once, as a `Fixture`** (`e2e/helpers/fixture.ts`). Write it with
  `seedLocalFixture(page, fixture)` (`localSeed.ts`) or `seedCloudFixture(request, fixture)`
  (`cloudSeed.ts`). Both give the same map from location key to real id. Example:
  `location-not-stocked-here.spec.ts`.
- Entity ids are the same in both modes. **Location ids are not.** Name a location by its `key`, and
  look one up by name, never by id.
- `seedCloudFixture` reads the real stock rows and corrects them. Do not replace that read with a
  guess about what the server did.
- For local rows with no fixture, use `seedRows` / `readRows` (`locationSeed.ts`) after
  `page.goto('/')`. `relocateCarts` gives carts seeded under a raw vendor id their location prefix.
- Raw GraphQL: `makeGql(request, userId?)` (`e2e/utils/cloud.ts`). It also sends the client API
  level. The E2E server refuses a request without it (`CLIENT_TOO_OLD`).
- Two locations are the minimum for a test about locations. With one location the test also passes
  when the code ignores the location.

### Defaults that surprise

| Field | Rule |
|---|---|
| stock quantities | left out: target 4, refill 1, packed 3, unpacked 0 (`STOCK_DEFAULTS`) |
| `consumeAmount`, `targetUnit` | left out: `1` and `'package'`. Never seed `consumeAmount: 0`: the form opens with an error |
| `amountPerPackage` | set it, with a non-zero `unpackedQuantity`, when the spec asserts a packed total. Else the conversion and the plain sum are equal |
| `consumable` | left out: `true`. In cloud a recipe import drops a non-consumable item |
| `measurementUnit` | a `targetUnit: 'measurement'` item needs one |
| `tagTypes`, `tags`, `items[].tagIds` | a tag or a tag id that names nothing is dropped with no error. Assert the LINK, not that the item shows |
| `shelves[].filterConfig` | nothing checks its ids. A wrong id removes the button under test. Read the shelf back first |
| `isActive` | **left out with target 0: inactive in local, active in cloud.** Set it when it matters |
| `names` | a seed may write `name` only. Add `names` only for a second language. In cloud the server picks the mirror, EN first |

- **A cloud stock seed counts as a purchase today**: `upsertItemStock` writes a `stockCount` log. A
  local seed writes none. Compare with the rows read BEFORE the action. For an old purchase date use
  `bulkCreateItemStocks` and `bulkCreateInventoryLogs`.

### Location order is assigned differently in the two modes: keep the default first

Local follows the array. Cloud puts the fixture's home location first, whatever its place. So list
the `isDefault` location first, or the two modes test different orders.

### Read stock back with `e2e/helpers/stockReadback.ts`

- Use `readStocksForItem`, `readStockAt` and `readLocations`. **In cloud `readRows` gives `[]`, so a
  check built on it proves nothing.**
- What is on screen does not prove a write: a pressed badge or a typed field shows before Save. Read
  the backend with `expect.poll`.
- To prove that a write was REFUSED, wait for the server's answer first (`operationResponse`,
  `e2e/helpers/liveSocket.ts`), then read.
- After the top bar Save, wait with `expectSaveDone` (`e2e/helpers/saveDone.ts`).

### Backup and import checks: `e2e/helpers/backupAssertions.ts`

- Use its `expect…` functions in every import or export spec. Do not write a second copy.
- Keep three locations and three different quantities in the files of `e2e/fixtures/`. With equal
  numbers the checks cannot fail.
- The expected name of the default location depends on the strategy and the mode: see the table in
  the reference.
- "Clear & import" is a button in two dialogs. Scope by role: `dialog` for the import conflict,
  `alertdialog` for `DataModeCard`.

## Two people in one household

Full text: `e2e-seeding-helpers.md`.

### Use `addHouseholdMember` in this order, or it answers 409

`addHouseholdMember` is in `e2e/helpers/cloudUsers.ts`.

1. The OWNER sends one GraphQL request. It makes the household.
2. Add the member BEFORE the member sends any request. A page load is a request.

For a person in TWO households use `createInvite` and `joinHousehold` (same file). They call the real
mutations. `sendFakeUserDeleted` deletes an account as the Clerk webhook does. The join deletes the joiner's own household when it is empty, so seed one row there first
if the test needs it.

### A browser context can be any user

- The project's own `page` is always `E2E_USER_ID`. For another person use
  `newUserContext(browser, userId, extraLocalStorage?, options?)` (`e2e/helpers/userContext.ts`), and
  close the context yourself.
- `options` with `skipOnboarding: false` and `cloudMode: false` gives a brand-new visitor.
- A production build must not hold `"e2e-user-id"`. Search for it WITH the quotes, or you also find
  the header name.

## Live updates

- Helpers: `e2e/helpers/liveSocket.ts` (`routeLiveSocket` before `goto`, `warmUpLiveSocket`,
  `eventsAt`, `markDocument`, `stillSameDocument`).
- **Warm the socket up before the change you test.** The first connect refetches nothing, so an
  earlier event is lost.
- Pass `refetch` to `warmUpLiveSocket`, or the warm-up's own refetch can show the tested change.
- Prove "no event came" by counting messages, not by looking at the page.
- A check that a tab "changed by itself" must not navigate first. A navigation reads again.

## Driving a local → cloud migration from a cloud spec

Full text: `e2e-seeding-helpers.md`.

Example: `settings/data-mode-migration.spec.ts`.

- **Seed local data only AFTER a local-mode boot**: `goto('/')`, write `data-mode=local`, `reload()`,
  then `seedLocalFixture`. Before that the app database does not exist.
- **Do not set `data-mode` in `page.addInitScript`.** It runs again on every load and undoes the
  app's own switch. Use `page.evaluate` and `page.reload()`. `e2e-skip-onboarding` is fine there.
- After the reload the stored copy asks first. With `clear` it also asks for the household name.
  `SettingsPage.chooseClearAndImport(name)` does the same step for a file import (`null` in local).
- The saved Apollo cache cannot affect an E2E run: the E2E client does not use it.

### `PostLoginMigrationDialog` mounts in E2E test mode

- Two parts of the app render in E2E mode on purpose, so that tests can reach them:
  `PostLoginMigrationDialog` (`__root.tsx`) and the Switch flow of `DataModeCard`, without Sign Out.
  Do not gate them off again.
- The dialog can clear the account's cloud data. It acts only when `localStorage` has
  `migration-strategy`. **Never seed that key.** A spec that makes the app write it clears storage in
  `afterEach`.

## Page objects show as steps: call `withSteps(this)`

Full text: `e2e-page-objects-lint.md`.

- End the constructor of every new page object with `withSteps(this)` (`e2e/pages/step.ts`). Without
  it the actions do not show in the public report.
- The method name and its simple arguments become the step name. Name methods as actions that a
  reader understands.
- **Keep `get…` methods synchronous.** Only `async` methods are wrapped.
- A step that needs several network round trips waits `SEVERAL_ROUND_TRIPS_MS`
  (`e2e/helpers/timeouts.ts`), in the page object. Not a number in a spec, never
  `page.waitForTimeout`.
- Create page objects only inside a test or a hook. `test.step` throws elsewhere.

### Locators that go wrong

- The toolbar search is a plain text input, not a `searchbox`. Open it with `PantryPage.openSearch()`
  and fill it by its placeholder, "Search items...". `PantryPage.searchFor` does not find it.
- Create from a list's search opens Add Item. Finish with `AddItemDialog.createTypedName(name)`.
- A manager's catalog name field is a `combobox`. Match a suggestion by its exact name.
- Playwright will not click an `aria-disabled` element. Assert `aria-disabled` first, then use
  `click({ force: true })`.
- Settings pages have no location switcher. Check it after `goto('/')`.
- A task that adds a sidebar link updates the list in `settings-global-pages.spec.ts`.

### A new built-in template item can break `location-switcher.spec.ts`

- **A PR that adds built-in template items must also run `location-switcher.spec.ts`.** Its option
  locators match by name, and the same list offers the template items.
- #643 added "Plain Yogurt", so `/yogurt/i` matched two options. #701 broke `/oat milk/i` the same
  way. **Match an option in a list with template rows by its exact name** (`exact: true`).

### An empty Pantry has two "Add item" buttons

Open the dialog with `new PantryPage(page).clickAddItem()`. A raw
`getByRole('button', { name: 'Add item' })` fails there with a strict mode violation. Full text:
`e2e-spec-files.md`.

### Axe scans

- `a11y.spec.ts` runs in `local` and `pwa`, never in `cloud`. A cloud-only screen is scanned in its
  own spec, with `e2e/helpers/axe.ts`.
- Scan an open dialog alone with `checkDialogA11y(page, selector)`. It allows one known defect: the
  contrast of a filled button. Scan an open menu alone too. A whole-page scan with a modal open fails
  `aria-hidden-focus`.
- Tag colours fail contrast in light mode, a known defect: use
  `checkA11yAllowingKnownTagBadgeDefects`, or pass `KNOWN_TAG_PILL_CONTRAST`.
- Wait for an open animation to finish before a scan (`PantryPage.openQuickUpdateSettings` does).

## How `e2e/` is linted and type-checked

| Command (repo root) | Checks |
|---|---|
| `pnpm typecheck:e2e` | every `.ts` here; also the last step of `pnpm build` |
| `pnpm lint:e2e` | lint; also part of `pnpm lint` |
| `pnpm check:e2e` | lint, format and import order; also part of `pnpm check` |
| `pnpm format:e2e` | writes the format |

- **`lint-staged` does not cover `e2e/`.** Run `pnpm check:e2e` before you commit.
- The root Biome config must stay `biome.jsonc`. As `biome.json` its comments make Biome ignore it
  with no message.
- Use `e2e/tsconfig.json` for a type check, not a config of your own. Do not add `paths` or `baseUrl`
  to it: Playwright reads them.

# Index

Paths are under `e2e/tests/`. "In the file" means: read the comment at the top of the spec.

## Reference files

| File | Topics |
|---|---|
| [e2e-environment-databases.md](../docs/global/code-reference/e2e-environment-databases.md) | ports and the lock, servers per project, the four rows, stale codegen, both databases and their setup, `E2E_DATABASE`, `NEON_SPECS`, gate timings |
| [e2e-cloud-cleanup.md](../docs/global/code-reference/e2e-cloud-cleanup.md) | `cleanupCloudData`, `forgetDeletedHousehold`, `global-setup.ts`, the `/e2e/cleanup` SQL, `purge-coverage.test.ts`, `cleanup-endpoint.spec.ts`, the `User` row, zero locations, what an import refuses |
| [e2e-seeding-helpers.md](../docs/global/code-reference/e2e-seeding-helpers.md) | fixtures and every fixture field, `stockReadback.ts`, `backupAssertions.ts`, `addHouseholdMember`, `newUserContext`, the household specs, test counts, local → cloud migration, `PostLoginMigrationDialog` |
| [e2e-spec-files.md](../docs/global/code-reference/e2e-spec-files.md) | one section per spec: its tests, traps and mutation checks |
| [e2e-page-objects-lint.md](../docs/global/code-reference/e2e-page-objects-lint.md) | `withSteps`, `SPEC_REPORT`, lint, format, `e2e/tsconfig.json` |

## Spec files in `e2e-spec-files.md`

| Spec | Covers |
|---|---|
| `item-relations-save.spec.ts` | one Save for an item's tags, vendors and recipes |
| `settings-link-back.spec.ts` | the item settings link, the cart and Cooking gear, the Back rule |
| `quick-edit-stock-settings.spec.ts` | stock settings in the quick edit dialog, unit switch, the stepper |
| `catalog-names.spec.ts` | names in the app language, the form, template suggestions, create from a tag page |
| `catalog-names-api.spec.ts` | names maps and mirrors on real SQL |
| `shelf-filter-consumable-api.spec.ts`, `shelf-filter-consumable.spec.ts` | the shelf Consumable rule on real SQL; the same from the web |
| `account-tokens.spec.ts` | the access tokens card |
| `mcp-shopping-api.spec.ts` | `/mcp`. The answer is an SSE stream: use `mcpCall` / `callTool` (`e2e/helpers/mcpClient.ts`). More than 30 bad tokens in a minute block ALL `/mcp` calls for that minute |
| `mcp-suggestions.spec.ts` | review of AI name suggestions, live; also `missing-names.spec.ts` |
| `shelves.spec.ts`, `vendors-group.spec.ts`, `recipes-group.spec.ts` | badge and total maths with ONE location. They are NOT location coverage. `shelves.spec.ts` also checks the bottom bar |
| `bulk-update-items-api.spec.ts`, `bulk-edit-items.spec.ts` | `bulkUpdateItems` on real SQL; Select mode and bulk edit from the pantry; `settings/tags.spec.ts`, the sticky toolbar |
| `entity-switcher.spec.ts` | the entity name switcher in the top bar |

## Spec files in `e2e-seeding-helpers.md`

| Spec | Covers |
|---|---|
| `location-not-stocked-here.spec.ts` | the example of a fixture for both modes |
| `location-scoped-writes.spec.ts` | which location the server writes to; packed totals |
| `item-list-state-restore.spec.ts` | why a seed must write stock |
| `item-stock-input.spec.ts`, `item-stock-pager.spec.ts`, `item-stock-active.spec.ts` | number input and rounding; the Stock tab pager; the "Active here" switch |
| `consumable-items.spec.ts`, `expiry-from-restock.spec.ts` | the Consumable switch; expiry from the last restock |
| `unified-item-search.spec.ts`, `settings-global-pages.spec.ts` | `applyShelfFilterPicks` and its untested branches; the settings pages and the sidebar |
| `onboarding.spec.ts`, `catalog-templates.spec.ts` | Add from template in both modes |
| `cloud-user-row.spec.ts`, `cloud-roles.spec.ts`, `household-member-cleanup.spec.ts` | the `User` row; roles on real SQL; cleanup with two people |
| `purge-two-households.spec.ts` | a purge leaves the other household alone |
| `shared-cart.spec.ts`, `shared-household.spec.ts` | one cart, three roles; two people in two browsers |
| `household-invites.spec.ts`, `household-ownership.spec.ts`, `household-switch.spec.ts` | invite and join; transfer and hand-over; switch and create |
| `household-activity-purges.spec.ts` | the Activity page and the danger zones |
| `location-people.spec.ts`, `location-sort.spec.ts` | people of a location (with its mutation table); personal order and sort |
| `settings/import-export-local.spec.ts`, `settings/import-export-cloud.spec.ts` | backup round trips |
| `settings/import-strategies.spec.ts`, `settings/import-households.spec.ts` | `clear` and `replace`; import as a member or manager |
| `settings/data-mode-migration.spec.ts` | copy between local and cloud |
| `settings/shelves.spec.ts`, `settings/recipes.spec.ts`, `settings/vendors.spec.ts`, `settings/locations.spec.ts` | the settings pages; notes inside other sections |

`cleanup-endpoint.spec.ts` and `cart-id-cross-user-leak.spec.ts` are in `e2e-cloud-cleanup.md`.
`location-switcher.spec.ts` and the projects of `a11y.spec.ts` are in `e2e-environment-databases.md`.

## No section of their own (read the file)

| Kind | Files |
|---|---|
| API only, cloud | `access-tokens-api`, `item-counts-api`, `links-api`, `location-items-api`, `mcp-suggestions-api`, `mcp-vendor-category-suggestions-api`, `move-stock-api`, `nutrients-api`, `stock-checked-api`, `vendor-categories-api` |
| live updates, cloud | `live-cart`, `live-pantry` (more in `docs/global/permissions/2026-12-06-live-updates-as-built.md`) |
| cloud | `client-too-old` |
| `pwa` only | `pwa-offline` |
| both modes | `back-scroll-position`, `cooking`, `descriptions`, `effect-filter`, `item-logs`, `item-management`, `missing-names`, `notes`, `settings/notes-tabs`, `shopping`, `unsaved-dialog-save` |
| helpers | `domOrder.ts` (`expectInDocumentOrder`), `headerRows.ts` (`readHeaderRows`), `saveDone.ts`, `timeouts.ts`, `liveSocket.ts`, `e2eDatabase.ts`, `selectedProjects.ts` |
