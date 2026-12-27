# E2E: page objects, lint and type-check

> Full reference for part of `e2e/CLAUDE.md`, which keeps only the rules and an
> index. Moved here word for word on 2026-12-14. **Keep it current:** when you change what a
> section describes, update it here. "Above" and "below" may point to a sibling file in this
> folder.

## Page objects show as steps — call `withSteps(this)`

Since 2026-09-29 a page object ends its constructor with `withSteps(this)`
(`e2e/pages/step.ts`). Every page object does (checked 2026-12-14). It wraps each `async` method in `test.step`, so the HTML report —
which non-developers read on the living spec site — shows `Check recipe "Pasta"` instead
of raw locator calls.

- **A new page object must call it too.** Without it, the class still works, but its
  actions vanish from the report.
- **The method name becomes the step name.** `addItemToCart('Milk')` shows as
  `Add item to cart "Milk"`. Name methods as actions a reader understands.
- **String, number and boolean arguments go into the name.** A seed id shows as a raw
  string (`Navigate to "a11y-pager-item"`). Locators and objects are left out.
- **Keep `get…` methods synchronous.** Only `async` methods are wrapped. A sync method
  that returns a `Locator` is left alone; wrapping it would make it return a `Promise`.
- **Create page objects only inside a test or hook.** `test.step` throws anywhere else.
- Arrow-function fields and methods inherited from a parent class are not wrapped.

`SPEC_REPORT=1` (set by `pnpm spec:publish`) turns on `screenshot: 'on'` in the top-level
`use` of `playwright.config.ts`, so every test in the published report has a screenshot.
Normal runs keep `'off'`.

## Waits for a step with several round trips: `SEVERAL_ROUND_TRIPS_MS`

`e2e/helpers/timeouts.ts` holds `SEVERAL_ROUND_TRIPS_MS` (20 s). Use it for a step whose
result shows only after several network round trips: a write that reads, writes and reads
again, a list that loads after another list, a dialog that closes after the server answers.
Playwright's own `expect` waits 5 s. That is enough on the local E2E database, but not on
the Neon test branch, far from this computer (release R1 checkpoint run, 2026-12-26).

- **Put the wait in the page object**, not as a number in each spec.
- Never use `page.waitForTimeout` instead.
- Before you choose between two states, wait for one of them
  (`expect(a.or(b).first()).toBeVisible()`). `isVisible()` answers at once, so on a slow
  network it reads the page before it has loaded.
- Users (2026-12-26): `NotesPanel.write` (Add a note or Edit note),
  `AddFromTemplatePage.addAndWaitUntilDone`, `PantryPage.applySettingsChange`,
  `ShoppingPage.addItemToCart` (the box stays disabled until the cart and the rights load),
  and the household page list in `entity-switcher.spec.ts` (Activity shows after
  `canReadActivity` loads).

## How `e2e/` is linted and type-checked

Wired up 2026-10-11 (issue #322). Before that date nothing checked this directory at all.

| Command | What it checks | Run in the gate by |
|---|---|---|
| `pnpm typecheck:e2e` | `tsc -p e2e/tsconfig.json` — every `.ts` here, no exclusions | the last step of root `pnpm build` |
| `pnpm lint:e2e` | `biome lint ./e2e`, using the root `biome.jsonc` | the second half of root `pnpm lint` |
| `pnpm check:e2e` | `biome check ./e2e` — lint plus format plus import order (since 2026-10-30, issue #346) | the second half of root `pnpm check` |

Run them from the repo root. All three are clean today except for 13 Biome **warnings**,
which do not fail the command: 6 `lint/suspicious/noExplicitAny` and 7
`lint/style/noNonNullAssertion`.

**Do not hand-roll a probe tsconfig any more.** `e2e/tsconfig.json` is the one to use, and
`pnpm typecheck:e2e` is how to run it. Every probe written before this existed got the
counts wrong, in one of three ways:

| Mistake | What `tsc` reports | Why it misleads |
|---|---|---|
| `types: ["node"]` with `@types/node` unresolvable | exactly **1** error, `TS2688` | `tsc` bails before checking any file. Looks like success |
| the probe config written to `/tmp` | the same `TS2688` | `typeRoots` resolves from `/tmp/node_modules/@types` |
| no `DOM` in `lib` | **210** errors | 147 are artefacts — 121 × `TS2304` `Cannot find name 'indexedDB'`, 23 × `TS7031`. Spec bodies run in Node, but `page.evaluate` and `addInitScript` callbacks run in the browser |
| `types: []` | **78** errors | adds 10 × `TS2307` for `node:fs`/`node:path`/`node:url` and 5 × `TS2591` for `process` on top of the real ones |

`@types/node` is a **root** devDependency for the first row's sake. pnpm does not hoist, so
a root-level program cannot see `apps/web`'s copy. Check with `ls node_modules/@types/node`
from the repo root.

**The count was 63 errors when this was wired up on 2026-10-11, all `TS2559`, all in
`e2e/tests/a11y.spec.ts`. It is 0 now** — task 3 fixed them later the same day. The old
figures in this file — 78 in total across five files, with 5 × `TS2580` in
`playwright.config.ts` — were all missing-`@types/node` artefacts except the 63. Earlier
versions of this table also said 39 and 2 where the real numbers were 63 and 5. **Take your
own baseline before quoting any number here.**

### `a11y.spec.ts` was excluded for a few hours, and is not any more

From the morning of 2026-10-11 until later that day, `e2e/tsconfig.json` excluded it. Its 63
`TS2559` errors were one mistake repeated once per `checkA11y` call: `AXE_OPTIONS` was
passed at the top level, where `axe-playwright` wants it nested under an `axeOptions` key.
So axe ran with its own defaults and the WCAG AA filter the comment described never applied.

Issue #322 task 3 measured what the filter would cost before applying it — 89 evaluated
rules down to 62, 28 `best-practice` rules dropped, 1 WCAG 2.2 AA rule (`target-size`)
gained, and none of the 28 reporting anything on 130 scans — then nested the options. With
that done, three things were deleted: the `exclude` entry, `e2e/tsconfig.a11y.json`, and the
`typecheck:e2e:a11y` script. The full rule list and the measurement are in the root
`CLAUDE.md` under *A11y Testing*.

`pnpm typecheck:e2e` now covers **every** `.ts` under `e2e/`. Proved by mutation on
2026-10-11: flattening `AXE_OPTIONS` back to a bare `RunOptions` makes it exit 2 with 63 ×
`TS2559` in that file.

### Formatting is ON — since 2026-10-30 (issue #346)

`formatter` and `assist` are **both on** in the root `biome.jsonc`, with the same settings
as `apps/web/biome.json`: `indentStyle: space`, `indentWidth: 2`, single quotes, semicolons
`asNeeded`, and the default 80-column width. One style covers the whole repo.

Two more root scripts came with it, mirroring `lint:e2e`:

| Command | What it does | Run in the gate by |
|---|---|---|
| `pnpm check:e2e` | `biome check ./e2e` — lint **and** format **and** import order | the second half of root `pnpm check` |
| `pnpm format:e2e` | `biome format ./e2e --write` | the second half of root `pnpm format` |

They were off for 19 days, from the day the root config was created (issue #322) to the day
`e2e/` was swept, because the sweep is large and would have buried that PR. Measured
2026-10-30 on the unmodified tree, right before the sweep:

| Quantity | Before the sweep |
|---|---|
| `biome check ./e2e` errors | **65** — 45 `format`, 20 `assist/source/organizeImports` |
| `biome check ./e2e --write` diff | **1699 insertions, 684 deletions, 46 of 54 files** |

**Re-measure; do not quote.** This section said 64 errors (44 `format`, 20
`organizeImports`) and a 1632/646 diff across 44 files, measured on 2026-10-11. Both were
right then. One spec file was added in the 19 days between, which moved every number.

`biome check ./e2e` now reports **0 errors** and the same **13** warnings as before — 6
`noExplicitAny`, 7 `noNonNullAssertion`. The sweep did not touch them.

**The sweep changed no behaviour, and that was checked rather than assumed.** A reordered
import really can change behaviour, and no type check would see it. All three checks ran
over the 46 changed files:

| Check | Result |
|---|---|
| AST compared before/after, ignoring positions, quote style and trailing commas | all 46 identical outside the import block |
| import **bindings** compared — module specifier plus every local and imported name | **0** changed anywhere |
| import **statement order** | changed in 11 files |

The reorder in those 11 is safe because **no `e2e/` module runs code when it is imported**.
The only top-level statements under `e2e/` that are not declarations are the `test(...)` and
`test.describe(...)` registrations inside spec files, and no spec file is imported by
anything. There is no bare `import 'x'` and no `require()` under `e2e/` at all. The 11
reordered lists hold only `@playwright/test`, `node:*` builtins, and `e2e/helpers`,
`e2e/pages`, `e2e/utils` and `e2e/constants` modules, which only declare.

`pnpm test:e2e --project=local` was run after the sweep to confirm it: **174 passed, 5
skipped** in 3.9m, exit 0, no flakes. Unchanged from the baseline.

**`lint-staged` still does not cover `e2e/`.** It is scoped to `apps/web/src/**`, so nothing
reformats a file here at commit time and the drift can come back. Whether to add an entry is
the open half of issue #346. Read *`lint-staged` Can Silently Revert Your Fix Inside Its Own
Commit* in the root `CLAUDE.md` first — it has reverted a real fix in this repo before.

**The root config must stay `biome.jsonc`, not `biome.json`.** Biome reads comments in a
`.jsonc` file and **silently ignores** a `biome.json` that contains any — no error, no
warning — falling back to its own built-in defaults. Found 2026-10-11: as `biome.json` with
comments, `biome lint ./e2e` checked **59** files instead of 54 (it picked up
`e2e/fixtures/*.json` and the two tsconfigs) and `biome check ./e2e` reported 79 formatting
errors in tabs and double quotes, which is Biome's default style and not this repo's. The
warning count stayed at 13, so the lint output alone does not show the problem. **Check the
file count.**

### `e2e/tsconfig.json` does not change how Playwright runs

Playwright does read a `tsconfig.json` next to a spec, but it uses only `allowJs`, `baseUrl`
and `paths` from it (`playwright/lib/transform/transform.js:76-82`). `e2e/tsconfig.json`
sets none of the three, so adding it cannot change how a spec transpiles. **Do not add
`paths` or `baseUrl` to it without checking what Playwright then does with them.**
