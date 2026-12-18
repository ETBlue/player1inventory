# Verification gate: full text and history

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

### Verification Gate

After each implementation phase (each numbered step in an implementation plan), run the full quality gate. **Each command must be run with an explicit path** — do not rely on `cd` persisting between Bash tool calls:

```bash
pnpm lint                                  # ROOT, not apps/web: web src + e2e/ (see below)
pnpm build 2>&1 | tee /tmp/p1i-build.log   # FULL build from repo root: codegen + web (tsc -b && vite) + server (tsc + esbuild bundle + start check) + e2e/ type-check
(cd apps/web && pnpm build-storybook)
pnpm check                                 # ROOT, not apps/web: web src + e2e/ (see below)
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm test                                        # BOTH suites — web + server, run from the repo root
```

**The first line is the ROOT `pnpm lint`, not `(cd apps/web && pnpm lint)`.** Since
2026-10-11 the root script is `pnpm --filter web lint && pnpm lint:e2e`, so it lints
`apps/web/src` and `e2e/`. The web-only form skips `e2e/` entirely.

**`pnpm check` is the ROOT one too, since 2026-10-30 (issue #346).** The root script is
`pnpm --filter web check && pnpm check:e2e`, so it checks lint, formatting and import order
in both `apps/web/src` and `e2e/`. This line was `(cd apps/web && pnpm check)` until that
date, which was correct while `e2e/` had no formatter — it does now, so the web-only form
skips half the work. Nothing else in the gate checks `e2e/` formatting: `pnpm lint` runs
`biome lint`, not `biome check`, and `pnpm build` only type-checks.

**`pnpm build` now type-checks `e2e/` as well.** Its last step is `pnpm typecheck:e2e`
(`tsc -p e2e/tsconfig.json`). There is no extra command to remember — the same way
`apps/server`'s build already carries a second pass for `scripts/`.

**`pnpm test` runs both workspaces.** The root script is `pnpm -r test`, which recurses into
every workspace package that defines a `test` script — today `apps/web` (**5107 tests**
across 453 files) and `apps/server` (**3269** across 98). Measured 2026-12-01 on
`feature/catalog-name-i18n-web-display`, after catalog names PR 4 was rebased onto `develop`
at `41b81232` (it said 4956 / 439 and 3269 / 98 on 2026-11-30 on
`feature/quick-edit-stock-settings`, after task Q.10 of the quick edit stock settings plan,
4819 / 431 and 3269 / 98 earlier that day on
`feature/settings-link-back-levels`, after task B.11 of the settings link and Back plan, 4748 / 426 and 3269 / 98 earlier that day on `feature/catalog-name-i18n-web-data`, after
task W.7 of catalog names PR 3, 4612 /
419 and 3239 / 98 on 2026-11-29 on `feature/catalog-name-i18n-server`, after task S.7 of
catalog names PR 2, 4403 /
407 and 3026 / 94 on 2026-11-27 on `feature/item-stock-active-web`, after task W.7 of the
"Active here" switch, 3899 /
378 and 2834 / 89 on 2026-11-22 on `feature/households-h7b`, after households H7b task
M.6, 3840 / 373 and 2767 / 87
on 2026-11-21 on `feature/households-h7a`, 3729 / 364 and 2689 / 85 on 2026-11-20 on
`feature/households-h6b`, after households H6b task K.9, and 3607 / 360 and 2563 / 83
the same day on `feature/households-h6a`, after households H6a task J.9, 3454 / 347 and 2401 / 78 on
2026-11-19 on `feature/households-h5c`, after households H5c task H.9, 3319 / 337 and 2111 / 76
at `develop` `712f76f6`, before H5c, 3102 / 325 and 2104 / 76 on 2026-11-18 on
`feature/households-h5b`, after households H5b task G.10, 2922 / 305 and 1820 / 70
on 2026-11-17 on `feature/households-h5`, after households H5a task F.9, 2678 / 283 and 1765 / 67
earlier that day on `feature/households-h4`, after households H4, 2586 / 281 and 1566 / 64 on
2026-11-16 after households H3c-2, 2577 / 281 and 1412 / 61
after H3c-1 the same day, 2543 / 276 and 1274 / 52 on
2026-11-15 on `feature/households-h3b`, 2549 / 277 and 1244 / 51 earlier that
day, 2529 / 275 and 1161 / 47 on 2026-11-11, on H3a, and
2321 / 251 and 522 / 32 on 2026-10-28, before households H3a), plus **80** in `scripts/spec` from `pnpm test:spec` (70 on 2026-11-22).

A short history of these numbers, because they move almost every week and briefs keep
quoting them: they said ~1700 and ~100 until 2026-09-29; `apps/server` said 259 across 20
until cloud locations PR 4a added 87 tests (69 in 4 new files, 18 in 3 existing ones), and
**340** for a few hours on 2026-10-02 between 4a's task 7 and its task 8. `apps/web` stood
at 2259 across 249 through the whole of 4a, which is server-only. PR 4b moved it to **2285
across 248** — more tests in fewer files, because it deleted `flattenPayloadForCloud` and
`MigrationLocationWarningDialog` and the files that tested them, and it said that until
2026-10-28. The import ownership guard (issue #327) then moved `apps/server` from **391 / 27**
to **522 / 32** — **131** new tests, 125 of them in 5 new files and 6 added to
`src/lib/authz.test.ts`, almost all two-user ownership fixtures — and `apps/web` from
2313 / 251 to **2321 / 251**. **Re-measure rather than
quote any of this.** Both are
`vitest run`, so the root command is non-interactive and
never drops into watch mode. Packages without a `test` script (`apps/design`, `packages/types`)
are skipped silently.

After the two workspaces, `pnpm test` also runs `pnpm test:spec` — the `node --test`
suite for `scripts/spec/`, the living spec site build. `pnpm -r` never runs the root
package's own scripts, so without this chain those tests would run nowhere.

There is **no separate server command to remember** — that was the bug. Narrower scripts
still exist for the fast path when you know what you touched:

| Script | Scope |
|---|---|
| `pnpm test` | both suites — **use this in the gate** |
| `pnpm test:web` | `apps/web` only (~50s) |
| `pnpm test:server` | `apps/server` only (~2s) |

Run the whole thing from the repo root, not `(cd apps/web && …)` — a web-only run cannot
fail on a broken resolver. The root `pnpm build` type-checks `apps/server` but never
executes its tests, and lint / Biome / build-storybook do not touch it at all, so before
this was wired up a resolver could be logically broken and still pass every other command
in the gate. That is exactly how three failing purge tests sat on `main` unnoticed (issue
#250 — see `docs/global/bugs/2026-08-24-bug-purge-mocks-missing-shelf.md`).

`.husky/pre-push` also runs `pnpm test`, so pushing now exercises both suites too.

**Run the root `pnpm build`, not `(cd apps/web && pnpm build)`.** The root build is the *full* build — it runs `pnpm codegen` (regenerating GraphQL types from the current schema + operations, catching codegen drift) and type-checks **both** `apps/web` and `apps/server` via `tsc`. The web-only build skips codegen and the server, and `pnpm test` (vitest/esbuild), `pnpm check` (Biome), and `pnpm build-storybook` all skip a full type-check — so type-flow errors (e.g. `possibly null` from `.filter(Boolean)`) and codegen mismatches slip through every other check and only fail in the Cloudflare production build. The root `pnpm build` mirrors that production build and catches them locally.

**EVERY web test and story file IS type-checked — since 2026-10-30 (issue #340).**
`apps/web/tsconfig.app.json:37` still excludes `**/*.test.ts`, `**/*.test.tsx` and
`**/*.stories.tsx`, so that config checks source files only. A second config,
`apps/web/tsconfig.test.json`, checks those files in a pass of its own. `apps/web`'s two
scripts now read:

```
build:     tsc -b && tsc -p tsconfig.test.json && vite build
typecheck: tsc -b && tsc -p tsconfig.test.json
```

**What this pass does NOT catch: an extra key in an untyped mock payload.** Measured
2026-10-31, and it matters because it is easy to assume otherwise.

| Mock shape | A key the result type does not have is |
|---|---|
| `vi.mocked(typedThing).mockReturnValue({ … })` | **caught** — the generated type is applied |
| bare `const m = vi.fn()`, then `m.mockReturnValue({ … })` | **not caught** — `vi.fn()` with no type parameter accepts anything |
| a plain object literal passed to `MockedProvider` | **not caught** — not excess-property-checked |

Proved both ways in `src/routes/cooking.cloud.test.tsx`: `zzzBogus: 1` inside
`mockUseGetItemsQuery.mockReturnValue({ … })` gives **0** errors, while the same key
inside a `vi.mocked(...)` return gives **1**. A genuinely wrong type in the same file
(`const zzzProbe: number = "x"`) is caught either way, so the pass itself is working.

**The consequence, measured on issue #359 step one:** removing the `userId` selection from
every GraphQL document regenerated the types and **17 files still referenced the field**,
yet `pnpm build` was clean on the first run. Nothing failed. The cleanup of those 17 was
tidying, not forced repair — do not read it as "the type-check caught these".

So when a selection set or a required field changes, **grep the test files yourself.** The
type-check narrows what you have to check; it does not remove the need to check.

**All 358 of them, with no exclusions.** The config's `exclude` list was a backlog and it
is now empty. Issue #340 step 3 emptied it in three waves:

| Wave | Files taken off | Errors they held |
|---|---|---|
| start (steps 1 and 2) | — | 115 files on the list, **726** errors |
| 1 | 6 | **405** — `lib/quantityUtils` 148, `ItemCard` 95, `lib/importData` 64, `lib/sortUtils` 46, `db/operations` 30, `lib/filterUtils` 22 |
| 2 | 14 | **149**, incl. `hooks/useShoppingCart.test.ts` — the file the issue was filed for |
| 3 | **95** | **174** in 73 files, plus 22 clean smoke tests that were on the list only because their story was |

**Re-measure rather than quote any of these**, and measure the FILE COUNT, not the error
count — see the four traps in that file's header comment. Two of them are what makes the
error count untrustworthy:

- **`"exclude": []` must stay, and deleting the key is NOT the same thing.** `exclude` is
  inherited through `extends`, and `tsconfig.app.json:38` excludes exactly the three
  patterns this config exists to check. Measured 2026-10-30: with the key deleted,
  `tsc --listFiles` finds **1** test or story file instead of 358 and reports **1** error
  instead of 0. A near-zero error count here means a broken config, not a clean tree.
- **Do not strip the comments with a regex on `//`** to build a probe. It eats the `/**/`
  inside `src/**/*.test.ts` and leaves an `include` of `src*.test.ts`, which checks **0**
  files and reports **1** error. Same shape of lie, different cause.
- A probe config written to `/tmp` resolves `typeRoots` from `/tmp/node_modules/@types`
  and reports a single misleading `TS2688` before checking any file. Put it in the repo.
- **`exclude` removes a file only from the ROOT set.** A file an included file imports is
  still pulled in and still checked. That is why 22 clean `*.stories.test.tsx` smoke
  tests sat on the old list: each calls `composeStories` on an excluded story, so
  excluding the story alone left its errors reported against the smoke test. A pair moves
  together, in both directions.

**One file needs a `files` entry, and would be silently unchecked without it.**
`src/hooks/useItems.test.ts` and `src/hooks/useItems.test.tsx` share a path minus
extension. TypeScript's include GLOB EXPANSION keeps one file per such path and `.ts`
wins, so the `.tsx` was in no program at all — it reported 0 errors because nothing
checked it. **Emptying `exclude` does not fix that**; the dedup is in the expansion. A
`files` entry is not glob-expanded, so `"files": ["src/hooks/useItems.test.tsx"]` puts it
in the root set. Measured: `tsc --listFiles` goes from 0 matches to 1, and the file then
reported its own 2 errors (`TS2550 Object.hasOwn`, `TS2532`). It is the only collision
today. List them with:

```bash
git ls-files apps/web/src | grep -E '\.(test|stories)\.tsx?$' \
  | sed -E 's/\.(ts|tsx)$//' | sort | uniq -d
```

Proved by mutation on 2026-10-30, in both directions while the list still had entries.
The same line, `export const __mutationProbe: number = 'not a number'`, appended to one
file at a time:

| File it was appended to | Root `pnpm build` |
|---|---|
| `apps/web/src/hooks/useVendors.test.ts` (checked) | **exit 2**, `src/hooks/useVendors.test.ts(250,14): error TS2322: Type 'string' is not assignable to type 'number'.` |
| `apps/web/src/hooks/useShoppingCart.test.ts` (excluded at the time) | **exit 0**, no error reported |

The second row is what made the first one mean something. **Both files behave like the
first row now**, so to repeat this you need a new probe: there is no excluded file left.

**A shared helper for the biggest cause.** `noUncheckedIndexedAccess` turns every
`rows[0]`, `mock.calls[0]` and `.find()` result into a possibly-undefined value, and that
was 51 of wave 2's 149 errors and about 40 of wave 3's 174. `apps/web/src/test/narrow.ts`
holds `elementAt`, `defined` and `callArgs`, which narrow AND fail with a message naming
the array and the index. Use them instead of `!`. `?.` is fine for a POSITIVE assertion
but wrong for a negative one: on an empty array `expect(row?.name).toBeUndefined()`
passes. (`lib/importData.test.ts` and `db/operations.test.ts` still carry wave 1's
private copies of `defined`. `src/stories/Colors.stories.tsx` deliberately does NOT
import this module — that file ships in the Storybook build.)

**Two ES2022 methods are off limits, and Biome pushes you onto one of them.** `lib` is
`ES2020`, so `Array.prototype.at` and `Object.hasOwn` are both `TS2550`. Use
`elementAt(arr, arr.length - 1)` for the first. For the second, use
`Object.keys(obj)` with `not.toContain` — **not**
`Object.prototype.hasOwnProperty.call`: Biome's `noPrototypeBuiltins` rejects that form
and offers `Object.hasOwn` as a **safe** fix, which `lint-staged`'s
`biome check --write --unsafe` applies, putting the type error back inside the commit
meant to remove it. `Object.keys` is the one form both tools accept, and it still lists a
key whose value is `undefined`. Hit on 2026-10-30 in `hooks/useItems.test.tsx`.

**The old rule is now true everywhere.** "The argument is required, so `tsc` catches a
call site that forgets it" holds for source files AND for test and story files. The hole
this issue was filed for — three `useCheckout()` calls in
`apps/web/src/hooks/useShoppingCart.test.ts` omitting a required `items` while the whole
gate stayed green — is closed, and so is every other instance of it.

**What `tsc` on test files actually caught, as evidence it earns its 3.9 seconds.** None
of these could be seen by `pnpm test`, `pnpm check` or `pnpm build-storybook`:

- **a real Storybook defect.** `src/stories/Colors.stories.tsx` read
  `colors[name].tint`; the token has only `inverse` and `default`, so ten swatches on the
  "Colors by Hue" page rendered with NO background. Its smoke test has one assertion, on
  static text, and stayed green when the swatch was pointed at the wrong token on purpose.
- **three dead props passed for months.** `addTypename` on `MockedProvider` (removed in
  `@apollo/client` 4; the repo is on 4.1.6), `onReorder` on `ShelfList` (never existed —
  the component's first commit, `4c36bf85` on 2026-04-19, already had four props), and
  `createdAt` on `TagType`. React drops an unknown prop silently, so nothing failed.
- **stale Dexie seed keys**: `status` and `createdAt` written to `shoppingCarts`, which
  is `{ id, lastPurchasedAt? }`.
- **23 casts deleted**, net, across the three waves' files — most of them
  `as ReturnType<typeof someHook>` on a mutation-result stub that was missing a field.
  The cast was the reason the missing field was invisible.

**It does not catch everything, and two gaps are worth naming.** Writing a mutation check
for every reshaped fixture in wave 3 found **nine pre-existing vacuous tests** — tests
that stay green when the behaviour they name is deleted — and `tsc` had nothing to say
about any of them. See issue #364 for the list and the measured mutation for each. A
type-correct fixture is not an asserted fixture.

**`pnpm --filter web typecheck` used to check NOTHING, and that is now fixed.** It was
`tsc --noEmit` against `apps/web/tsconfig.json`, which is a solution file: `files: []` plus
two `references`. Outside build mode `tsc` honours `files: []` and checks zero files.
Measured 2026-10-30: `tsc --noEmit --listFiles` printed **0** lines and the command took
**0.06s**. So the root `pnpm typecheck` never type-checked `apps/web` at all, and only
`pnpm build`'s `tsc -b` did. Both scripts now start with `tsc -b`.

**The two passes OVERLAP, unlike `apps/server`'s.** Test files import from `src`, so
TypeScript pulls those source files into the second program and checks them twice. Measured
2026-10-30 with `--listFiles`, after the exclude list was emptied: **1391** files in the
`tsconfig.app.json` pass and **1845** in the `tsconfig.test.json` pass, of which **358** are
test and story files, the rest source files checked a second time. The second number grew
from 1728 as the three waves of step 3 added files back: 1728 → 1734 → … → **1845**.

**That costs about 3.9 seconds, and it is a real cost.** Measured 2026-10-30, three runs of
each form, interleaved so load drift hits both equally, `rm -rf apps/web/node_modules/.tmp`
and `rm -rf apps/web/dist` before every run, load average between 3.98 and 5.27 throughout:

| Command | Three runs | Mean |
|---|---|---|
| `tsc -b` alone (what `build` used to type-check) | 3.35s, 3.38s, 3.68s | 3.47s |
| `tsc -p tsconfig.test.json` alone | 3.92s, 4.32s, 4.86s | 4.37s |
| `pnpm --filter web build` **before** | 7.34s, 6.92s, 6.90s | **7.05s** |
| `pnpm --filter web build` **after** | 11.00s, 11.09s, 10.74s | **10.94s** |
| `pnpm --filter web typecheck` before (checked 0 files) | 0.07s, 0.05s, 0.06s | 0.06s |
| `pnpm --filter web typecheck` after | 7.15s, 9.14s, 8.16s | 8.15s |

So `pnpm --filter web build` is about **56% slower**, and the whole root `pnpm build` grows
by the same ~3.9s. Re-measured on 2026-10-30 with all 358 files in the second program and
nothing excluded, three runs, load average 2.90–4.27: **11.82s, 11.28s, 11.29s**. So
emptying the exclude list cost about **0.5s** on top of the 10.94s that adding the config
already cost — the 95 files were being pulled in as imports and checked anyway (see trap
(c) in `tsconfig.test.json`); what changed is that their errors are now REPORTED. The second pass writes no build info — it is run with `tsc -p`, not
`tsc -b`, and sets neither `incremental` nor `tsBuildInfoFile` — so it re-checks everything
every time and will not get cheaper on a warm tree.

**`e2e/` IS type-checked and linted — since 2026-10-11 (issue #322).** Before that date
nothing checked it: Playwright transpiles each spec with esbuild, which strips types without
checking them, and both root Biome scripts were `pnpm --filter web …`. A type error in a
spec was reported nowhere, which is how 63 `TS2559` errors sat in `a11y.spec.ts` while every
gate command passed.

| Command | What it does | In the gate via |
|---|---|---|
| `pnpm typecheck:e2e` | `tsc -p e2e/tsconfig.json` — every `.ts` under `e2e/`, no exclusions | the last step of root `pnpm build` |
| `pnpm lint:e2e` | `biome lint ./e2e`, using the root `biome.jsonc` | the second half of root `pnpm lint` |
| `pnpm check:e2e` | `biome check ./e2e` — lint **and** format **and** import order | the second half of root `pnpm check` |
| `pnpm format:e2e` | `biome format ./e2e --write` | the second half of root `pnpm format` |

For a few hours on 2026-10-11, `e2e/tests/a11y.spec.ts` was excluded from that tsconfig,
with a second config `e2e/tsconfig.a11y.json` and a `typecheck:e2e:a11y` script as the
removal condition. Issue #322 task 3 fixed the 63 `TS2559` errors, so all three are gone.
**`pnpm typecheck:e2e` now covers every `.ts` under `e2e/`.** Proved by mutation the same
day: flattening `AXE_OPTIONS` back to a bare `RunOptions` makes it exit 2 with 63 ×
`TS2559` in that file.

**Three traps when measuring `e2e/` type errors yourself.** All three were hit before this
was wired up, and the first two look like success:

- With `types: ["node"]` but `@types/node` unresolvable, `tsc` reports exactly **one**
  error — `TS2688` — and bails before checking any file. `@types/node` is now a ROOT
  devDependency for this reason; pnpm does not hoist, so a root-level program cannot see
  `apps/web`'s copy. Check with `ls node_modules/@types/node`.
- A probe tsconfig written to `/tmp` resolves `typeRoots` from `/tmp/node_modules/@types`,
  which gives the same `TS2688`. Put the config inside the repo.
- Leaving `DOM` out of `lib` inflates the count badly. Spec bodies run in Node, but their
  `page.evaluate` and `addInitScript` callbacks run in the browser. Measured 2026-10-11:
  `lib: ["ES2023"]` reports **210** errors, of which 147 are artefacts (121 × `TS2304`
  `Cannot find name 'indexedDB'`, 23 × `TS7031`, and more). With `DOM` and `DOM.Iterable`
  the count is **63**. The old figures of 74 and 78 came from probes with no node types.

**`e2e/` IS formatted, and its imports ARE sorted — since 2026-10-30 (issue #346).**
`formatter` and `assist` are both on in `biome.jsonc`, with the same settings as
`apps/web/biome.json` (`indentStyle: space`, `indentWidth: 2`, single quotes, semicolons
`asNeeded`, the default 80-column width). So one style now covers the whole repo, and
`pnpm format` and `pnpm check` cover `e2e/` as well as `apps/web/src`.

They were off for 19 days, from the day the root config was created (issue #322) to the day
`e2e/` was swept, because the sweep is large and would have buried that PR. Measured
2026-10-30 on the unmodified tree, immediately before the sweep:

| Quantity | Before the sweep |
|---|---|
| `biome check ./e2e` errors | **65** — 45 `format`, 20 `assist/source/organizeImports` |
| `biome check ./e2e --write` diff | **1699 insertions, 684 deletions, 46 of 54 files** |
| `pnpm lint:e2e` warnings | 13 — 6 `noExplicitAny`, 7 `noNonNullAssertion` |

**Re-measure; do not quote.** This paragraph said 64 errors (44 `format`, 20
`organizeImports`) and a 1632/646 diff across 44 files, measured on 2026-10-11. Both were
right then. One spec file was added in the 19 days between, which moved every number.

After the sweep `biome check ./e2e` reports **0 errors** and the same **13** warnings — 6
`noExplicitAny`, 7 `noNonNullAssertion`. Those do not fail the command, the same way
`apps/web`'s 4 warnings do not fail `pnpm check`. Fixing them is still open; see issue #346.

**The sweep changed no behaviour, and that was checked rather than assumed.** A reordered
import really can change behaviour, and no type check would see it. Three checks, all on the
46 changed files:

| Check | Result |
|---|---|
| AST compared before/after, ignoring positions, quote style and trailing commas | all 46 identical outside the import block |
| import **bindings** compared — module specifier plus every local and imported name | **0** changed anywhere |
| import **statement order** | changed in 11 files |

The reorder in those 11 is safe because no `e2e/` module runs code when it is imported. The
only top-level statements in `e2e/` that are not declarations are the `test(...)` and
`test.describe(...)` registrations inside spec files, and no spec file is imported by
anything — there is no bare `import 'x'` and no `require()` under `e2e/` at all. The 11
reordered lists hold only `@playwright/test`, `node:*` builtins, and `e2e/helpers`,
`e2e/pages`, `e2e/utils` and `e2e/constants` modules, which only declare.

`pnpm test:e2e --project=local` was run after the sweep to confirm it: **174 passed, 5
skipped** in 3.9m, exit 0, no flakes — unchanged from the baseline. Load average was 4.94
when it started and between 3.2 and 4.3 during the run, so the result is trustworthy.

**`lint-staged` still does not cover `e2e/`.** It is scoped to `apps/web/src/**`, so nothing
reformats an `e2e/` file at commit time and the drift can return. Whether to add an entry is
the open half of issue #346 — note the hazard recorded under *`lint-staged` Can Silently
Revert Your Fix Inside Its Own Commit* before doing it.

**The root config MUST stay `biome.jsonc`.** Biome reads comments in a `.jsonc` file and
**silently ignores** a `biome.json` that contains any — no error, no warning — falling back
to its own built-in defaults. Found 2026-10-11: as `biome.json` with comments,
`biome lint ./e2e` checked **59** files instead of 54 and `biome check ./e2e` reported 79
formatting errors in tabs and double quotes, which is Biome's default style and not this
repo's. The warning count was unchanged at 13, so the lint output alone does not reveal it.
**Check the file count.**

The repo now has **nine** tsconfigs: `apps/web/tsconfig.json`, `tsconfig.app.json`,
`tsconfig.node.json`, `tsconfig.test.json`, `apps/server/tsconfig.json`,
`tsconfig.scripts.json`, `apps/design/tsconfig.json`, `packages/types/tsconfig.json` and
`e2e/tsconfig.json`.

**Take your own baseline before quoting any count above.**

**`pnpm codegen` is all-or-nothing, and its success line can mislead.** `codegen.ts` has one
`generates` block with two outputs: `apps/server/src/generated/graphql.ts` (schema and
resolver types) and `apps/web/src/generated/graphql.ts` (the same schema plus the documents in
`apps/web/src/apollo/operations/*.graphql`). **If one web document fails to validate against
the schema, NEITHER file is written.**

Add a required argument to a server `.graphql` file while a web document still omits it, and
the run prints this (measured during cloud-parity PR A task 1, and reproduced in a sandbox on
2026-10-08):

```
✔ Generate to apps/server/src/generated/graphql.ts
✖ Generate [FAILED: GraphQL Document Validation failed with 1 errors;
  Error 0: Field "checkout" argument "items" of type "[CheckoutItemInput!]!" is required, but it was not provided.
    at .../apps/web/src/apollo/operations/shopping.graphql:60:3]
✔ Generate outputs
  ✖ One or more errors occurred, no files were generated. To allow output on errors, set config.allowPartialOutputs=true
```

The `✔ Generate to apps/server/…` line prints **before** the failure and means nothing. In the
sandbox run the output directory was empty afterwards. `graphql-codegen` exits **1**, so the
gate does catch the failure — what misleads is the log, not the exit code.

Check the output rather than the log:

```bash
grep -c CheckoutItemInput apps/server/src/generated/graphql.ts
```

**Planning consequence: a server schema change and the web documents that use it cannot be
split into separate tasks or commits.** At the commit in between, codegen writes nothing. On
your machine the previous generated files survive, so `tsc` silently compares your code
against stale types. On a fresh checkout both files are missing — they are gitignored — so
neither `apps/web` nor `apps/server` builds at all. Change the schema and its documents in one
commit.

**The gate regenerates the Prisma client** — since 2026-10-07. `apps/server`'s `build` and
`typecheck` both start with `prisma generate`, so the root `pnpm build` catches a dangling
Prisma field reference.

**Before that it did not, and the failure was silent.** Root `pnpm codegen` is
`graphql-codegen` alone; `prisma generate` was wired only to `postinstall` and `predev`. So
`tsc` compared your code against whatever client was generated last — possibly the pre-edit
one. Measured 2026-10-04: a throwaway file reading a dropped column failed `TS2551` with the
client regenerated and reported **zero errors** with a stale one.

Proved by mutation 2026-10-07: renaming `Item.targetUnit` in `schema.prisma` and running the
root `pnpm build` with **no** manual generate now exits 2 with
`src/resolvers/import.resolver.ts(439,13): error TS2353: … 'targetUnit' does not exist in type
'(Without<ItemCreateInput, …`.

It costs **94ms** of generation, about 0.7s wall including startup.

**`apps/server`'s build type-checks `scripts/`** — since 2026-10-07. Before that nothing ran
it, so a type error in `apps/server/scripts/verify-migration.ts` — the one script that proves a
migration against real SQL — passed the whole gate. Proved by mutation: a deliberate
`const x: number = "s"` gives `scripts/verify-migration.ts(698,7): error TS2322` and pnpm
exits 2.

```
build:     prisma generate && tsc --noEmit && tsc -p tsconfig.scripts.json && node scripts/build.mjs && node scripts/check-start.mjs
typecheck: prisma generate && tsc --noEmit && tsc -p tsconfig.scripts.json
```

**The two passes overlap by one file**, which is why this costs little: `tsc --noEmit` checks the
files under `src`, and the second pass checks the `.ts` files under `scripts` (**3** when this
was written, **7** on 2026-11-23) plus ONE `src` file, `src/lib/databaseUrl.ts` (since E2E
speed plan task S.6; see *The no-overlap trick* below). (Until S.6 nothing was checked twice. `src` was **53** files when this was written; on 2026-11-13
`tsc --noEmit --listFiles` listed **86**. The two `.mjs` build scripts in `scripts/` are not
type-checked, because `allowJs` is off.) The first version of this fix reused the whole-project `typecheck` and so
checked `src` twice — 105 files instead of 53, and 3.4s. **`apps/web`'s own second pass,
added 2026-10-30, does overlap** — see *Web test and story files ARE type-checked* above for
what that costs.

**The server build is about 3.5s, and the `scripts` pass is no longer free.** Measured
2026-10-08 on the same machine and commit, with and without the two files issue #333 added:

| `scripts/` holds | Own files in the pass | Files incl. `.d.ts` | Server build |
|---|---|---|---|
| `verify-migration.ts` only | 1 | 188 | 3.04s, 2.89s, 3.09s, 3.08s |
| plus `databaseIsolation.ts` and its `.test.ts` | 3 | 234 | 3.45s, 3.63s |

Re-measured 2026-11-13 on `chore/build-shared-types`, when the build gained the esbuild
bundle and the start check (see below): the old steps took **3.70–3.92s**, and the whole
server build **3.84–4.43s**. The start check alone costs about 0.2–0.5s.

The 46 extra declaration files are **vitest's types**, pulled in by the test file's
`import … from 'vitest'`. That is the whole cost: about **0.5s** on every server build, in
exchange for the destructive-database guard being type-checked and unit-tested. Stated as a
cost on purpose. (This paragraph used to end "a test file under `scripts/` is not free the
way a test file under `src/` is, because nothing type-checks `src` test files at all". That
was never true for `apps/server`. Its `tsconfig.json` includes all of `src` and excludes no
test file, so `tsc` checks every `apps/server/src/**/*.test.ts`: measured 2026-10-31,
`tsc --noEmit --listFiles` lists **32** of them. Proved by mutation the same day: a
`const __probe: number = 'x'` in `src/test/userFake.test.ts` made
`pnpm --filter server exec tsc --noEmit` exit 2 with `TS2322`. `apps/web`'s test files have
been checked since 2026-10-30.)

Why two tsconfigs rather than one: until 2026-11-13 `tsconfig.json` **emitted** `dist/`,
with `rootDir: "src"`, and adding `scripts` to it would have moved the output to `dist/src/…`.
That reason is gone. `tsconfig.json` now sets `noEmit: true` and has no `outDir` or
`rootDir`; esbuild writes `dist/` (see below). The configs stay separate for the no-overlap
reason only: `tsconfig.scripts.json` extends `tsconfig.json` with `include: ["scripts"]`, so
each file is checked once.

**`apps/server`'s build bundles the server with esbuild, then starts it once** — since
2026-11-13 (`chore/build-shared-types`). Design:
`docs/global/backend/2026-11-13-build-shared-types-design.md`.

- **Why:** `@p1i/types` exports raw TypeScript. A plain `tsc` emit kept the bare import, and
  `node dist/index.js` failed with `ERR_UNKNOWN_FILE_EXTENSION`. `tsc`, `tsx` and Vitest all
  read the source, so none of them saw it. Now the server imports `cartIdFor`, `parseCartId`
  and `isBeingBought` from `@p1i/types`, and its own copies are deleted.
- **`scripts/build.mjs`** bundles `src/index.ts` into `dist/index.js` (about 129 KiB when this was written, 236.0 KiB on
  2026-11-20 after households H6a, 254.0 KiB the same day after households H6b, 260.2 KiB after households H7a, 266.6 KiB on 2026-11-22 after households H7b, plus a source map). It bundles `workspace:` packages and keeps every other dependency external.
  It copies the `.graphql` files (15 since H6b, 14 since H6a; 12 when this was written) **flat** into `dist/`, not `dist/schema/`, because
  `src/schema/index.ts` reads them from the folder of the running file. `dist/` no longer
  holds the 46 `*.test.js` files the old `tsc` emit shipped.
- **`scripts/check-start.mjs`** runs `node --enable-source-maps dist/index.js` with
  `PORT=0`, a database URL that points at a closed local port, `E2E_TEST_MODE=false`, in an
  empty temp folder. It waits for `Server ready at` within 20s, reads the real port from
  that line, then opens a WebSocket to `/graphql` with no `clientId` and passes only when the
  server closes it with **4401** (since households H3c-1 task C.3, `lib/wsServer.ts`). It
  always stops the server. It needs no secrets and makes no Clerk call.
- **Proved by mutation:** leaving `@p1i/types` external fails it with
  `ERR_UNKNOWN_FILE_EXTENSION`, exit 1; copying the `.graphql` files into `dist/schema/`
  fails it with `ENOENT … dist/schema.graphql`; removing the `attachWsServer(…)` call from
  `index.ts` fails it with `WebSocket error at /graphql: Unexpected server response: 400`.
- **It runs inside `pnpm --filter server build`**, so the root `pnpm build`, the gate and
  Railway's build all run it. The `cloud` E2E project starts the server from source with
  `tsx`, so E2E does not prove the bundle; this check does.
- **Not yet proved on Railway.** Nobody has run the start check there. If it fails there,
  the deploy build fails and the old server keeps running. Read the build log.

**The no-overlap trick depends on a fact that could change, and it changed once.** Until
2026-11-23 `scripts/` imported nothing from `src`. Since E2E speed plan task S.6,
`scripts/databaseIsolation.ts` and `scripts/e2eLocalDb.ts` import `src/lib/databaseUrl.ts`
(the shared database URL checks; `databaseIsolation.ts` re-exports `databaseIdentity` and
`assertNotAnotherDatabase` from it). That file imports nothing, so the scripts pass checks
**1** `src` file twice: `--listFiles` went from 236 to 237 files, and no build time change
could be seen under load. If a script imports a `src` file that imports more, TypeScript
pulls those in too, and the saving shrinks. Correct either way, but measure before adding
such an import.

**When to run the whole E2E suite: only for a PR into `main`** (owner rule, 2026-12-05).
That is a release PR (`develop` → `main`), or a hotfix that goes straight to `main`. Run it
on the release branch before the merge, with one command:

```bash
pnpm test:e2e:all
```

`e2e/run-all.sh` runs **four rows** — `local`, `cloud`, `cloud-neon`, `pwa` — as four
separate Playwright invocations, one after another (since E2E speed plan task S.8,
2026-11-23; three rows before). It does **not** stop at the first failing row: all of them
run, and a summary table at the end gives each row's result, elapsed time and test counts,
and a line under it says which database each cloud row used. It exits non-zero if any row
failed. Each row writes its own HTML report (`playwright-report/local`, `/cloud`,
`/cloud-neon`, `/pwa`), and the reporter never opens a browser, so the command is safe to
run non-interactively.

**A feature or fix PR into `develop` does NOT run the whole suite.** Its final phase runs
the spec files of the areas it touched, by path (see *If you must narrow the run* below),
plus `a11y.spec.ts` when it changed UI: `local`, and `cloud` for files in the cloud list.
The full run moved to the release PR because each PR's full run took about 25 minutes on a
shared, loaded machine, and the release PR runs everything that went into `develop`
together anyway. The cost: a break in an area the PR did not touch is found at release
time, not at PR time. (Until 2026-12-05 every PR ran `pnpm test:e2e:all`.)

**Two gates, two commands** (owner answers P6-A and P10-A of the E2E speed plan,
`docs/global/testing/2026-11-22-e2e-speed-plan.md`):

| Gate | Command | Rows | When |
|---|---|---|---|
| release | `pnpm test:e2e:all` | `local`; `cloud`, the whole cloud list on the **local** E2E database; `cloud-neon`, the 9 files of `e2e/neonSpecs.ts` on the **Neon test branch**; `pwa` | every PR into `main`, before the merge |
| checkpoint | `pnpm test:e2e:all:neon` (`run-all.sh --full-neon`) | `local`; `cloud-neon` with the WHOLE cloud list on Neon; `pwa`. No `cloud` row | before each checkpoint release, as a named step of the deploy runbook (section 15 of `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`) |

**`cloud` green on the local database is not Neon green.** A local query takes well under
1 ms, a Neon query about 52 ms. A fast database closes latency races and makes a short wait
pass. The `cloud-neon` row covers the pooler, the live socket and the lock races on every
release; the checkpoint gate covers the rest. See `e2e/CLAUDE.md`, *Which database each cloud
project uses*.

Measured 2026-11-23 (E2E speed plan task S.9), all green: the full gate (`pnpm test:e2e:all`) **21m44s** and
**21m24s** (two runs; `cloud` 4m16s and 4m04s, `cloud-neon` 12m01s and 11m51s), the
checkpoint gate **44m33s** (`cloud-neon` with all 40 files, 39m10s). Before the plan: 69m26s.
The numbers per row are in `e2e/CLAUDE.md`, *Cloud E2E is not database-isolated*.

**The full gate needs the local E2E database on this machine**, migrated to the newest
migration. One-time setup and the rule "run `pnpm --filter server e2e:db:migrate` after
every new migration" are in `e2e/CLAUDE.md`, *The local E2E database*. A database that is
behind stops the run at the start (`globalSetup`), with a message that names the command.

**Each gate also records the time of every test** (since E2E speed plan task S.1,
2026-11-22). Per project, `run-all.sh` writes and keeps:

| File | What it holds |
|---|---|
| `e2e-results/<project>.json` | Playwright's JSON report. The config adds the `json` reporter only when `PLAYWRIGHT_JSON_OUTPUT_FILE` is set, and `run-all.sh` sets it |
| `e2e-results/test-results-<project>/` | a copy of `test-results/` (error text, trace, screenshot), made right after the project ends. The next Playwright run deletes `test-results/`, so without the copy a failure in `local` loses its files when `cloud` starts (since task S.5) |

At the end it runs `node scripts/spec/e2e-times.mjs` on the JSON files of the rows it ran. That prints,
per project, the total, the 15 slowest tests and the time per spec file. `e2e-results/` is
gitignored. **A `--reporter=…` argument turns the JSON report off**: it replaces the
config's reporters. So do not pass one when you want the times.

**Do not run the bare `pnpm test:e2e` as your gate on this machine.** One invocation runs
all three projects together and keeps every server alive for the whole run — three web
servers plus the API server. The machine starves, and the run reports failures nobody
caused.

Measured 2026-09-23 at `main` `b22b53ec`, same commit, same machine:

| How it was run | Failed | Real bugs among them |
|---|---|---|
| `pnpm test:e2e` (all three projects at once) | **36** | 8 |
| `--project=local` alone | 4 | 4 |
| `--project=cloud` alone | 4 | 4 |
| `--project=pwa` alone | 0 | 0 |

**28 of the 36 were phantom.** Three things prove it rather than suggest it: the failing
set **moved between runs on the same commit**; `item-management.spec.ts` failed 8 tests in
the full run and passed **21 of 21** when run alone; and the errors were starvation
symptoms — `Test timeout of 30000ms exceeded`, `element is not stable`, `element was
detached from the DOM, retrying` — not assertion failures. The 8 real ones were all issue
#280, fixed on 2026-09-23. Separate runs are now fully green: **172 + 76 + 69 = 317**.

Separate invocations used to cost about **14 minutes** against roughly 11 for the combined
run, and they tell the truth. A gate that reports failures nobody caused gets ignored, which
is worse than having no gate.

**Copy `test-results/` aside BEFORE you re-run anything.** The third of those three proofs
— what the error actually said — is the one you lose first, and losing it costs you the
ability to tell a real failure from a phantom at all.

The error text does **not** live in `playwright-report/`. That directory's `index.html`
carries no readable error (no embedded base64 zip in this setup), so copying it is not
enough. The failure artefacts — `error-context.md`, the trace, the screenshot — live in
`test-results/`, and **the next Playwright run deletes that directory.**

So the order is: see a failure, copy `test-results/` somewhere outside the repo, and only
then re-run.

This was got wrong twice, two branches apart, by the same session. On PR #351 a
`settings/vendors.spec.ts` failure was re-run before being captured. On
`chore/pre-households` a `cart-id-cross-user-leak.spec.ts` failure was captured — but only
`playwright-report/` was copied, not `test-results/`, which is the one that mattered. Both
times the conclusion rested on two proofs instead of three:

| Proof | Survives a re-run? |
|---|---|
| the spec passes when run alone | yes — re-runnable any time |
| the failing set moves between runs on the same commit | yes — that IS a re-run |
| the error was a connection error or a timeout, not an assertion | **no — gone the moment you re-run** |

Two of three is usually enough to merge, and both times it was. Say which one is missing
and why, rather than implying all three were checked.

**A filtered run used to start all four servers. Since 2026-09-24 it does not.** Playwright
starts every `webServer` entry whatever `--project` says — there is no per-project
`webServer` — so `--project=local` also started the cloud web app, the API server, and a
full `pnpm --filter web build` for a PWA preview it never opened.
`e2e/playwright.config.ts` now builds `webServer` from the projects named on the command
line:

| Command | Servers started |
|---|---|
| `--project=local` | `5175` |
| `--project=cloud` | `5174` + `4001` |
| `--project=pwa` | `5176`, after the production build |
| no `--project`, or `--ui` / `--debug`, or an unrecognised value such as a glob | all four |

The fallback is to start everything, so a parsing mistake costs a slow run and never a
missing server.

Startup cost removed, measured 2026-09-24 on this machine. Same commit, same three tests
per row, four servers forced by passing a glob instead of an exact project name:

| Command | Before (4 servers) | After |
|---|---|---|
| `--project=local e2e/tests/onboarding.spec.ts` | 19s, 20s, 19s | **6s, 7s, 7s** |
| `--project=cloud e2e/tests/item-logs.spec.ts` | 41s | **32s** |
| `--project=pwa e2e/tests/pwa-offline.spec.ts` | 16s | **11s** |

The whole gate, `pnpm test:e2e:all`, measured 2026-09-24 after five specs joined the
`cloud` project (issue #284): **13m49s**, all three green — local 170 passed / 5 skipped in
3m16s, cloud **90 passed / 7 skipped** in 9m08s, pwa 69 passed in 1m25s. Cloud gained 13
passing tests and one skip that run only there. Earlier the same day, before those five
specs, it was 12m39s with cloud at 76 passed / 6 skipped.

The two `offline banner a11y` tests moved from "runs in both `local` and `pwa`" to "runs in
`pwa` only", which is why local now passes 170 where it passed 172 before — see
**A11y Testing** below. This is issue #302.

Measured again on 2026-10-04, on `feature/cloud-locations-pr4b` (cloud locations PR 4b),
**all three green**: **15m33s** of Playwright time — local **171 passed / 5 skipped** in
3m18s, cloud **96 passed / 7 skipped** in 10m51s, pwa **69 passed** in 1m24s. Load average
stayed between 1.6 and 2.5. Cloud is the project that grows: 90 → 96 passing, and
`settings/import-export-cloud.spec.ts` alone now takes about **2.0 minutes** where it took
about 40 seconds, because PR 4b's round-trip tests read every location's quantities back.

The first run of that gate was **red on one test**, and fixing it is where the 15m33s figure
comes from. `cloud → cloud` needs **36.5s** against Playwright's default **30s** budget, so
it now carries `test.setTimeout(60000)` — on that one test, not on the `cloud` project, so
the other five tests in the file keep the 30s signal.

**That run is also a worked example of telling a real failure from a phantom.** The one
failing test repeated when its spec file ran **alone** at load 1.65, so it was not
starvation; the page snapshot captured at the failure showed the element it was waiting for
already present, so it was not a data bug; and re-run with `--timeout=90000` it passed in
**36.5s**. The test needed more than the default 30s `timeout`. A test over its time budget
fails with the same `Test timeout of 30000ms exceeded` text as a starved machine, so the
text alone settles nothing — the repeat at low load and the timing measurement do.

`workers: 1` and `fullyParallel: false` are already set in `e2e/playwright.config.ts`, so
the contention is between the concurrent **servers**, not concurrent tests. Passing
`--workers=N` on the command line does nothing.

No `--grep`. Playwright's `webServer` config starts the servers for you. On 2026-10-04 this ran **three** projects (four rows since 2026-11-23, see above) — **348 tests in 27 spec files** (measured 2026-10-04): **176 in `local`** across 22 spec files, **103 in `cloud`** across 20, and **69 in `pwa`** across 2. It said 341 in 26 files on 2026-09-29. The `pwa` project arrived with the PWA work and uses a fourth port, `PWA_WEB_PORT 5176`, so four ports must be free before a run, not three.

**Do not narrow the final run with `--grep`.** `--grep` matches a single joined string made of the project name, the spec file's path **relative to `e2e/tests/`**, every `describe` title, and the test title. An area word selects a test only if that exact word appears somewhere in that string. So a list of feature areas silently drops whole spec files whose names happen to use a different word form.

Measured on 2026-09-16 with the example grep this section used to recommend — `items|shopping|cooking|settings|shelves|vendors-group|recipes-group|a11y`:

| Project | Spec files selected | Tests selected |
|---|---|---|
| `local` | 19 of 22 | 136 of 173 |
| `cloud` | 10 of 12 | 53 of 78 |

| Spec file it skips entirely | Why | In the `cloud` `testMatch`? |
|---|---|---|
| `item-management.spec.ts` | name says `item`, the area word says `items` | yes |
| `item-list-state-restore.spec.ts` | same singular/plural mismatch | yes |
| `unified-item-search.spec.ts` | same singular/plural mismatch | no (local only) |

It also keeps only **part** of three more files, because a stray word in one test title matched while the file name did not: `item-logs.spec.ts` (1 of 3 — one title contains "cooking"), `location-switcher.spec.ts` (6 of 14), `onboarding.spec.ts` (1 of 3 — one title contains "items").

Two of the three skipped files run in cloud, so the old gate never ran them in **either** project. That is how `item-list-state-restore.spec.ts` sat with **8 failing tests on `main`** — 4 local and 4 cloud — for weeks (issue #280). **Fixed 2026-09-23**: its `seedItems` wrote a catalog item and no stock row, so the pantry, which lists stocked items, showed nothing. See `docs/global/bugs/2026-09-23-bug-state-restore-seed-no-itemstock.md`. The lesson about `--grep` stands. The spec was last edited on 2026-06-12 (`5d3ad0a6`); the pantry moved onto `getStockedItems` two days later, on 2026-06-14 (`7ae21ebb`). So these four tests were broken from that commit onward and no gate run reported it.

**If you must narrow the run, pass spec paths as positional arguments — never `--grep`.** Playwright matches positional arguments against the file path, so you select whole files and cannot lose one to a word-form mismatch:

```bash
pnpm test:e2e e2e/tests/shopping.spec.ts e2e/tests/a11y.spec.ts   # full paths
pnpm test:e2e shopping a11y                                       # path substrings
```

Always include `a11y.spec.ts` — it is the axe-playwright accessibility scan, and it should run on every branch finish. Confirm the selection with `--list` before you trust it:

```bash
pnpm test:e2e <your filters> --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

A narrowed run is the final phase of a PR into `develop` (since 2026-12-05). Only a PR into `main` runs everything.

**Pick the spec FILES from what you touched, not from route names** — `ls e2e/tests/ e2e/tests/settings/` and choose. Route names alone miss specs whose filename does not contain them: `shelves.spec.ts`, `vendors-group.spec.ts` and `recipes-group.spec.ts` all cover the pantry page (`/`) yet none of them is named after a route, which is how two broken tests in `shelves.spec.ts` sat undetected across several branches. **When pantry group views are touched, the list must include `shelves`, `vendors-group` and `recipes-group`.**

**Rules:**
- If any command fails → stop and fix all errors before proceeding to the next step
- The root `pnpm build` must pass its `tsc` type-check for **both** `apps/web` and `apps/server` — a clean `pnpm test` / `pnpm check` / `pnpm build-storybook` is **not** a substitute and does not catch type errors
- After `pnpm build`, run `grep 'TS6385' /tmp/p1i-build.log` to check for `@deprecated` warnings — any match is a failure even if the build exit code is 0
- Every command above must pass and `grep` must return no matches before moving on
- **A very slow `vitest` run is an environment failure, not a code failure.** The web suite
  normally finishes in well under a minute. If it takes many minutes, reports "Unhandled
  Errors", or collects fewer test files than usual (e.g. 200 of 206 — files that failed to
  *load*, not to assert), the machine is starved: check `uptime` for load average before
  investigating a single failure. The tell is that consecutive runs produce **disjoint**
  failure sets and each named test passes when run on its own. Do not run the suite
  concurrently with `pnpm build` or E2E; re-run it alone, and only then believe it.
- **`localStorage.setItem is not a function` in every test file means the wrong Node.**
  The symptom is `TypeError: localStorage.setItem is not a function` at
  `apps/web/src/test/setup.ts`, repeated across all 251 web test files, so the whole
  suite fails at once. The cause is the Node version, not the code: Node 25 enables the
  Web Storage API by default and defines a method-less `localStorage` global, and
  vitest's jsdom environment does not overwrite a global that already exists, so Node's
  placeholder shadows jsdom's working `Storage`. Node 22 defines no such global.
  Check it:

  ```bash
  node -v                                        # which Node is really on PATH
  node -e "console.log(typeof localStorage)"     # "object" = Node 25, "undefined" = Node 22
  ```

  `object` outside a browser means the wrong Node. Use the version in `.node-version`
  at the repo root. A non-interactive shell often puts Homebrew's Node first even when
  `mise current` reports the pinned one, so check `node -v` inside the same shell that
  runs the tests.

  `apps/web/src/test/nodeWebStorage.ts` repoints both storage globals at jsdom's own
  objects, so the suite passes on **both** Node 22.17.1 and Node 25.8.0 (measured
  2026-10-27: 2313 tests / 251 files green on each). If that fix ever breaks, the suite
  throws one named error from that file instead of the cryptic `setItem` failure. It is
  the first entry in `setupFiles` and must stay first, because `setup.ts` imports
  `../i18n`, whose language detector reads `localStorage` at import time.
- E2E failures on the final phase are a hard stop — fix before finishing the branch; the branch must not be pushed until all E2E tests pass
- **Measure your own baseline. Never subtract a count written in a doc or a brief.**
  Counts in this file, in `e2e/CLAUDE.md` and in task briefs were all true when
  written and go stale on their own. Two examples from one week: `e2e/CLAUDE.md`
  said `a11y.spec.ts` carries **39** pre-existing `TS2559` errors — it carries
  **63**, so a before/after subtraction would have reported 24 new type errors
  that did not exist. A task brief gave a web-suite baseline of **2219**; the real
  number was **2259**, because another PR had merged in between. Both mistakes
  produce the same thing: invented failures that send the next person hunting a
  bug nobody wrote. Run the check on the unmodified tree first — `git stash push
  -u -m "<tag>"`, or a second worktree — and diff the two outputs rather than the
  two numbers.

**Applies to:** all implementation workflows and any session where code changes are made, regardless of whether a formal plan exists.


### Heavy-run lock (2026-12-07)

Owner request, 2026-12-07. Often 3 or 4 agents ran the full gate at once, each in its own
worktree, plus the pre-push hook. The load average reached 60 to 200, and tests in
untouched files failed at random. Since then every heavy run goes through
`scripts/heavy.sh` (or `pnpm gate:*`), which takes one lock for the whole machine.
Tests: `scripts/heavy.test.mjs` and `scripts/pre-push.test.mjs` (run by `pnpm test:spec`).

**Where the lock lives: `~/.cache/p1i/heavy.lock`.** `$TMPDIR` was the other choice. On
macOS it is per user (`getconf DARWIN_USER_TEMP_DIR` and `$TMPDIR` were the same
`/var/folders/…/T/` on 2026-12-07). But a tool can set `TMPDIR` for its own children (a
sandbox, a test runner). Two processes would then use two locks without knowing it.
`$HOME` does not change.

**How it works.** `mkdir` of the lock directory is atomic (macOS has no `flock`). The
`owner` file holds `pid`, `cmd`, `dir` and `start`. A lock is stale when its pid is not
alive, or is alive but is not a `heavy.sh` process (a reused pid). A second, short
directory (`heavy.lock.takeover`) makes sure only one waiter removes a stale lock. The
command runs in the foreground, so Ctrl-C reaches it. A `kill` of `heavy.sh` alone takes
effect when the command ends: the lock is held while the work really runs.

**Vitest worker cap: measured, not set by default.** Both Vitest configs read
`P1I_VITEST_MAX_WORKERS`. Full web suite (`pnpm --filter web exec vitest run`, 543 files,
6,246 tests), 10 cores, other agents running:

| Workers | Load average at start → end | Duration | Result |
|---|---|---|---|
| Vitest default (all cores but one = 9) | 37 → 35 | 453.5 s | 543 files passed |
| `50%` (5) | 34 → 54 (63 at one point) | 810.3 s | 6 files failed, all `Test timed out in 5000ms` |
| Vitest default, second pair (quieter machine) | 12 → 16 | 187.6 s | 543 files passed |
| `50%`, second pair | 16 → 31 | 509.3 s | 543 files passed |

In both pairs the load rose during the 50% run (other agents), so neither is a clean
comparison. But the default was faster both times, nothing showed that 50% helps, and
with the lock only one suite runs at a time. So `heavy.sh` does not set the cap. A person
can still set it by hand. Proof that the configs read the variable: the server suite took
20.9 s with `P1I_VITEST_MAX_WORKERS=1` and 5.6 s without it.

### Gate by changed files: `pnpm gate` (2026-12-07)

Owner rule, 2026-12-07: pick the checks by WHICH files changed, never by the size of the
PR. The full gate (about 6,250 web tests, `pnpm build`, `build-storybook`) took many
minutes and loaded the machine, even for a docs-only PR. Now `pnpm gate`
(`scripts/gate.mjs`) reads the changed files, picks a tier, prints the plan and runs it.
Tests: `scripts/gate.test.mjs` and `scripts/pre-push.test.mjs` (`pnpm test:spec`).

**The rules live in one table**, `RULES` at the top of `scripts/gate.mjs`. The first rule
that matches a path wins. A path no rule knows runs the full gate.

**Which files.** `git diff --name-only --no-renames <base>...HEAD` (the branch commits,
from the merge base), plus `git diff --name-only --no-renames HEAD` (staged and unstaged),
plus untracked files. The checks run on the working tree, so uncommitted edits must count.
`--no-renames` matters: with rename detection, moving `packages/types/a.ts` to `docs/a.ts`
lists only `docs/a.ts`, a docs tier. Without it both paths are listed, and the old one runs
the full gate. A test in `gate.test.mjs` builds that rename in a throwaway repo.

**Does `vitest related` work here? Yes**, through `pnpm --filter web exec vitest related
--run <files>` (cwd `apps/web`, so paths start with `src/`). The aliases and both
`setupFiles` apply as in a normal run. Measured 2026-12-07, Vitest 4.0.18, 10 cores, other
agents running (load average 16 to 21), each run under the lock:

| Commit | Changed web files | Test files | Tests | Time |
|---|---|---|---|---|
| `1247e245` cooking top bar link | 2 | 148 | 1,585 | 113 s |
| `e4671d78` Stock tab heading | 8 | 152 | 1,702 | 124 s |
| `14044396` section heading text | 8 | 177 | 2,137 | 144 s |
| `53a076d1` one section heading look | 17 | 177 | 2,137 | 141 s |
| the full web suite | all | 543 | 6,246 | 252 s |

- `related` ran 25 to 34 % of the tests in 45 to 57 % of the time. The time saved is less
  than the test count suggests: collecting the import graph has a fixed cost.
- **A route file pulls in about 120 route tests.** `cooking.tsx` is imported by
  `routeTree.gen.ts`, and every test that renders the app router imports that. So 122 of the
  148 files for `1247e245` were route tests. A change to a leaf component or a `lib` file
  that no route imports would be much smaller; none of the four commits was like that.
- **`related` misses tests that read source files as text.** `vitest related --run
  src/components/item/ItemForm/ItemForm.tsx` ran 151 files and 1,696 tests, but NOT
  `lib/catalogNameReads.guard.test.ts`, which reads every source file with `readFileSync`
  and fails on a new raw `row.name`. It imports nothing from `src`. The same is true for
  `i18n/hardcodedText.guard.test.ts` and `lib/pageHeightRule.test.ts`. So `gate.mjs` finds
  every web test that uses `readFileSync`, `readdirSync`, `import.meta.glob` or `?raw` and
  always adds it (3 files today, about 1 s). A test that ran on a changed file passed by
  path did run: the guard ran for `e4671d78`, which changed it.
- **Decision:** the web tier runs `related` plus those 3 files, not the whole suite. It
  halves the time. Type-only links (an `import type`, erased before Vitest sees it) are
  covered by the web type-check, which the web tier always runs.

**The pre-push hook** runs `scripts/gate.mjs --pre-push`. It knows the files only when the
pushed commit is the checked-out `HEAD`; then it uses the merge base with `origin/develop`.
Otherwise (another commit, empty stdin) and for a push to `main` it runs the full checks.
In the hook the full tier is `lint`, `check`, `typecheck`, `test`, as before (plus
`check`, which is light). Storybook, the design guide build and `test:e2e:all` are never
run by the hook; it prints a note instead. A stale local `origin/develop` makes the merge
base older, so the tier can only get heavier, never lighter.

**Trap: `pnpm -s gate` hid every Vitest line.** `pnpm -s` exports
`npm_config_reporter=silent` to its children. The nested `pnpm -r test` inside `pnpm test`
then printed nothing from Vitest: the first real run on 2026-12-07 showed only the
`scripts/` TAP output for step 5, though the exit code was still right. `gate.mjs` now
drops that variable for its steps (test: "drops the silent pnpm reporter").

## Verification gate: root `CLAUDE.md` text of 2026-12-14

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. A newer full text (2026-12-15) is at the end of this file.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

> **Full text:** `docs/global/ai-sop/2026-12-06-verification-gate-history.md` — why each
> command is in the gate, the type-check measurements (`tsconfig.test.json`, `e2e/`, the
> server `scripts/` pass, the esbuild bundle), Biome history, test counts over time, E2E
> timings and the phantom-failure incidents.

After each implementation phase (each numbered step in an implementation plan), run
**`pnpm gate`** from the repo root (owner rule, 2026-12-07). It picks the checks by WHICH
files changed, never by the size of the PR, prints the plan, then runs it. It stops at
the first failed step and names it. Every heavy step goes through the lock (below).

```bash
pnpm gate                     # files changed against origin/develop: decide, print the plan, run it
pnpm gate --plan              # print the plan only
pnpm gate --full              # the full gate, whatever changed
pnpm gate --base origin/main  # a release PR: ALWAYS the full gate + pnpm test:e2e:all
```

| What changed | Checks (`pnpm lint` and `pnpm check` always run) |
|---|---|
| Only docs (`*.md`, `docs/**`) | nothing more. `apps/design/**`: `pnpm design:build` |
| Web files only | web type-check (incl. `tsconfig.test.json`), `vitest related --run <changed files>` plus the 3 tests that read source files as text, `build-storybook` when a `.tsx`/`.css` changed, the design guide build when a file it imports changed |
| Server files only | server tests, server build (type-check, esbuild bundle, start check) |
| `e2e/**` only | `pnpm typecheck:e2e` |
| `scripts/**` only | `pnpm test:spec` |
| Anything shared, or a path no rule knows | the FULL gate (the block below) |

- **Shared means:** `packages/**`, the GraphQL schema and documents, `apps/server/prisma/**`,
  any `package.json`, `pnpm-lock.yaml`, `apps/web/src/test/**`, `apps/web/src/i18n/**`,
  generated files, and every config (`tsconfig*.json`, `vite`/`vitest` configs, Biome,
  `codegen.ts`, `.husky/**`, `.storybook/**`). The list is the `RULES` table at the top of
  `scripts/gate.mjs`. Edit it there. Mixed changes run the union of their tiers.
- Changed files = the branch commits (`<base>...HEAD`) + uncommitted edits + untracked
  files. A rename counts both paths.
- **E2E is still yours to run.** The script prints a list of spec files (the changed ones,
  those whose name shares a word with a changed file, and `a11y.spec.ts` when UI changed).
  It is a hint. Run the spec files you touched with `pnpm gate:e2e <files> --project=local`
  (and `cloud`), as described under *E2E in the gate*.
- **A PR into `main` always runs the full gate and `pnpm gate:e2e:all`.**
- The pre-push hook runs the same script with `--pre-push` (see below).

The full gate, what `pnpm gate` runs for the full tier. **Each command must be run with an explicit path** — do not rely on `cd` persisting between Bash tool calls:

```bash
pnpm lint                                       # ROOT, not apps/web: web src + e2e/ (see below)
pnpm gate:build 2>&1 | tee /tmp/p1i-build.log   # FULL build from repo root, under the lock: codegen + web (tsc -b && vite) + server (tsc + esbuild bundle + start check) + e2e/ type-check
pnpm gate:storybook                             # pnpm --filter web build-storybook, under the lock
pnpm check                                      # ROOT, not apps/web: web src + e2e/ (see below)
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm gate:test                                  # BOTH suites — web + server, from the repo root, under the lock
```

**Heavy runs take one lock for the whole machine** (owner rule, 2026-12-07). Often 3 or 4
agents run in their own worktrees at once. When they all ran the gate together, the load
average reached 60 to 200 and tests in untouched files failed at random.

| Kind | Commands | Lock |
|---|---|---|
| Light | one test file (`pnpm --filter web exec vitest run <file>`), a mutation check, lint or check of a few files, `pnpm lint`, `pnpm check` | none: run it freely |
| Heavy | the full `pnpm test` / `test:web` / `test:server`, `pnpm build`, `build-storybook`, `pnpm typecheck`, every `pnpm test:e2e*` | `scripts/heavy.sh <command>` or `pnpm gate:*` |

- **Never run a heavy command outside the lock.** Use `pnpm gate:test`, `gate:build`,
  `gate:storybook`, `gate:typecheck`, `gate:e2e <args>`, `gate:e2e:all`,
  `gate:e2e:all:neon`, or `scripts/heavy.sh <any command>`.
- The script waits until no other heavy run holds the lock, runs the command and passes
  its exit code through. It frees the lock when the command ends, fails, or is stopped
  with Ctrl-C or `kill`.
- While it waits, it prints one line every 30 s: who holds the lock (pid, command,
  worktree, minutes). It gives up after 90 min with exit code `75`
  (`P1I_HEAVY_TIMEOUT_MIN` changes it). A Bash tool call may time out first: run a long
  gate in the background.
- **Wait for a background run with the tool's own notification, not a polling loop.**
  Run it with `run_in_background` and wait for the "completed" notice. If you must poll,
  wait on YOUR run only: its own output file and its own PID (`kill -0 <pid>`). Never
  wait on a machine-wide name (`pgrep -f playwright`, `pgrep -f scripts/gate.mjs`):
  other worktrees run those all day, so the loop never ends. On 2026-12-09, 11 such
  loops were still waiting hours (one 3 days) after their work had finished, and they
  kept their agents stuck.
- `pnpm gate:status` (`scripts/heavy.sh --status`) prints who holds the lock, or `free`.
- The lock is the directory `~/.cache/p1i/heavy.lock`, shared by every worktree and
  session of this user. A lock whose process is gone is taken over, with a message.
  **Never delete the lock of a live run by hand.**
- **The pre-push hook runs `scripts/gate.mjs --pre-push`** and so takes the same lock: a
  `git push` may wait for another worktree's run. When the pushed commit is the checked-out
  `HEAD`, it uses the tier of the files changed against `origin/develop`. A push to `main`,
  a push of another commit, or an empty stdin runs the full checks. In the hook the full
  tier is `lint`, `check`, `typecheck`, `test` (not the builds), and Storybook, the design
  guide build and `test:e2e:all` are left out with a note: run `pnpm gate` before you push.
- Inside a heavy run, a nested `scripts/heavy.sh` runs at once (`P1I_HEAVY_LOCK_HELD=1`),
  so `pnpm gate:e2e:all` cannot wait for itself.
- Both Vitest configs read an optional worker cap, `P1I_VITEST_MAX_WORKERS` (`4` or
  `50%`). `scripts/heavy.sh` does not set it: on 2026-12-07 a 50% cap was slower in two
  pairs of runs (810 s against 453 s, 509 s against 188 s). Without it Vitest uses all cores but one.

| Command | What it covers | The wrong form |
|---|---|---|
| root `pnpm lint` | `apps/web/src` and `e2e/` | `(cd apps/web && pnpm lint)` skips `e2e/` |
| root `pnpm check` | lint, format and import order in `apps/web/src` and `e2e/` | the web-only form skips `e2e/`; `pnpm lint` does not check format |
| root `pnpm build` | `pnpm codegen`; web `tsc -b` plus `tsc -p tsconfig.test.json` (every test and story file); server `prisma generate`, `tsc` for `src` and `scripts/`, the esbuild bundle and the start check (`scripts/check-start.mjs`); `pnpm typecheck:e2e`. It mirrors the Cloudflare production build | `(cd apps/web && pnpm build)` skips codegen, the server and `e2e/` |
| root `pnpm test` | `apps/web`, `apps/server`, then `pnpm test:spec` (`scripts/spec` and `scripts/*.test.mjs`, which include `scripts/heavy.sh` and the hook; about 40 s, mostly waiting). `.husky/pre-push` runs it too for the full tier, under the lock | `pnpm test:web` (~50s) and `pnpm test:server` (~2s) are fast paths only |

**Rules:**
- If any command fails → stop and fix all errors before proceeding to the next step
- A clean `pnpm test` / `pnpm check` / `pnpm build-storybook` is **not** a substitute for the root `pnpm build`: only it type-checks both apps
- After `pnpm build`, a `TS6385` match in `/tmp/p1i-build.log` is a failure even if the exit code is 0
- **`pnpm codegen` is all-or-nothing.** If one web document fails validation against the
  schema, NEITHER generated file is written, and the `✔ Generate to apps/server/…` line
  printed before the failure means nothing. Check the output file, for example
  `grep -c CheckoutItemInput apps/server/src/generated/graphql.ts`. **So a server schema
  change and the web documents that use it go in ONE commit.**
- **The test-file type-check does not catch an extra key in an untyped mock** (a bare
  `vi.fn()` return, or a plain object passed to `MockedProvider`). When a selection set or
  a required field changes, grep the test files yourself.
- `apps/web/tsconfig.test.json` must keep `"exclude": []` (the key, not deleted: `exclude`
  is inherited) and its `files` entry for `src/hooks/useItems.test.tsx`. When you measure,
  count FILES with `--listFiles`, not errors. Put a probe tsconfig inside the repo, never in
  `/tmp`, and do not strip its comments with a regex on `//`.
- `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn`. Use `elementAt` and
  `Object.keys(obj)` with `not.toContain`. Not `Object.prototype.hasOwnProperty.call`:
  Biome's safe fix turns it into `Object.hasOwn`.
- Use `elementAt`, `defined` and `callArgs` from `apps/web/src/test/narrow.ts` instead of
  `!`. `?.` is wrong in a NEGATIVE assertion.
- **The root Biome config must stay `biome.jsonc`.** Biome silently ignores a `biome.json`
  that has comments. Check the file count Biome reports.
- `@types/node` must stay a ROOT devDependency. Without it `tsc` on `e2e/` reports one
  `TS2688` and checks nothing.
- `lint-staged` does not cover `e2e/` (issue #346).
- A file under `apps/server/scripts/` that imports a `src` file makes the second `tsc` pass
  check that file and its imports again. Measure before adding such an import.
- The esbuild start check has not been proved on Railway. If it fails there, the deploy
  build fails and the old server keeps running. Read the build log.
- **A very slow `vitest` run is an environment failure, not a code failure.** Many minutes,
  "Unhandled Errors", or fewer test files than usual mean a starved machine. Check `uptime`.
  The tell: consecutive runs fail DISJOINT sets, and each test passes alone. Do not run the
  suite next to `pnpm build` or E2E; re-run it alone.
- **`localStorage.setItem is not a function` in every web test file means the wrong Node**
  (Node 25). Use the version in `.node-version`, and check `node -v` and
  `node -e "console.log(typeof localStorage)"` in the same shell (`object` = wrong Node).
  `apps/web/src/test/nodeWebStorage.ts` must stay FIRST in `setupFiles`.
- **Measure your own baseline. Never subtract a count written in a doc or a brief.** Run
  the check on the unmodified tree first (`git stash push -u -m "<tag>"`, or a second
  worktree) and diff the two outputs, not the two numbers.

**E2E in the gate.**

- **Run the whole suite only for a PR into `main`** (a release, or a hotfix to `main`), on
  the release branch before the merge: `pnpm test:e2e:all`. `e2e/run-all.sh` runs four
  rows one after another: `local`; `cloud` (the cloud list on the local E2E database);
  `cloud-neon` (the 9 files of `e2e/neonSpecs.ts` on the Neon test branch); `pwa`. It runs
  every row even after a failure, prints a summary, exits non-zero if any row failed,
  writes `playwright-report/<row>` and keeps `e2e-results/<project>.json` and
  `e2e-results/test-results-<project>/`. A `--reporter=…` argument turns the JSON times off.
- **Checkpoint gate:** `pnpm test:e2e:all:neon` (the whole cloud list on Neon), before each
  checkpoint release (section 15 of
  `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`). `cloud` green on the
  local database is not Neon green.
- The full gate needs the local E2E database, migrated: run
  `pnpm --filter server e2e:db:migrate` after every new migration (`e2e/CLAUDE.md`, *The
  local E2E database*).
- **A PR into `develop` does not run the whole suite.** Its final phase runs the spec files
  of the areas it touched, by path, plus `a11y.spec.ts` when it changed UI: `local`, and
  `cloud` for files in the cloud list.
- **E2E is a heavy run: start it through the lock** (`pnpm gate:e2e <paths> --project=local`,
  `pnpm gate:e2e:all`). Only one E2E run can happen per machine: the four ports and the
  cloud test databases are shared by all worktrees (`e2e/CLAUDE.md`). The lock replaces
  checking the ports by hand.
- **Do not run the bare `pnpm test:e2e` as a gate.** It runs all projects at once, starves
  the machine and reports failures nobody caused. Run one project per invocation.
  `--workers=N` does nothing (`workers: 1`, `fullyParallel: false`).
- A `--project` run starts only that project's servers (`local` → `5175`; `cloud` → `5174`
  + `4001`; `pwa` → `5176` after a build). No `--project`, `--ui`/`--debug` or a glob
  starts all four.
- **Copy `test-results/` aside BEFORE you re-run anything.** The error text lives there,
  not in `playwright-report/`, and the next run deletes it. To call a failure a phantom
  you need three proofs: it passes alone; the failing set moves between runs on the same
  commit; the error was a timeout or a connection error, not an assertion. Say which proof
  is missing.
- `Test timeout of 30000ms exceeded` can mean a starved machine OR a test that needs more
  time. Re-run the file alone at low load and time it. Raise the timeout on that one test
  only (`test.setTimeout`).
- **Never narrow the run with `--grep`.** It matches one joined string (project, path from
  `e2e/tests/`, describe titles, test title), so an area word silently drops whole spec
  files. Pass spec paths as positional arguments, and check the selection with `--list`:

```bash
pnpm test:e2e e2e/tests/shopping.spec.ts e2e/tests/a11y.spec.ts   # full paths
pnpm test:e2e shopping a11y                                       # path substrings
pnpm test:e2e <your filters> --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

- Always include `a11y.spec.ts` when UI changed.
- **Pick the spec FILES from what you touched, not from route names** (`ls e2e/tests/
  e2e/tests/settings/`). When pantry group views are touched, include `shelves`,
  `vendors-group` and `recipes-group`.
- E2E failures in the final phase are a hard stop: fix before finishing the branch, and do
  not push until all E2E tests pass.

**Applies to:** all implementation workflows and any session where code changes are made, regardless of whether a formal plan exists.

## The web build for every web source change (2026-12-19)

PR #685 passed the focused `pnpm gate`, but the Cloudflare Pages build of the web app
failed. The main JS chunk was bigger than the PWA precache limit
(`maximumFileSizeToCacheInBytes`, 3 MiB since #686). Before this change, only the web
build config, `index.html` and `public/**` ran the web build in the focused gate. An
ordinary `apps/web/src/**` change did not.

Owner rule, 2026-12-19: the focused gate builds the web app (`web-build` area) for every
file that can change the web bundle:

- web source (`apps/web/src/**`), the translations, `routeTree.gen.ts`, the generated web
  files, the GraphQL documents;
- `packages/**` and a package's `package.json` (the web bundles the shared package);
- the web build config, `index.html`, `public/**` (as before).

Not for a web test, a story (`*.stories.{ts,tsx}`), a web test helper (`src/test/**`), the
Storybook config or a package `tsconfig`: they are not in the bundle. The pre-push hook
still leaves the web build out. The `a11y.spec.ts` hint still follows a UI change only, not
every web build.

## Verification gate: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


> **Full text:** `docs/global/ai-sop/2026-12-06-verification-gate-history.md` — why each
> command is in the gate, the type-check measurements (`tsconfig.test.json`, `e2e/`, the
> server `scripts/` pass, the esbuild bundle), Biome history, test counts over time, E2E
> timings and the phantom-failure incidents.

After each implementation phase (each numbered step in an implementation plan), run
**`pnpm gate`** from the repo root (owner rule, 2026-12-07). It picks the checks by WHICH
files changed, never by the size of the PR, prints the plan, then runs it. It stops at
the first failed step and names it. Every heavy step goes through the lock (below).

**A PR into `develop` runs focused checks: `pnpm gate`. The full gate (`pnpm gate --full`,
`--base origin/main`) is ONLY for a PR into `main`** (owner rule, 2026-12-15).

```bash
pnpm gate                     # files changed against origin/develop: decide, print the plan, run it
pnpm gate --plan              # print the plan only
pnpm gate --full              # the full gate, whatever changed (a PR into main only)
pnpm gate --base origin/main  # a release PR: ALWAYS the full gate + pnpm test:e2e:all
```

| What changed | Checks (`pnpm lint` and `pnpm check` always run) |
|---|---|
| Docs, Biome config, `.gitignore`, `.claude/**` | nothing more. `apps/design/**`: `pnpm design:build` |
| Web files | web type-check (incl. `tsconfig.test.json`), `vitest related --run <changed files>` plus the tests that read source files as text, `build-storybook` when a `.tsx`/`.css` changed, the design guide build when a file it imports changed, the web build (`pnpm --filter web build`) unless the file is a test or a story |
| Server files, `prisma/**` | server tests, server build (type-check, esbuild bundle, start check) |
| `packages/**` | web type-check + `vitest related` + the web build, server tests + build, `pnpm typecheck:e2e` |
| GraphQL schema, documents, `codegen.ts` | `pnpm codegen` first, then the checks of each side (a web document or a generated web file: also the web build) |
| Translations | web type-check + `vitest related` + the web build |
| Web test helpers | web type-check + `vitest related` |

(The web build in this table: updated 2026-12-19, see *The web build for every web source
change* above.)
| `src/test/setup.ts`, a web build config, `.storybook/**` | the whole web suite (+ Storybook, web build for a build config) |
| `e2e/**` | `pnpm typecheck:e2e` |
| `scripts/**`, `.husky/**` | `pnpm test:spec` |
| Root `package.json`, lockfile, workspace, Node/pnpm setup, a path no rule knows | the FULL gate (the block below) |

- The list is the `RULES` table at the top of `scripts/gate.mjs`. Edit it there. Mixed
  changes run the union of their tiers.
- Changed files = the branch commits (`<base>...HEAD`) + uncommitted edits + untracked
  files. A rename counts both paths.
- **E2E is still yours to run.** The script prints a list of spec files (the changed ones,
  those whose name shares a word with a changed file, and `a11y.spec.ts` when UI changed).
  It is a hint. Run the spec files you touched with `pnpm gate:e2e <files> --project=local`
  (and `cloud`), as described under *E2E in the gate*.
- **A PR into `main` always runs the full gate and `pnpm gate:e2e:all`.**
- The pre-push hook runs the same script with `--pre-push` (see below).

The full gate, what `pnpm gate` runs for the full tier. **Each command must be run with an explicit path** — do not rely on `cd` persisting between Bash tool calls:

```bash
pnpm lint                                       # ROOT, not apps/web: web src + e2e/ (see below)
pnpm gate:build 2>&1 | tee /tmp/p1i-build.log   # FULL build from repo root, under the lock: codegen + web (tsc -b && vite) + server (tsc + esbuild bundle + start check) + e2e/ type-check
pnpm gate:storybook                             # pnpm --filter web build-storybook, under the lock
pnpm check                                      # ROOT, not apps/web: web src + e2e/ (see below)
grep 'TS6385' /tmp/p1i-build.log && echo "FAIL: deprecated imports found" || echo "OK: no deprecated imports"
pnpm gate:test                                  # BOTH suites — web + server, from the repo root, under the lock
```

**Heavy runs take one lock for the whole machine** (owner rule, 2026-12-07). Often 3 or 4
agents run in their own worktrees at once. When they all ran the gate together, the load
average reached 60 to 200 and tests in untouched files failed at random.

| Kind | Commands | Lock |
|---|---|---|
| Light | one test file (`pnpm --filter web exec vitest run <file>`), a mutation check, lint or check of a few files, `pnpm lint`, `pnpm check` | none: run it freely |
| Heavy | the full `pnpm test` / `test:web` / `test:server`, `pnpm build`, `build-storybook`, `pnpm typecheck`, every `pnpm test:e2e*` | `scripts/heavy.sh <command>` or `pnpm gate:*` |

- **Never run a heavy command outside the lock.** Use `pnpm gate:test`, `gate:build`,
  `gate:storybook`, `gate:typecheck`, `gate:e2e <args>`, `gate:e2e:all`,
  `gate:e2e:all:neon`, or `scripts/heavy.sh <any command>`.
- The script waits until no other heavy run holds the lock, runs the command and passes
  its exit code through. It frees the lock when the command ends, fails, or is stopped
  with Ctrl-C or `kill`.
- While it waits, it prints one line every 30 s: who holds the lock (pid, command,
  worktree, minutes). It gives up after 90 min with exit code `75`
  (`P1I_HEAVY_TIMEOUT_MIN` changes it). A Bash tool call may time out first: run a long
  gate in the background.
- **Wait for a background run with the tool's own notification, not a polling loop.** If you
  must poll, watch only your own output file and PID. Never wait on a machine-wide name
  (`pgrep -f playwright`): other worktrees run those all day, so the loop never ends.
- `pnpm gate:status` (`scripts/heavy.sh --status`) prints who holds the lock, or `free`.
- The lock is the directory `~/.cache/p1i/heavy.lock`, shared by every worktree and
  session of this user. A lock whose process is gone is taken over, with a message.
  **Never delete the lock of a live run by hand.**
- **The pre-push hook runs `scripts/gate.mjs --pre-push`** and takes the same lock, so a
  `git push` may wait. It leaves out the builds, Storybook and E2E: run `pnpm gate` before
  you push.

**Run lint, check, build and test from the ROOT.** The `apps/web` forms skip `e2e/`, the
server and codegen. Only the root `pnpm build` type-checks both apps and every test file.

**Rules:**
- If any command fails → stop and fix all errors before proceeding to the next step.
- After `pnpm build`, a `TS6385` match in `/tmp/p1i-build.log` is a failure even if the exit
  code is 0.
- **`pnpm codegen` is all-or-nothing.** If one web document does not match the schema,
  NEITHER generated file is written. **So a server schema change and the web documents that
  use it go in ONE commit.**
- The test-file type-check does not catch an extra key in an untyped mock. When a selection
  set or a required field changes, grep the test files yourself.
- `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn`. Use `elementAt`, `defined`
  and `callArgs` from `apps/web/src/test/narrow.ts` instead of `!`. `?.` is wrong in a
  NEGATIVE assertion.
- `lint-staged` does not cover `e2e/` (issue #346).
- **Before you change a config** (`tsconfig*.json`, `biome.jsonc`, root devDependencies, the
  server build scripts), read the rules in the history doc. Several settings look useless
  but are needed. The root Biome config must stay `biome.jsonc`.
- **A very slow `vitest` run is an environment failure, not a code failure.** The tell:
  consecutive runs fail DISJOINT sets, and each test passes alone. Check `uptime` and re-run
  it alone.
- **`localStorage.setItem is not a function` in every web test file means the wrong Node**
  (Node 25). Use the version in `.node-version`.
- **Measure your own baseline. Never subtract a count written in a doc or a brief.** Run the
  check on the unmodified tree first (a second worktree) and compare the outputs.

**E2E in the gate.**

- **Run the whole suite only for a PR into `main`** (a release, or a hotfix to `main`), on
  the release branch before the merge: `pnpm test:e2e:all`. `e2e/run-all.sh` runs four
  rows one after another: `local`; `cloud` (the cloud list on the local E2E database);
  `cloud-neon` (the 9 files of `e2e/neonSpecs.ts` on the Neon test branch); `pwa`. It runs
  every row even after a failure, prints a summary, exits non-zero if any row failed,
  writes `playwright-report/<row>` and keeps `e2e-results/<project>.json` and
  `e2e-results/test-results-<project>/`. A `--reporter=…` argument turns the JSON times off.
- **Checkpoint gate:** `pnpm test:e2e:all:neon` (the whole cloud list on Neon), before each
  checkpoint release (section 15 of
  `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`). `cloud` green on the
  local database is not Neon green.
- The full gate needs the local E2E database, migrated: run
  `pnpm --filter server e2e:db:migrate` after every new migration (`e2e/CLAUDE.md`, *The
  local E2E database*).
- **A PR into `develop` does not run the whole suite.** Its final phase runs the spec files
  of the areas it touched, by path, plus `a11y.spec.ts` when it changed UI: `local`, and
  `cloud` for files in the cloud list.
- **E2E is a heavy run: start it through the lock** (`pnpm gate:e2e <paths> --project=local`,
  `pnpm gate:e2e:all`). Only one E2E run can happen per machine: the four ports and the
  cloud test databases are shared by all worktrees (`e2e/CLAUDE.md`). The lock replaces
  checking the ports by hand.
- **Do not run the bare `pnpm test:e2e` as a gate.** It runs all projects at once, starves
  the machine and reports failures nobody caused. Run one project per invocation.
  `--workers=N` does nothing (`workers: 1`, `fullyParallel: false`).
- A `--project` run starts only that project's servers (`local` → `5175`; `cloud` → `5174`
  + `4001`; `pwa` → `5176` after a build). No `--project`, `--ui`/`--debug` or a glob
  starts all four.
- **Copy `test-results/` aside BEFORE you re-run anything.** The error text lives there,
  not in `playwright-report/`, and the next run deletes it. To call a failure a phantom
  you need three proofs: it passes alone; the failing set moves between runs on the same
  commit; the error was a timeout or a connection error, not an assertion. Say which proof
  is missing.
- `Test timeout of 30000ms exceeded` can mean a starved machine OR a test that needs more
  time. Re-run the file alone at low load and time it. Raise the timeout on that one test
  only (`test.setTimeout`).
- **Never narrow the run with `--grep`.** It matches one joined string (project, path from
  `e2e/tests/`, describe titles, test title), so an area word silently drops whole spec
  files. Pass spec paths as positional arguments, and check the selection with `--list`:

```bash
pnpm test:e2e e2e/tests/shopping.spec.ts e2e/tests/a11y.spec.ts   # full paths
pnpm test:e2e shopping a11y                                       # path substrings
pnpm test:e2e <your filters> --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

- Always include `a11y.spec.ts` when UI changed.
- **Pick the spec FILES from what you touched, not from route names** (`ls e2e/tests/
  e2e/tests/settings/`). When pantry group views are touched, include `shelves`,
  `vendors-group` and `recipes-group`.
- E2E failures in the final phase are a hard stop: fix before finishing the branch, and do
  not push until all E2E tests pass.

**Applies to:** all implementation workflows and any session where code changes are made, regardless of whether a formal plan exists.
