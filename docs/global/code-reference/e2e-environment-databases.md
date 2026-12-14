# E2E: running it and the databases

> Full reference for part of `e2e/CLAUDE.md`, which keeps only the rules and an
> index. Moved here word for word on 2026-12-14. **Keep it current:** when you change what a
> section describes, update it here. "Above" and "below" may point to a sibling file in this
> folder.

## E2E — Agent Rules

Playwright specs for the full stack. Structure and authoring conventions live in the
root `CLAUDE.md` → **E2E Test Format**. This file records the *environment* hazards —
each one has already cost a session by presenting as a code regression.

## Only one E2E suite may run on this machine at a time

`pnpm test:e2e` cannot run concurrently in two worktrees (or two agent sessions). The
ports are plain constants in `e2e/constants.ts` — `LOCAL_WEB_PORT 5175`,
`CLOUD_WEB_PORT 5174`, `CLOUD_SERVER_PORT 4001` and `PWA_WEB_PORT 5176` — with no env
override. Three of the four `webServer` entries set `reuseExistingServer: false`. The PWA one
sets `!process.env.CI`, so outside CI a `pwa` run REUSES a server that already listens on
`5176`, also one from another worktree with another build (checked 2026-12-14; this text said
"every entry" before). **There are four
ports, not three.** `PWA_WEB_PORT` arrived with the PWA work and is easy to miss when
checking whether the machine is free. Cloud specs additionally share one
database (the local E2E database for `cloud`, the Neon test branch for `cloud-neon`) under
the same `E2E_USER_ID`, so a concurrent run cross-contaminates rows even when the ports
happen to work out.

**The cloud web app's live socket goes to port 4001 too** (since households H3c-1, task
C.5). `e2e/playwright.config.ts` gives the cloud web server
`VITE_GRAPHQL_WS_URL=ws://localhost:4001/graphql` (`CLOUD_GRAPHQL_WS_URL`). Without it the
socket would go to the default `ws://localhost:4000`, which is the normal dev server. A
running dev server is not in E2E mode, so it ignores `e2eUserId` and refuses the socket
with `4401`; with no dev server the socket cannot open at all. Either way the live-update
tests in `live-cart.spec.ts` and `live-pantry.spec.ts` fail as if the code were broken.

**The symptom is not a port error.** Playwright starts, then dozens of specs fail with
`net::ERR_CONNECTION_REFUSED at http://localhost:5175/` because the other run tore the
vite server down mid-flight. That reads as a mass code regression; it is an environment
collision. It happened on 2026-08-27 between two worktrees.

**Start every E2E run through the heavy-run lock** (since 2026-12-07; root `CLAUDE.md`,
*Verification Gate*):

```bash
pnpm gate:e2e e2e/tests/shopping.spec.ts --project=local   # = scripts/heavy.sh pnpm test:e2e …
pnpm gate:e2e:all                                          # the release gate
pnpm gate:status                                           # who holds the lock, or "free"
```

The lock is one directory for the whole machine (`~/.cache/p1i/heavy.lock`). A second
run waits until the first one ends, and prints one line every 30 s naming the holder
(command, worktree, minutes). This replaces waiting by hand for a quiet window on the
four ports.

The lock only helps when every run uses it. A run started outside the lock (an old
session, a person at the terminal) can still collide. If you see ports in use while
you hold the lock, check who owns them:

```bash
for p in 5175 5174 5176 4001; do lsof -nP -iTCP:$p -sTCP:LISTEN; done
# identify the owner with: ps -o command -p <pid>
```

The process path names which worktree owns it. **Never kill the other session's
server.** A run showing `ERR_CONNECTION_REFUSED` is void — re-run it alone before
believing any failure.

## A filtered run starts only the servers that project needs

Since 2026-09-24 (issue #302), `e2e/playwright.config.ts` builds its `webServer`
array from the projects named on the command line:

| Command | Servers started |
|---|---|
| `--project=local` | `5175` |
| `--project=cloud` | `5174` + `4001` |
| `E2E_DATABASE=neon --project=cloud-neon` | `5174` + `4001` (the same ports: only one of `cloud` and `cloud-neon` exists in one run) |
| `--project=pwa` | `5176` (runs `pnpm --filter web build` first) |
| no `--project` | all four |

Before that change Playwright started **all four** servers whatever `--project`
said, because there is no per-project `webServer`. Three local-mode tests ran a
full production build for a PWA preview they never opened.

**The fallback is to start everything.** The config cannot read the selection
with confidence when `--ui` or `--debug` is passed, or when a `--project` value
is not exactly `local`, `cloud`, `cloud-neon` or `pwa` — a glob counts as unrecognised. In
those cases it starts all four, so a parsing mistake costs a slow run and never
a missing server.

**One spec crossed projects, and it had to be fixed for this to be true.**
`a11y.spec.ts` runs in both `local` and `pwa`, and its `offline banner a11y`
block sets `test.use({ baseURL: PWA_WEB_URL })` for its two tests. Under `local`
those two hit port `5176`, which a `--project=local` run no longer starts, and
they failed with `net::ERR_CONNECTION_REFUSED at http://localhost:5176/`. They
now carry a **describe-level** `test.skip` that skips them outside the `pwa`
project. They ran against the same server with the same code in both projects,
so nothing is lost — `pwa` still runs them.

**The skip must be at describe level, not in the test body.** The file's
top-level `beforeEach` also calls `page.goto('/')`, so a body-level
`test.skip(...)` runs after that hook has already hit `5176`. Measured: with the
skip in the body, `--project=local ... --grep "offline banner"` still reported
**2 failed**; with it at describe level, **2 skipped**. Describe level needs
`test.info().project.name` — the callback form of `test.skip` is handed
fixtures, not a `TestInfo`.

**Two consequences for the port check above.** A `--project=local` run leaves
`5174`, `5176` and `4001` free, so seeing them free does not mean nobody is
running E2E. And `pnpm test:e2e:all` (`e2e/run-all.sh`) runs its four rows
one after another, so it touches all four ports over its lifetime but rarely
more than two at a time.

## `pnpm test:e2e:all` runs four rows in one command

`e2e/run-all.sh` runs `local`, `cloud` (`E2E_DATABASE=local`), `cloud-neon`
(`E2E_DATABASE=neon`, the 9 files of `e2e/neonSpecs.ts` since 2026-12-05; 8 before) and `pwa` as four separate
Playwright invocations (since E2E speed plan task S.8, 2026-11-23; three before). With
`--full-neon` (`pnpm test:e2e:all:neon`, the checkpoint gate) it runs three: `local`,
`cloud-neon` with the WHOLE cloud list (`E2E_NEON_FULL=1`), and `pwa`. See *Which database
each cloud project uses* below. It does three things a plain `a && b && c` gets wrong:

1. It does **not** stop at the first failing row. All of them run, and a
   summary table at the end lists each row's result and elapsed time, and which
   database each cloud row used. The script exits non-zero if any row failed.
2. It gives each project its own HTML report directory
   (`playwright-report/local`, `/cloud`, `/cloud-neon`, `/pwa`) via
   `PLAYWRIGHT_HTML_OUTPUT_DIR`. One shared directory would let run 3 overwrite
   runs 1 and 2.
3. It sets `PLAYWRIGHT_HTML_OPEN=never`, so a failure does not open a browser
   and block a non-interactive run.

4. It writes `e2e-results/<project>.json` (Playwright's JSON report, since E2E speed plan
   task S.1) and, at the end, runs `scripts/spec/e2e-times.mjs` on the files of the rows it
   ran. That
   prints each project's total, its 15 slowest tests and the time per spec file. So every
   gate records the time of every test.
5. It copies `test-results/` to `e2e-results/test-results-<project>/` right after each
   project (since task S.5). The next Playwright run deletes `test-results/`, so before
   this a failure in `local` lost its `error-context.md`, trace and screenshot as soon as
   `cloud` started. A failed copy prints a warning and does not change the exit code.

`e2e-results/` is gitignored. Extra arguments are passed to every project run, e.g.
`pnpm test:e2e:all e2e/tests/a11y.spec.ts`. **Do not pass `--reporter=…`**: it replaces
the config's reporters, so no JSON report is written and the times are lost.

## A stale `generated/graphql.ts` breaks E2E with symptoms that point elsewhere

`apps/web/src/generated/graphql.ts` is gitignored, so a checkout or worktree can carry a
stale copy. When it is stale the app **fails to boot entirely** — `<div id="root">` stays
empty with a single `pageerror`:

```
The requested module '/src/generated/graphql.ts' does not provide
an export named 'useApplyShelfFilterPicksMutation'
```

Nothing in the failure says "codegen". What you see instead:

- `a11y.spec.ts` fails on `landmark-one-main` and `page-has-heading-one` — an empty body
  has no `<main>` and no `<h1>` — *not* on any real violation
- seeds die with `NotFoundError: One of the specified object stores was not found`,
  because `indexedDB.open()` created an empty v1 DB when Dexie never ran

Both look like genuine bugs in whatever you are working on.

**If a page renders nothing, or E2E fails on missing landmarks plus "object store not
found", run `pnpm codegen` from the repo root before investigating anything else.**
`EnterWorktree`'s hook runs it on creation, but the main checkout drifts on its own after
a branch switch. The root `pnpm build` runs codegen too — which is why it catches drift
that `pnpm test`, `pnpm check` and `build-storybook` all miss.

## Cloud E2E is not database-isolated

Cloud E2E never runs on the dev database (since 2026-08-30; see *Fixed* below). Since
2026-11-23 (E2E speed plan task S.8) the `cloud` project runs on the **local E2E database**
(`E2E_LOCAL_DATABASE_URL`, see the next section), and the `cloud-neon` project on the
**Neon test branch** (`TEST_DATABASE_URL` in `apps/server/.env`). Until that date `cloud`
ran on the Neon test branch. Both are ONE shared database each: every worktree and every
session that runs cloud E2E on this Mac uses the local one, and every machine uses the Neon
one. `verify:migration` uses the Neon one too.

So inside it, isolation is by **row ownership, not by database**. Every E2E user id starts
with `e2e-` (`E2E_USER_ID` is `'e2e-test-user'`, every other id is built from
`E2E_SECOND_USER_ID`). The `/e2e/cleanup` endpoint (`apps/server/src/lib/e2eCleanup.ts`,
its SQL in `apps/server/src/lib/e2eCleanupSql.ts`) deletes only the listed users' rows:
the households a listed user OWNS, the households whose members are ALL listed (decision
D6 of the E2E speed plan), the users' own role rows elsewhere, and the `User` rows. The
`{ "allE2eUsers": true }` form, used only by `e2e/global-setup.ts`, deletes every user
whose id starts with `e2e-` and every household with no member outside them. It never
deletes all data. **Do not describe the cleanup endpoint as wiping the database.** (Until
households H3a task 3.10 it ran `deleteMany({ where: { userId } })` per model; until E2E
speed plan task S.2 it ran 22 `deleteMany` in one array-form `$transaction`.)

**Since 2026-11-11 the shared test database carries the households H3a schema.** The main
session ran `verify:migration` there, which applies `drop_user_scope`: `Location` and the six
catalog models have no `userId` column, and `Location` has no `isDefault`. So **`main`'s
cloud E2E could not run on this database until H3a merged** (it is merged now): `main`'s server
wrote and read those columns. A cloud location is no longer "the default" (see below), and `/e2e/cleanup`
deletes **31** models on 2026-12-14 (the command below; 22 on 2026-11-23). It was 22 since households H7b task M.1 added `LocationPreference` (21 since
households H6b task K.1 added `OwnershipOffer`, 20 since
households H6 task J.1 added `HouseholdActivity`, 19 since households H5b task G.6 added
`HouseholdInvite`). Count the `DELETE` statements in the SQL:
`grep -cE '^ +DELETE FROM "' apps/server/src/lib/e2eCleanupSql.ts` gives **31** on
2026-12-14 (22 on 2026-11-23). (The old command counted `deleteMany` in `lib/e2eCleanup.ts`; since E2E speed
plan task S.2 it prints 0.)

The last E2E counts on the H3a branch, 2026-11-11, from **three separate runs** (not one
`pnpm test:e2e:all`): `cloud` **126 passed / 7 skipped**, `local` **178 passed / 6 skipped**,
`pwa` **73 passed**. Re-measure rather than quote.

The last whole gates, on `chore/e2e-speed-b` at `aa327e69` on 2026-11-23 (E2E speed plan task
S.9, after PR B: `cloud` on the local database, `cloud-neon` on Neon), each first try, no
retry, no flaky test, **all green**. Two `pnpm test:e2e:all` runs in a row, then one
`pnpm test:e2e:all:neon`:

| Row | Database | Gate run 1 | Gate run 2 | `test:e2e:all:neon` |
|---|---|---|---|---|
| `local` | — | 3m49s, 179 passed / 11 skipped | 3m51s, 179 / 11 | 3m47s, 179 / 11 |
| `cloud` | local Postgres | **4m16s** (255.0 s), 212 passed / 8 skipped | **4m04s** (243.3 s), 212 / 8 | — |
| `cloud-neon` | Neon test branch | 12m01s (720.5 s), 40 passed (8 files) | 11m51s (710.6 s), 40 passed | **39m10s** (2348.6 s), 212 passed / 8 skipped (all 40 files) |
| `pwa` | — | 1m38s, 73 passed | 1m37s, 73 passed | 1m36s, 73 passed |
| wall clock | | **21m44s** | **21m24s** | **44m33s** |

Load average (1 min, every 60 s): gate run 1 min 2.34, max 6.55, mean 4.26; gate run 2 min
2.20, max 7.33, mean 3.94; the Neon run min 2.30, max 6.32, mean 3.51. "Inactive" memory
never fell below 5.67 GB. Each `cloud` run's `globalSetup` deleted 35 E2E users left by the
run before (each test cleans in `beforeEach`, so a spec's last test leaves its rows). The
slowest `cloud-neon` file in the gate is `settings/import-export-cloud.spec.ts`, 290.1 s and
272.2 s.

The whole gate before PR B, `pnpm test:e2e:all` on `chore/e2e-speed` at `9e439f00` on 2026-11-23
(E2E speed plan task S.5, after PR A: one-trip cleanup, one cleanup per test, `globalSetup`),
first try, no retry, **all green**, 45m52s wall clock:

| Project | S.1 baseline (`11a9466b`, 2026-11-22) | S.5 (`9e439f00`) |
|---|---|---|
| `local` | 3m44s, 179 passed / 11 skipped | 3m42s (221.0 s), 179 passed / 11 skipped |
| `cloud` | 64m08s (3847.8 s), 210 passed / 8 skipped | **40m35s (2435.0 s)**, 212 passed / 8 skipped |
| `pwa` | 1m34s, 73 passed | 1m35s (93.7 s), 73 passed |
| whole gate | 69m26s | **45m52s** |

Load average (1 min, 46 samples every 60 s): 3.69 at the start, min 1.32, max 5.04, mean
2.52. "Inactive" memory never fell below 6.08 GB. The `cloud` project was about 12% slower
than the `--project=cloud` run of task S.3 (2177.8 s) on the same cleanup code. Almost
every spec file was slower, the browserless ones too (`location-scoped-writes.spec.ts`
48.9 → 63.5 s, `cloud-roles.spec.ts` 23.2 → 31.3 s), so the likely cause is a slower
network or database that day, not the code. That was not proved. The 10 slowest `cloud`
files (s): `settings/import-export-cloud` 259.9, `location-people` 172.3,
`household-ownership` 148.0, `household-invites` 131.5, `item-management` 127.6,
`unified-item-search` 111.2, `location-switcher` 104.6, `settings/tags` 101.6,
`household-activity-purges` 99.2, `settings/import-households` 86.9.

The gate before it, `pnpm test:e2e:all` on `feature/households-h7b` at `14f9501c` on
2026-11-22 (households H7 task M.6), first try, no retry, **all green**: `local` **179
passed / 11 skipped** in 3m46s, `cloud` **210 passed / 8 skipped** in 65m39s, `pwa` **73
passed** in 1m36s. Load average 11.2 at the start (falling, from the `pnpm test` run just
before it), then 1.6 to 2.9 for the rest of the run. The `location-switcher.spec.ts` wait for
"Home" (below) did not fail this time.

The gate before it, `pnpm test:e2e:all` on `feature/households-h7a` at `82426224` on
2026-11-21 (households H7 task L.7), first run: `local` **178 passed / 11 skipped** in
3m42s, `cloud` **201 passed / 7 skipped / 2 failed** in 67m53s, `pwa` **73 passed** in
1m34s. Load average between 1.7 and 3.4 during the run. Neither failure was caused by H7a:

| Failed test | Error | Alone |
|---|---|---|
| `location-switcher.spec.ts:168` ("Manage" navigates…) | `toBeVisible` on `getByRole('main').getByText('Home')` timed out at 5 s; the page snapshot at the failure shows the row | the file passed 17 of 17 once; another run failed a DIFFERENT test of the file (`:121`) on the same line of `seedOfficeLocation` |
| `shared-household.spec.ts:338` | `apiRequestContext.delete: socket hang up` on `DELETE /e2e/cleanup`, in the `afterEach` | passed |

**`location-switcher.spec.ts` waits close to Playwright's 5 s `expect` budget for the cloud
locations list**, right after first sign-in. Measured with `--trace on`, the same `expect`
took 3.9 s and 2.9 s on this branch, and 3.9 s and 5.0 s on `develop` at `9701ddff`, before
H7a. So the wait is older than H7a, and a slow answer from the Neon test branch is enough to
fail it. Not fixed here.

The second whole gate on the same branch, at `ef8982fb` (the same code; only docs after
`82426224`), 2026-11-21, first try, no retry: `local` **178 passed / 11 skipped** in 3m40s,
`cloud` **203 passed / 7 skipped** in 63m00s, `pwa` **73 passed** in 1m34s, all green. Load
average 2.0 to 2.3.

The gate before it, `pnpm test:e2e:all` on `feature/households-h6b` at `5cd82bf4` on
2026-11-20 (households H6b task K.9), all three green on the first run, no retry, no flaky
test: `local` **178 passed / 11 skipped** in 3m39s, `cloud` **197 passed / 7 skipped** in
58m43s, `pwa` **73 passed** in 1m34s; 63m56s in all. Load average 2.70 at the start, 2.81 at
the end, between 1.2 and 1.9 during the `cloud` run. `cloud` grew by 9 tests
(`household-ownership.spec.ts`) and by about 8.5 minutes.

The gate before it, `pnpm test:e2e:all` on `feature/households-h6a` on 2026-11-20 (households
H6 task J.9), all three green with no retry: `local` **178 passed / 11 skipped** in 3m36s,
`cloud` **188 passed / 7 skipped** in 50m22s, `pwa` **73 passed** in 1m34s; 55m32s in all.
Load average 1.73 at the start, 2.64 at the end. The `cloud` project is now most of the time.
The run before it failed one `cloud` test, `settings-global-pages.spec.ts`, which lists
every household sidebar link and did not expect the new **Activity** link. **A task that
adds a sidebar link must update that list.** (Before: on `feature/households-h5c` on
2026-11-19, `local` 178 / 11 skipped in 3m38s, `cloud` 179 / 7 skipped in 46m35s, `pwa` 73
in 1m34s.)

This was obscured for a while by a leftover `MONGODB_URI` from the MongoDB → Prisma
migration, which made the config *look* isolated. The server never read it (Prisma reads
`DATABASE_URL`/`DIRECT_URL`), so it was inert rather than erroring. Removed in PR #242;
the real invariant is now commented in `e2e/playwright.config.ts`.

**Fixed (2026-08-30, cloud locations PR 1).** The switch is an in-process datasource
override in `apps/server/src/lib/prisma.ts`, not a `webServer` env var: the cloud
`webServer` entry in `e2e/playwright.config.ts` passes no database URL of any kind — it
sets `E2E_TEST_MODE=true` (alongside `PORT` and `CLIENT_ORIGIN`), and when
`prisma.ts` sees that flag it points the runtime Prisma client at `TEST_DATABASE_URL`
(read from `apps/server/.env`, a dedicated Neon branch — see `apps/server/.env.example`)
instead of `DATABASE_URL`. `TEST_DIRECT_URL` has no runtime consumer today — it exists
for Prisma **migrations** against that same branch (`prisma migrate deploy` /
`migrate resolve`, run manually) and will be read by a later task's
`scripts/verify-migration.ts`. Row-ownership scoping under `E2E_USER_ID` still applies on
top of this and `/e2e/cleanup` is unchanged — but a spec that needs a second synthetic
user no longer leaves rows in the dev database. If `E2E_TEST_MODE=true` and
`TEST_DATABASE_URL` is unset, `prisma.ts` throws rather than falling back to
`DATABASE_URL` (covered by `apps/server/src/lib/prisma.test.ts`) — so a missing test
database fails loudly instead of silently writing multi-user fixtures into dev.

## The local E2E database — since 2026-11-23 (E2E speed plan, task S.7)

The `cloud` project can run on a Postgres on this Mac instead of the Neon test branch. A
query there takes well under 1 ms, against about 52 ms on Neon. The server picks the
database with `E2E_DATABASE` (`apps/server/src/lib/prisma.ts`, task S.6):

| `E2E_DATABASE` | Database | Variable in `apps/server/.env` |
|---|---|---|
| `local`, or unset | the local E2E database | `E2E_LOCAL_DATABASE_URL` |
| `neon` | the Neon test branch | `TEST_DATABASE_URL` |

**Until `E2E_LOCAL_DATABASE_URL` is set, `--project=cloud` does not start:** with
`E2E_DATABASE` unset the server asks for the local URL. Set it up (below), or run the cloud
specs on Neon with `E2E_DATABASE=neon pnpm test:e2e --project=cloud-neon`.

### It must match Neon

Read on 2026-11-22 by the owner, on the Neon TEST branch and on production:

| Setting | Neon (TEST and production) | Local |
|---|---|---|
| Version | PostgreSQL 17.12 | PostgreSQL 17.12 (Homebrew `postgresql@17`, installed 2026-11-23) |
| Locale provider (`datlocprovider`) | `b` (builtin) | `b` (builtin) |
| Locale (`datlocale`) | `C.UTF-8` | `C.UTF-8` |
| `datcollate`, `datctype` | `C.UTF-8` | `C` (the builtin provider does not use them for sorting) |
| Time zone | GMT | `UTC` (set on the database) |

Why it matters: `householdMembers` and `locationPeople` sort names in SQL, and
`location-people.spec.ts` and `household-invites.spec.ts` check that order. Another
collation sorts "ben" and "Bea" differently. With the builtin provider and `C.UTF-8`, text
sorts by code point, the same on every machine. **Nothing checks the version or the
collation at run time.** When Neon moves to a new major version, a person must notice and
change the local database too.

### Set it up (a person runs these; no agent does)

1. Install and start Postgres 17 (owner answer P1-A):

   ```bash
   brew install postgresql@17
   brew services start postgresql@17
   ```

   It listens on `localhost` only. Homebrew's `initdb` uses the shell's locale for the
   cluster (`en_US.UTF-8` here). That does not matter: the database sets its own.
2. Create the database with Neon's locale provider, and set its time zone:

   ```bash
   createdb -h localhost --template=template0 --locale-provider=builtin \
     --builtin-locale=C.UTF-8 --locale=C p1i_e2e
   psql -h localhost -d postgres -c "ALTER DATABASE p1i_e2e SET timezone TO 'UTC'"
   ```

   `--locale=C` sets only `datcollate` and `datctype`. Do not pass `--locale=C.UTF-8`:
   macOS may have no libc `C.UTF-8` locale. Check it with the P2 query. `datlocprovider`
   must be `b` and `datlocale` must be `C.UTF-8`:

   ```bash
   psql -h localhost -d p1i_e2e -c "SELECT datcollate, datctype, datlocprovider, datlocale FROM pg_database WHERE datname = current_database();"
   ```

   (Do not use `current_setting('lc_collate')`: Postgres 16 removed that setting.)
3. Put the URL in `apps/server/.env`, never in the repo:

   ```bash
   E2E_LOCAL_DATABASE_URL="postgresql://<your mac user>@localhost:5432/p1i_e2e"
   ```

   The server and the script refuse a host that is not `localhost`, `127.0.0.1`, `::1` or a
   socket path, and a URL that names the same database as any other `*_URL` variable
   (`DATABASE_URL`, `DIRECT_URL`, `TEST_DATABASE_URL`, …). **`postgresql://<user>@/p1i_e2e?host=/tmp`
   is refused**: a user with no host is not a valid URL in Node. Use `localhost`, or
   `postgresql:///p1i_e2e?host=/tmp`.
4. Apply the migrations, then check:

   ```bash
   pnpm --filter server e2e:db:migrate   # prisma migrate deploy
   pnpm --filter server e2e:db:status    # expect "Database schema is up to date!"
   ```

**After every new migration, run `pnpm --filter server e2e:db:migrate`.** Nothing applies
migrations to the local database by itself. The `cloud` run stops at the start until you do
(since task S.8): `globalSetup` (`e2e/global-setup.ts`) reads `GET /e2e/database` and
throws when fewer migrations are applied than there are migration folders, or when the
newest applied name sorts before the newest folder. Measured with an extra empty folder:
"21 migrations applied, 22 migration folders".

### What `e2e:db:migrate` and `e2e:db:status` do

Both run `apps/server/scripts/e2eLocalDb.ts`:

1. It reads `apps/server/.env`. A value already set in the shell wins, as with
   `dotenv/config`.
2. It refuses to go on unless `E2E_LOCAL_DATABASE_URL` is set and passes the task S.6 checks
   (`assertLocalE2eDatabaseUrl` in `apps/server/src/lib/databaseUrl.ts`, the same function
   the server calls). The identity check runs twice: on the merged environment, and on
   `.env` alone, so a shell value cannot hide a `.env` variable that names the same
   database.
3. It runs `pnpm exec prisma migrate deploy` (or `migrate status`) with **both**
   `DATABASE_URL` and `DIRECT_URL` set to the local URL. `schema.prisma` reads
   `url = env("DATABASE_URL")` and `directUrl = env("DIRECT_URL")`, and Prisma Migrate uses
   `directUrl`. With only `DATABASE_URL` changed, the migration would go to the database
   that `DIRECT_URL` names in `.env`: the DEV database.

No message of the script prints a URL or a host. Its tests (`scripts/e2eLocalDb.test.ts`)
use made-up URLs and a fake runner; they never run Prisma.

## Which database each cloud project uses — since 2026-11-23 (E2E speed plan, task S.8)

The cloud specs run in ONE of two projects. Which one exists depends on `E2E_DATABASE`
(`e2e/helpers/e2eDatabase.ts`; the same rule as the server). Only one exists in one
Playwright run, because both use the same API server (port 4001), and one server uses one
database.

| Project | `E2E_DATABASE` | Database | Spec files |
|---|---|---|---|
| `cloud` | `local`, or unset | the local E2E database (`E2E_LOCAL_DATABASE_URL`) | all of `CLOUD_SPECS` (71 on 2026-12-14; 60 on 2026-12-07, after MCP plan PR 3b added `account-tokens.spec.ts`; 59 after MCP plan PR 2b added `mcp-shopping-api.spec.ts`; 58 after MCP plan PR 2a added `access-tokens-api.spec.ts`; 57 after MCP plan PR 1c added `stock-checked-api.spec.ts`; 56 on `develop` at `7b21bf95` before it; 53 on 2026-12-05, after bulk edit items PR B; 52 after PR A; 48 on 2026-11-30) |
| `cloud-neon` | `neon` | the Neon test branch (`TEST_DATABASE_URL`) | the 9 files of `NEON_SPECS` (`e2e/neonSpecs.ts`, each with its reason; 8 until 2026-12-05), or all of `CLOUD_SPECS` with `E2E_NEON_FULL=1` |

| Command | Runs |
|---|---|
| `pnpm test:e2e:all` | the release gate, run only on a PR into `main` (owner rule, 2026-12-05): `local`, `cloud` (local database), `cloud-neon` (9 files on Neon), `pwa`. A PR into `develop` runs only its touched spec files |
| `pnpm test:e2e:all:neon` | the checkpoint gate: `local`, `cloud-neon` with the WHOLE cloud list on Neon, `pwa`. A named step of every checkpoint release (section 15 of `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`) |
| `pnpm test:e2e --project=cloud <files>` | some cloud files on the local database |
| `E2E_DATABASE=neon pnpm test:e2e --project=cloud-neon <files>` | some cloud files on Neon |

The config throws at load when a `NEON_SPECS` entry is not in `CLOUD_SPECS`, when
`--project=cloud-neon` is asked for without `E2E_DATABASE=neon`, and when `--project=cloud`
is asked for with it. Each message gives the command to use.

**`globalSetup` checks the database before the first test.** It reads `GET /e2e/database`
(`apps/server/src/lib/e2eDatabase.ts`, E2E mode only; it answers `kind` and the migration
names, never a URL or a host) and throws when `kind` is not the one this run expects, or
when the database is behind the migration folders. Then it runs the `allE2eUsers` cleanup.

### `cloud` green on the local database is not Neon green

A query on the local database takes well under 1 ms. On Neon it takes about 52 ms. Some
things only Neon shows:

| What | Why the local database hides it | What catches it |
|---|---|---|
| the Neon pooler (prepared statements, connection limits) | the local URL is a direct connection | every `cloud-neon` file |
| latency races (two requests that overlap only because each query is slow) | the window closes | `household-ownership.spec.ts` (two accepts at once), `live-cart.spec.ts`, `live-pantry.spec.ts`, in `cloud-neon` |
| waits that are long enough only on a fast database (`location-switcher.spec.ts` waits up to 5 s for "Home", and took 3.9 s and 5.0 s on Neon) | everything answers fast | the checkpoint gate only: the file is not in `cloud-neon` |
| sort order of text in SQL | another collation sorts names differently | the local database is made with Neon's locale (see *It must match Neon*); nothing checks it at run time |
| another Postgres major version | — | the version is matched by hand; nothing checks it at run time |
| a stale local database | nothing migrates it by itself | `globalSetup` stops the run |
| Neon cold start after the branch was idle | not a thing locally | a slow FIRST `cloud-neon` request is not a code failure |

So **a red `cloud-neon` row with a green `cloud` row is a real signal**, not noise to
re-run away. And a file you changed that is NOT in `NEON_SPECS` has run only on the local
database until the next checkpoint gate. If it depends on timing or locks, run it once on
Neon yourself: `E2E_DATABASE=neon pnpm test:e2e --project=cloud-neon <file>` does not work
for a file outside `NEON_SPECS` (it selects nothing), so use
`E2E_DATABASE=neon E2E_NEON_FULL=1 pnpm test:e2e --project=cloud-neon <file>`.
