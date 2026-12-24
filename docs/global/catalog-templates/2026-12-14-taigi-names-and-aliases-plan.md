# Taigi names, aliases and the `huayu` key — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: use `superpowers:subagent-driven-development`
> (recommended) or `superpowers:executing-plans` to carry out this plan task by task. Each PR
> section is a checklist: tick a task in this file when its commit lands. Every subagent
> brief must pass down the plain-English rule and the report shape of the root `CLAUDE.md`
> (*Pull Requests and Agent Reports*), including **What the plan got wrong**, and the rule
> that heavy commands run only through `pnpm gate:*`. A brief for a UI PR asks for before
> and after screenshots, saved in the scratchpad, with full paths in the report.

**Goal:** Three changes to catalog names, in this order:

1. **Rename the key `tw` to `huayu`** (華語, Taiwanese Mandarin) everywhere: names, the app
   language, the API, backups. The labels say 華語 / "Taiwanese Mandarin", not 正體中文 or
   "Traditional Chinese" (owner, Q7 to Q10).
2. **A Taigi name language**, key `taigi` (台語), and a per-device **Name language** setting
   that picks which name shows first (owner, Q1 to Q3, Q11).
3. **Aliases**: other names per language on every catalog row, read by search and template
   matching, never shown as the main name (owner, Q2, Q4).

**Architecture:** No new model. `taigi` is one more key in the existing `names` JSON maps.
`aliases` is one new JSON column on six models (`Item`, `Tag`, `TagType`, `Vendor`,
`Recipe`, `Shelf`). The rename is "every reader accepts both keys forever; every writer
writes `huayu`; the wire speaks `tw` to a client below level 2; the database is renamed one
release AFTER the server learned to read both" (design 16.5). One `CLIENT_API_LEVEL` bump
covers the rename and the Taigi keep rule (design 16.6).

**Tech stack:** Express 5, Apollo Server 4, Prisma 6 (Postgres), the MCP SDK; React 19,
TanStack Query, Apollo Client, Dexie, i18next; Vitest, React Testing Library, Storybook,
Playwright.

Design: [`2026-12-14-taigi-names-and-aliases-design.md`](2026-12-14-taigi-names-and-aliases-design.md)
(sections cited as "design 16.5"). Brainstorming log:
[`2026-12-14-brainstorming-taigi-names-and-aliases.md`](2026-12-14-brainstorming-taigi-names-and-aliases.md).
Design PR: #642, branch `docs/catalog-names-taigi-aliases`, rebased on `develop` at
`4e1066a8e`.

**The key in this plan.** The design's sections 1 to 15 write `tw`. This plan writes
`huayu` for every step after R1. Inside R1, "the old key" is `tw`.

---

## Status

| Release | PR | Branch | Base | Depends on | Size target | State |
|---|---|---|---|---|---|---|
| A (server first; the web keeps sending `tw`) | R1 rename `tw` → `huayu` in code, wire-compatible | `refactor/names-r1-huayu-key` | `origin/develop` after #642 merged | the design PR #642 merged; no other feature PR open (one feature PR at a time) | ~300 lines of new rules + a scripted rename (~2,100 changed lines in ~250 files, ~1,500 in tests) | 🔲 |
| A | S1 server and types: Taigi | `feature/names-s1-taigi-server` | after R1 merged | R1 (`ctx.clientApiLevel`, `huayu` everywhere) | ~450 | 🔲 |
| A | S2 server: aliases | `feature/names-s2-aliases-server` | after S1 merged | S1 (`NAME_LANGUAGES` with `taigi`) | ~700 | 🔲 |
| B (needs A ACTIVE on Railway) | R2 the web speaks `huayu`; `CLIENT_API_LEVEL` bump | `feature/names-r2-web-huayu` | after release A is ACTIVE | R1, S1 deployed | ~150 | 🔲 |
| B | R3 store `huayu` (migration) | `feature/names-r3-store-huayu` | after R2 merged | R1 deployed in an EARLIER release (never in A) | ~300 | 🔲 |
| B | W1 web data: aliases, search, template matching | `feature/names-w1-aliases-web-data` | after R3 merged (or before R3; never both open) | S2 deployed | ~800 | 🔲 |
| B | W2 web UI: Name language card, Taigi input, Other names | `feature/names-w2-web-ui` | after W1 merged | W1 | ~850 | 🔲 |
| B or later | T1c template content: Taigi names and aliases | `feature/templates-t1c-taigi-content` | after W1 merged AND #643 (T1b) merged | W1 (`templateMatch` reads aliases, the bulk imports send `aliases`), S2 deployed, **#643 (T1b, open)** for the two vinegar rows | data + ~300 | 🔲 |
| C (optional, later) | R4 drop `tw` on the wire | `chore/names-r4-drop-tw-wire` | after release B is in production for at least one release AND the level log shows no level 0 or 1 | R2, R3 deployed; the log | ~150 | 🔲 |

Sizes count changed lines of code, not tests, stories, docs or template data. A PR that
grows past its target is split at a task boundary, and the PR says so. R1 cannot be split
by app: `@p1i/types` is shared, so the server and the web would stop building apart.

**One feature PR at a time** (root `CLAUDE.md`, *Workflow*). Start the next PR only after
the previous one is merged, from the new `develop`. A PR that waits for the owner's
screenshot review still counts as open. T1c also waits for #643 (catalog templates plan
PR T1b, 61 new 義美 rows, open on 2026-12-14): T1c edits the same template files.

### Release order (server first, root `CLAUDE.md`, *Workflow*)

| Order | Release | Content | Gate before it merges to `main` |
|---|---|---|---|
| 1 | A | R1, S1, S2 | full gate + `pnpm gate:e2e:all`. After the merge: Railway started a deploy of that commit, and it is ACTIVE. `verify:migration` passed for S2's `add_aliases` (main session, owner's yes) |
| 2 | B | R2, R3, W1, W2, T1c (T1c may wait for a later web release) | needs A ACTIVE: a web that selects `aliases` fails GraphQL validation on an older server, and R3 must not ship with R1 (design 16.5, *two steps, never one*). Full gate + `pnpm gate:e2e:all`; `verify:migration` for R3's `rename_tw_to_huayu` |
| 3 | C (optional) | R4 | after the hourly `client-api-level via=… level=…` log lines show no level 0 or 1 since release B; owner says yes |

### Where `CLIENT_API_LEVEL` is bumped

- **Once, in R2**, for both features. The new level means "speaks `huayu` and keeps a
  stored `taigi` name". `packages/types/src/clientApiLevel.ts` is `1` on `develop` today.
- **The number is not fixed here.** Catalog templates plan PR L3 also plans a bump to `2`
  (drop `Item.wikidataUrl`), and it is not started. R2 takes the NEXT free level when it
  starts (2 if L3 has not merged, else 3). The code names it once:
  `NAMES_HUAYU_TAIGI_LEVEL` in `packages/types/src/clientApiLevel.ts`, and every rule reads
  that constant, never a number. If L3 and R2 land in the same release, one bump may cover
  both; the PR that bumps second says so.
- **Until R2, S1's keep rule and R1's answers by level must already be live** (release A),
  or the new level means nothing.
- `MIN_CLIENT_API_LEVEL` (`apps/server/src/lib/clientApiLevel.ts`, `0`) is raised only in R4.

---

## How to use this plan

### Every task follows TDD

1. Write the test named in the task. Run it **alone** (`pnpm --filter server exec vitest run
   <file>` or `pnpm --filter web exec vitest run <file>`). It must fail **for the reason the
   task names** (not a typo, not a missing import).
2. Make the change.
3. Run the test; it must pass.
4. **Mutation check** (root `CLAUDE.md`, *Proving a Test Works*): make the named mutation in
   the SOURCE, run the test, see it go red, restore. Copy the green file aside first; never
   restore with `git checkout -- <file>` while the branch has uncommitted work. Report each
   mutation and its red in the PR.
5. Commit (code + tests + stories in one commit, scope `names`, for example
   `feat(names): …`, lower-case subject, at most 100 characters). After the commit, check
   with `git show <sha> -- <file> | grep '<the line>'` that `lint-staged` did not undo a line.

`packages/types` has no test runner. Tests of a shared rule go in `apps/server/src/lib/`
(like `cleanText.test.ts`) or `apps/web/src/lib/` (like `catalogNames.test.ts`).

### The gate

Each PR ends with **`pnpm gate`** from the worktree root. Every PR here except T1c touches
`packages/**`, the GraphQL schema, `apps/server/prisma/**` or `apps/web/src/i18n/**`, so it
runs the FULL gate. Heavy commands run only through the lock (`pnpm gate:test`,
`gate:build`, `gate:storybook`, `gate:typecheck`, `gate:e2e <files> --project=<p>`). Wait
for a background run with the tool's completion notice, never with `pgrep -f`. Measure your
own baseline first; never subtract a count from a doc.

### E2E, per PR

By path, one project per invocation, through the lock: `pnpm gate:e2e <paths>
--project=local`, then `--project=cloud` for files in `CLOUD_SPECS`
(`e2e/playwright.config.ts`). **Never `--grep`.** Check the selection first:

```bash
pnpm test:e2e <paths> --project=local --list | sed -nE 's/.*› ([^:]+):.*/\1/p' | sort | uniq -c
```

Copy `test-results/` aside before any re-run. Add `e2e/tests/a11y.spec.ts` (local) when UI
changed. A new spec that must run against real SQL goes into `CLOUD_SPECS`. After a new
migration, before a cloud run: `pnpm --filter server e2e:db:migrate` (local E2E database
only; subagents may run it). Each PR section names its spec files.

### Migrations

- Read `apps/server/prisma/CLAUDE.md` first.
- A new migration folder sorts AFTER the newest one on `develop`
  (`20261219000000_name_suggestion_keep_rejected` on 2026-12-14; check again).
- Every new migration goes in the `last` group of `apps/server/scripts/migrationDeploys.ts`
  (in name order) with a comment line saying what seed step it needs, and
  `migrationDeploys.test.ts` must stay green.
- `pnpm --filter server verify:migration` wipes the test database. **Only the main session
  runs it, with the owner's yes in real time.** A subagent writes the seed and assert
  functions in `apps/server/scripts/verify-migration.ts`, runs the unit tests, and says in
  its report that `verify:migration` is owed.

### Rules every PR checks (root `CLAUDE.md`)

| Rule | Where it applies |
|---|---|
| Every catalog writer spreads `namesForWrite` / `unitNamesForWrite`; never a map without its mirror | R1, S1, S2, R3 |
| A server schema change and the web documents that use it go in ONE commit (`pnpm codegen` is all-or-nothing; check the generated file) | R1, S2, W1 |
| Before you remove or change a field a deployed bundle uses, check by hand which bundle uses it | R1 (`lang` values), R4 |
| `aliases` is a column of catalog rows, NOT a new model: `emptyHouseholdWhere`, the purges and the `/e2e/cleanup` SQL need no change (design 7.3). Do not add it there | S2 |
| `QUERIES_BY_KIND` needs no new query (no new query is added) | – |
| Every new `Mutation` field goes into `live-publish.guard.test.ts` | none planned; if one is added, it goes there |
| New text in `en.json` and the Mandarin locale file (`tw.json` before R1, `huayu.json` after); never "here" or "this location" (`locales.test.ts`); colours only from design tokens | R1, W2, T1c |
| Show `useDisplayName()` / `useUnitName()`, never `row.name` (`catalogNameReads.guard.test.ts`) | W1, W2 |
| Every new component gets a `.stories.tsx` and a `.stories.test.tsx` | W2 (`AliasesField`, `NameLanguageCard`) |
| `lib` is `ES2020`: no `Array.prototype.at`, no `Object.hasOwn` | all |
| Do not add a package | all. The romanization fold uses `String.prototype.normalize` and `\p{M}` |
| Historical design docs and plans do NOT change in a rename (the repo rule) | R1 |

---

## Traps known before we start

From the design (sections 6, 8, 10, 16) and from planning. Each task that meets one names it.

| # | Trap | Where it bites | What to do |
|---|---|---|---|
| T1 | **The deploy window of the storage rename.** Railway runs `migrate deploy` and starts the new server while the OLD server still answers. An old server reads a map with only `huayu`, drops the unknown key, and its next read-modify-write deletes the Mandarin name | R1, R3 | R1 STORES `tw` (a storage-boundary map); R3, in a LATER release, renames the stored key. Never both in one release (design 16.5) |
| T2 | **`catalogNameFill.test.ts`** ("prints every list exactly as the catalog names migration holds it") compares `catalogNameFillSql()` with the COMMITTED migration `20261130000000_add_catalog_names`, which says `tw` | R1 | `catalogNameFillSql()` keeps printing `tw`; `FrozenPair` keeps its order; only labels change. Dexie v23 `fillMissingName` keeps writing `tw` (an upgrade function is history); the R1 Dexie version renames after it. Never edit the committed migration |
| T3 | **`getInitialPreference`** (`apps/web/src/hooks/useLanguage.ts`) accepts only `'en'` or `'tw'` from `localStorage` `i18n-language` | R1 | map a stored `'tw'` to `'huayu'`, forever; same in `resolveLanguageFromStorage` (`lib/language.ts`). Without it, a person who picked 正體中文 on an English browser silently falls back to Auto and sees English |
| T4 | **The i18next detector may write the language back** (its `caches` option) | R1 | read `apps/web/src/i18n/index.ts`; if it caches, a stored `tw` must not be rewritten to an unknown code. Test it |
| T5 | **`mcpContext` has no client level** (`apps/server/src/lib/mcp/context.ts`). `runQuery` would count as level 0 and get the OLD key `tw` | R1 | `mcpContext` sets `clientApiLevel` to the current `CLIENT_API_LEVEL`; a test reads an item answer through the MCP and sees `huayu` |
| T6 | **`referenceOverrideForWrite`** (`lib/referenceOverride.ts`) does not store a field equal to the built-in value. An old `tw` map never equals the built-in `huayu` map | R1 | normalise BOTH sides (`normaliseNames`) before the comparison |
| T7 | **`NameSuggestion` unique keys.** `(<target>, field, lang, pendingSlot)` and `(<target>, field, lang, text)`. A `tw` row and a `huayu` row of the same slot are two rows | R3, R4 | before `UPDATE … SET lang = 'huayu'`, delete a `tw` pending row whose slot has a `huayu` pending row, and a `tw` row whose `huayu` twin has the same text. Until R4, slot reads ask `lang IN ('huayu', 'tw')`. Never write `pendingSlot` (a generated column) |
| T8 | **`Intl` does not throw on `taigi` or `huayu`.** Both are 5 letters, a well-formed BCP 47 subtag, so `Intl` silently formats in the default locale (often English). Same trap as `tw` (Twi) today, see `components/global/OfflineBanner/OfflineBanner.tsx` | R1, W2 | always go through `LANGUAGE_LOCALE` (`zh-TW` for both); the collator `zh-TW-u-co-zhuyin`. A test formats a date with the `huayu` app language and expects Chinese |
| T9 | **Old bundles drop a stored `taigi` name.** An old bundle reads `names` through `fromNamePairs`, which drops an unknown code, then sends the whole map in `newNames`; `namesForWrite` replaces the stored map | S1 | the keep rule: a write from a level below `NAMES_HUAYU_TAIGI_LEVEL` keeps every stored language that level does not know (design 8, option A). The update writers must read the stored map |
| T10 | **`Required<LocalizedNames>` on template types** would force a Taigi name on every template row; `template.test.ts` would read `row.names.taigi.trim()` of `undefined` | S1 | `TemplateNames = Required<Pick<LocalizedNames, CoreNameLanguage>> & { taigi?: string }`; the test loops `CORE_NAME_LANGUAGES` |
| T11 | **`suggestNames.ts` reads `NAME_LANGUAGES` directly** (`z.enum(NAME_LANGUAGES)`), so it accepts `taigi` the day the list grows | S1 | `z.enum(CORE_NAME_LANGUAGES)`; plus `tw` accepted as an input alias (R1) |
| T12 | **Every row "missing a Taigi name".** `linesOf` (`lib/missingNames.ts`) and `listMissingNames.ts` loop `NAME_LANGUAGES` for the missing language | S1 | the MISSING language loops `CORE_NAME_LANGUAGES`; the existing one `NAME_LANGUAGES` |
| T13 | **The web fold shows Taigi too early.** `LocalizedNameField` folds `NAME_LANGUAGES.filter(lang => lang !== language)`; once S1 adds `taigi`, release A's web would show a Taigi input | S1 | the fold loops `CORE_NAME_LANGUAGES` until W2 opens it on purpose. A test pins "no Taigi input" in S1; W2 changes that test |
| T14 | **A Han Taigi name cannot be told from Han Mandarin.** `nameLanguageOf` returns the Mandarin key for any Han text | S1 | the "name only" rule (`namesWithLegacyName`) never gives `taigi`. Keep it; a test pins it |
| T15 | **`fromNamePairs` keeps only the last value of a repeated code** | S2 | aliases use a new GraphQL type `NameAlias`, not `LocalizedName` |
| T16 | **`NUTRIENT_ALIASES` already exists** (`packages/types/src/reference/aliases.ts`, the tag conversion match keys) | S2 | the new catalog alias code lives in `packages/types/src/catalogNames.ts` (`LocalizedAliases`, `cleanAliases`, `isRomanization`, `aliasSearchText`). Do not add a second file named `aliases.ts` in `packages/types/src/`; the server helper is `apps/server/src/lib/aliases.ts` |
| T17 | **An alias is extra data**: an import must never refuse a batch over a broken alias | S2, W1 | direct write refuses (`ALIAS_TOO_LONG`, `ALIASES_TOO_MANY`, `UNKNOWN_NAME_LANGUAGE`); import drops and counts (the link rule) |
| T18 | **A search fixture that matches by name too** proves nothing about aliases | W1 | the alias must be the ONLY way to match: no name of the row contains the query |
| T19 | **A short template alias matches many rows** (蛋) | T1c | a content test: no two template rows of the same kind share a match key (names and aliases together) |
| T20 | **The level number** is shared with catalog templates plan PR L3 | R2 | `NAMES_HUAYU_TAIGI_LEVEL`, the next free level when R2 starts (see *Where `CLIENT_API_LEVEL` is bumped*) |
| T21 | **Dexie v27 is taken** (PR M2b, `nameProposalRejections`, unique `[kind+targetId+field+lang+text]`); the design's first text said v27 | R1 | the rename upgrade is the next free version (v28 on 2026-12-14). It also renames `lang` in `nameProposalRejections` |
| T22 | **An absence can be the loading state** | every "no Taigi input", "no `tw`" test | assert something present first, or read the state back from the backend |
| T23 | **`codegen` is all-or-nothing** | R1, S2, W1 | server schema and the web documents that use it in ONE commit; check the generated file (`grep -c NameAlias apps/server/src/generated/graphql.ts`) |
| T24 | **`lint-staged` rewrites a staged file** | every commit | check with `git show` |
| T25 | **After R4 the server refuses `tw` in GraphQL input.** An old backup restored through a new bundle must be normalised on the web BEFORE it is sent | R2, R4 | R2 adds a guard test: no web sender writes `lang: 'tw'` (only the tolerant readers name `tw`) |

---

## Release A — server first (the web still sends `tw`)

### PR R1 — rename `tw` to `huayu` in code, wire-compatible (`refactor/names-r1-huayu-key`)

Design 16.2 to 16.5, the R1 row of 16.7. Traps T1 to T6, T8, T21. The full table of places is
design 16.4 (rows 1 to 25): read it before starting, and tick each row in the PR.

**Task R1.1 — the shared key and the tolerant read**

| | |
|---|---|
| Files | `packages/types/src/catalogNames.ts`: `NAME_LANGUAGES = ['en', 'huayu']`, `NameLanguage`, `nameLanguageOf` returns `'huayu'` for Han text; `LEGACY_NAME_KEYS = { tw: 'huayu' }`; `normaliseNames` and `fromNamePairs` READ `tw` as `huayu` forever (a map or list with both keeps `huayu`); `isNameLanguage` stays strict (`huayu`, `en`); a new `nameLanguageFromWire(code)` accepts `tw` too |
| Test first | `apps/web/src/lib/catalogNames.test.ts`: `normaliseNames({ en: 'Milk', tw: '牛奶' })` → `{ en: 'Milk', huayu: '牛奶' }`; `{ tw: 'a', huayu: 'b' }` → `{ huayu: 'b' }`; `fromNamePairs([{ lang: 'tw', value: '牛奶' }])` → `{ huayu: '牛奶' }` |
| Mutation | remove the `tw` read in `normaliseNames` → the first case goes red (design 18: "an old backup file `{ en, tw }` imports with its Mandarin name") |

**Task R1.2 — the scripted rename**

| | |
|---|---|
| How | write a rename script in the scratchpad (not committed); paste it into the PR body. It renames the key in code, tests, stories, template data (`apps/web/src/data/template/**`, `data/units.ts`), built-in nutrients and effects (`packages/types/src/reference/`, names and descriptions; **no `rev` bump**: only the key changed), `TW_SEED_DATA` in `db/operations.ts`, E2E specs, and current docs. Then read the diff by hand: the pattern of design 16.4 also hits `tw:` words that are not the key |
| Never touch | the committed migration `20261130000000_add_catalog_names` (T2); `catalogNameFillSql()`'s printed column list (T2); historical docs in `docs/global/` and `docs/features/` |
| Check | `git grep -nP "(['\"\`]tw['\"\`]\|\btw\s*:\|\.tw\b(?![./-]))" -- apps packages e2e ':!*.md'` shows only the tolerant readers, the storage-boundary map (R1.4), the wire map (R1.5), the frozen fill and the MCP input alias. List each remaining line in the PR |

**Task R1.3 — the app language**

| | |
|---|---|
| Files | `apps/web/src/lib/language.ts` (`Language = 'en' \| 'huayu'`, `LanguagePreference`, `LANGUAGE_LOCALE.huayu = 'zh-TW'`, `resolveLanguageFromStorage`, `detectBrowserLanguage`, `convertDetectedLanguage`); `apps/web/src/hooks/useLanguage.ts` (`getInitialPreference`, T3); `apps/web/src/i18n/index.ts` (`resources.huayu`, `supportedLngs`; T4); `git mv apps/web/src/i18n/locales/tw.json apps/web/src/i18n/locales/huayu.json`; `.storybook/preview.tsx` toolbar; `scripts/gate.test.mjs` and `apps/design/src/content/docs/voice-tone/copy-guidelines.mdx` if they name the file |
| Labels (owner, Q9, Q10; design 16.3) | `settings.language.nativeNames.huayu` 華語 / 華語; `settings.language.languages.huayu` "Taiwanese Mandarin" / 華語; `common.nameLanguages.huayu` "Taiwanese Mandarin" / 華語; `missingNames.filter.missingHuayu` "Missing Mandarin" / 缺少華語. Remove the `tw` keys. `locales.test.ts` compares key sets |
| Test first | `useLanguage` test: `localStorage['i18n-language'] = 'tw'` on an English browser → language `huayu`, Chinese text (design 18); a stored `huayu` → `huayu`; T8: a date formatted with the `huayu` app language is Chinese |
| Mutation | remove the `tw` read in `getInitialPreference` → the first test goes red; set `LANGUAGE_LOCALE.huayu` to `'huayu'` → the date test goes red |

**Task R1.4 — the server: `ctx.clientApiLevel`, inputs accept both, storage still `tw`**

| | |
|---|---|
| Files | `apps/server/src/lib/graphqlContext.ts` (put the computed `level` on the context as `clientApiLevel`; socket: `lib/wsServer.ts` from `connectionParams.clientApiLevel`); the `Context` type; `apps/server/src/lib/catalogNames.ts` (`mapFromPairs` accepts `tw` and `huayu`; a list with both keeps `huayu`); `apps/server/src/context.ts` (`APP_LANGUAGES` and `appLanguageFrom` accept `tw` AND `huayu`; `lib/household.ts` first household and location names for both) |
| The storage-boundary map | ONE helper, `namesForStorage(map)` in `lib/catalogNames.ts`, writes the stored key `tw` for `huayu` in release A. Called by `namesForWrite`, `unitNamesForWrite`, `referenceOverrideForWrite` (T6), and the two `lang` writers (`NameSuggestion` in `lib/nameSuggestions.ts`, `NameProposalRejection` in `nameSuggestion.resolver.ts`). Every READ of a stored map goes through `normaliseNames` (R1.1) |
| Test first | `catalog-names.resolver.test.ts`: a level 1 write with `lang: 'tw'` stores the Mandarin name (design 18); a write with `lang: 'huayu'` stores key `tw` (release A); a write with both keeps the `huayu` value. `referenceOverride` test (T6): a version whose names equal the built-in names, sent with `tw`, stores no `names` field |
| Mutation | `mapFromPairs` refuses `tw` again → the level 1 test goes red; remove `namesForStorage` from `namesForWrite` → the "stores key `tw`" test goes red; compare without normalising in `referenceOverrideForWrite` → the T6 test goes red |

**Task R1.5 — answers by level (`wireNameLanguage`)**

| | |
|---|---|
| Files | `apps/server/src/lib/catalogNames.ts`: `wireNameLanguage(lang, level)` → `tw` below `NAMES_HUAYU_TAIGI_LEVEL`, else `lang`. Add the constant now in `packages/types/src/clientApiLevel.ts` with the value R2 will set (T20; today `CLIENT_API_LEVEL + 1`), and say in its comment that R2 bumps `CLIENT_API_LEVEL` to it. Every resolver that answers a `lang` uses it: `namePairsOf` and its callers, `NameSuggestion.lang`, rejected proposals, `nutrient.resolver.ts` (names and descriptions). `lib/reference.ts` reads both keys |
| Guard | new `apps/server/src/resolvers/nameLanguageWire.guard.test.ts`: reads resolver sources and fails on `lang: 'huayu'` or `lang: 'tw'` written straight into an answer. A control: it finds the known call sites of `wireNameLanguage` |
| MCP (T5) | `apps/server/src/lib/mcp/context.ts`: `mcpContext` sets `clientApiLevel: NAMES_HUAYU_TAIGI_LEVEL` (not `CLIENT_API_LEVEL`, which is still the old level in release A), so the MCP answers `huayu` from release A on. No web bundle reads MCP answers, so nothing old breaks. The zod inputs (`list_missing_names`, `suggest_names`) accept `tw` AND `huayu`. `lib/mcp/nutrientShapes.ts`, the tool texts, `SERVER_INSTRUCTIONS` (one sentence: "huayu is Taiwanese Mandarin (華語) in Traditional Chinese characters; the old key tw means the same"; `server.test.ts` checks it), `apps/design/src/content/docs/guides/mcp.mdx` |
| Test first | a level 1 request gets `lang: "tw"`; a level 2-or-more request (`NAMES_HUAYU_TAIGI_LEVEL`) gets `huayu` (unit test); an MCP item answer has `huayu` (design 18) |
| Mutation | `wireNameLanguage` ignores the level → the level 1 test goes red; `mcpContext` without the level → the MCP test goes red; add a dummy `lang: 'tw'` answer to a resolver → the guard goes red |

**Task R1.6 — the web keeps SENDING `tw` in release A**

| | |
|---|---|
| Why | the release A web may reach the OLD server before Railway is done (design 16.5, *In the browser*) |
| Files | one web helper, `nameLanguageToWire(lang)` (`apps/web/src/lib/catalogNames.ts` or next to the documents' variable builders) → `tw` for `huayu`, used by every sender of `lang` (`toNamePairs` callers, `applyNames` fills, `rejectNameProposals`, the bulk imports) and by `x-app-language` (`apollo/client.ts`) and the socket `language` param. R2 removes the mapping |
| Test first | a web test of the import variable builder: a `huayu` name is sent as `lang: 'tw'` |
| Mutation | send `lang` unmapped → the test goes red |

**Task R1.7 — Dexie: rename the stored key (local mode)**

| | |
|---|---|
| Files | `apps/web/src/db/index.ts`: the next free version (v28, T21) with an upgrade that renames `tw` to `huayu` in `names`, `packageUnitNames`, `measurementUnitNames` of `items`, `tags`, `tagTypes`, `vendors`, `recipes`, `shelves`; `names` (and description maps) of `nutrients`, `effects`; `data.names` of `referenceOverrides`; and `lang` of `nameProposalRejections`. A map with both keys keeps `huayu`. `inventoryLogs` is NOT touched (design 16.4 row 9). `on('populate')`: no change (a fresh database has no old data; seed code writes `huayu` after R1.2). Check the app does not change Dexie's default `versionchange` handling (design 16.5). Document the version in `apps/web/src/db/CLAUDE.md` |
| Test first | new `apps/web/src/db/upgradeV28.test.ts` (shape of `upgradeV25.test.ts`): a v27 database with `{ en, tw }` rows, one row with both keys, a `nameProposalRejections` row with `lang: 'tw'`, and an `inventoryLogs` row with `tw` in `logParams` → after open: `huayu` everywhere except the log row |
| Mutation | drop the "both keys" branch → the both-keys row loses its `huayu` value, red; rename inside `inventoryLogs` too → the log row assertion goes red |

**Task R1.8 — the rest of design 16.4**

Rows 16 (backups write `huayu`, read `tw` through R1.1), 18 (`trackingUnitParam` writes
`huayu`, parses `tw` forever), 19 (Missing names filter state), 21 (small web uses; `tsc`
finds them), 22 (`apps/server/scripts/vendorRename.ts` reads both keys; its test), 23
(`schema.prisma` comments only). Test first for 18: `unit=en:g|tw:克` still parses.

**Docs (R1):** root `CLAUDE.md` (*Catalog names*: `{ en?, huayu? }`, the tolerant read, the
storage-boundary map until R3, `wireNameLanguage`); `apps/web/src/db/CLAUDE.md` (v28);
`apps/web/src/hooks/CLAUDE.md`, `apps/web/src/components/CLAUDE.md`,
`apps/web/src/i18n/CLAUDE.md` (the file is `huayu.json`); the design guide
(`patterns/forms.mdx`, `guides/mcp.mdx`); `docs/global/mcp/2026-12-07-mcp-endpoint-as-built.md`
(the `SERVER_INSTRUCTIONS` sentence); `docs/INDEX.md` (🔄 In progress).

**Gate:** `pnpm gate` (full tier).

**E2E** (local and cloud, through `pnpm gate:e2e`): every spec file that
`git grep -l -e "'tw'" -e '"tw"' -e 'tw:' -e 繁體中文 -e 正體中文 -e 'Traditional Chinese' e2e/tests` lists
(on 2026-12-14 at least `catalog-names.spec.ts`, `catalog-names-api.spec.ts`,
`mcp-suggestions-api.spec.ts`, `mcp-suggestions.spec.ts`, `settings/import-export-cloud.spec.ts`;
14 files in the design's count), plus `missing-names.spec.ts`, `onboarding.spec.ts`,
`catalog-templates.spec.ts`, `nutrients-api.spec.ts`, `settings/import-export-local.spec.ts`
(local only), `a11y.spec.ts` (local). New in `catalog-names-api.spec.ts`: a level 1 request
gets `tw`; a write with `huayu` is read back from the backend with stored key `tw` (design 18,
"the R1 storage-boundary map removed too early").

**Screenshots** (390 px, EN and TW, light): Settings › Preferences (the Language card, 華語);
the item Info tab with the Other languages fold open ("Taiwanese Mandarin" / 華語 label);
the Missing names language filter. Before and after.

---

### PR S1 — server and types: Taigi (`feature/names-s1-taigi-server`)

Design 5, 6, 8, 13. Traps T9 to T14.

**Task S1.1 — two lists**

| | |
|---|---|
| Files | `packages/types/src/catalogNames.ts`: `NAME_LANGUAGES = ['en', 'huayu', 'taigi']`, `CORE_NAME_LANGUAGES = ['en', 'huayu']`, `CoreNameLanguage`. Then the audit of design 6.2, one place at a time; the table lists the list each place uses. The places design 6.2 left "to the plan" (`trackingUnit.ts`, `trackingUnitFilter.ts`, `UnitSuggestions.tsx`, `TrackingUnitFilterDropdown.tsx`, `applyTemplate.ts`, `templateTagCreate.ts`, `useNameTemplateFill.ts`, `ItemForm.tsx`, `NewItemDialog.tsx`, `catalogNameWrites.ts`, `vendorRename.ts`, `nameProposalRejections.ts`, `nameProposalRejectionBackup.ts`): units → `CORE_NAME_LANGUAGES`; a catalog name write or read → `NAME_LANGUAGES`. Write the choice for each in the PR |
| Template types (T10) | `apps/web/src/data/template/types.ts`: `TemplateNames`; `template.test.ts` loops `CORE_NAME_LANGUAGES` |
| Web fold (T13) | `LocalizedNameField` gets a `languages` prop; every caller passes `CORE_NAME_LANGUAGES` until W2 |
| App languages | `apps/web/src/lib/catalogNames.test.ts`: `expectTypeOf<Language>().toEqualTypeOf<NameLanguage>()` becomes "every app language is a name language" |
| Test first | `mirrorName({ en: 'Soy Milk', huayu: '豆漿', taigi: '豆奶' })` is `'Soy Milk'`, and `{ taigi: '豆奶' }` gives `'豆奶'`; `namesWithLegacyName(stored, '豆奶')` sets `huayu`, never `taigi` (T14); `LocalizedNameField` renders no Taigi input (T13, assert the English input first, T22) |
| Mutation | put `taigi` first in `NAME_LANGUAGES` → the mirror test goes red (design 18); `LocalizedNameField` default `NAME_LANGUAGES` → the "no Taigi input" test goes red |

**Task S1.2 — Missing names and the MCP stay EN and Mandarin**

| | |
|---|---|
| Files | `apps/web/src/lib/missingNames.ts` (`linesOf`, T12); `apps/server/src/lib/mcp/tools/listMissingNames.ts`; `apps/server/src/lib/mcp/tools/suggestNames.ts` (`z.enum` of `CORE_NAME_LANGUAGES` plus the `tw` alias of R1, T11); `lib/mcp/server.ts` `SERVER_INSTRUCTIONS`: "A name with lang "taigi" is Taigi (Taiwanese Hokkien) written in Han characters. Suggest names only for en and huayu." (`server.test.ts` checks it). `applyNames` accepts every `NAME_LANGUAGES` code (design 13) |
| Test first | `missingNames.test.ts`: a row with `en` and `huayu` gives no line; a row with only `taigi` gives an EN and a Mandarin line. `suggestNames` test: a `taigi` entry is refused |
| Mutation | `linesOf` back to `NAME_LANGUAGES` for the missing language → the first goes red; `suggestNames` back to `z.enum(NAME_LANGUAGES)` → the refusal test goes red (design 18) |

**Task S1.3 — the keep rule for old bundles (design 8, option A)**

| | |
|---|---|
| Files | `packages/types`: `NAME_LANGUAGE_SINCE_LEVEL = { en: 0, huayu: 0, taigi: NAMES_HUAYU_TAIGI_LEVEL }`. `apps/server/src/lib/catalogNames.ts`: `namesForWrite` and `unitNamesForWrite` take `level` and `stored`; with `names` given and `level < NAME_LANGUAGE_SINCE_LEVEL[lang]`, the stored value of `lang` is kept. Every update writer reads the stored map for a `names` write (today it reads it only for a `name`-only write; see `readStoredItemNames`). The imports already pass `stored` (`import.resolver.ts`). `applyNames` keeps `taigi` already (it adds one language) |
| Test first | `catalog-names.resolver.test.ts`: a level 1 `updateTag({ names: [en, huayu] })` keeps a stored `taigi`; a level `NAMES_HUAYU_TAIGI_LEVEL` write with no `taigi` clears it; a level 1 `bulkUpsertTags` keeps it |
| Mutation | remove the level check → the level 1 test goes red; keep `taigi` at every level → the clear test goes red (design 18) |

**Docs (S1):** root `CLAUDE.md` (*Catalog names*: `taigi`, the two lists, the keep rule);
`apps/web/src/hooks/CLAUDE.md` (*Catalog names*); `docs/features/items/2026-12-06-catalog-names-as-built.md`
(a short section); the MCP as-built doc (the new sentence).

**Gate:** full. **E2E** (cloud): `catalog-names-api.spec.ts` (new: a level 1 write keeps a
stored `taigi`, a current-level write clears it, read back from the backend),
`mcp-suggestions-api.spec.ts`, `missing-names.spec.ts` (local and cloud).
**Screenshots:** none (no visible change; the PR says so).

---

### PR S2 — server: aliases (`feature/names-s2-aliases-server`)

Design 7. Traps T15 to T17.

**Task S2.1 — the shared rule**

| | |
|---|---|
| Files | `packages/types/src/catalogNames.ts` (T16): `LocalizedAliases`, `cleanAliases(input, names, { forImport? })` with every rule of design 7.2 (languages `NAME_LANGUAGES`; trim, fold inner spaces, one line, 1 to 100 code points; at most 10 per language and 30 per row; duplicates under `searchText` keep the first; an alias equal to the row's name in the SAME language is dropped, in ANOTHER language kept; order kept; no empty keys), `isRomanization(lang, text)` (`taigi` and no `\p{Script=Han}`), `aliasSearchText(text)` (`searchText`, then NFD, remove `\p{M}`, remove `-` and spaces) |
| Test first | `apps/server/src/lib/cleanAliases.test.ts`: one case per rule, plus 100 emoji pass, 101 `a` refused; `aliasSearchText('tāu-ling') === aliasSearchText('tau ling')`; `aliasSearchText('nn̄g')` (n + combining macron) is `'nng'`; `isRomanization('taigi', 'tāu-ling')` true, `('taigi', '豆奶')` false, `('en', 'soy')` false |
| Mutation | count `.length` instead of code points → the emoji case goes red; skip the mark removal → the tone case goes red (design 18); drop the same-language rule → its case goes red |

**Task S2.2 — the migration `add_aliases`**

| | |
|---|---|
| Files | `schema.prisma` (`aliases Json @default("{}")` on the six models, a one-line comment naming the design); `migrations/<next>_add_aliases/migration.sql` (six `ADD COLUMN "aliases" JSONB NOT NULL DEFAULT '{}'`; no backfill, no guard); `migrationDeploys.ts` (`last`, "needs no seed step: a constant default"); `verify-migration.ts` (assert the six columns and the default) |
| Run | `prisma generate`; `e2e:db:migrate`. **`verify:migration` owed to the main session** |

**Task S2.3 — GraphQL and the write helper**

| | |
|---|---|
| Files | `schema.graphql` (`NameAlias`, `NameAliasInput`, design 7.4); `aliases: [NameAlias!]!` on the six types (a field resolver from the stored map, `NAME_LANGUAGES` order then stored order, `lang` through `wireNameLanguage`); optional `aliases: [NameAliasInput!]` on every create and update input of the six types and on the six import inputs with `names`. New `apps/server/src/lib/aliases.ts`: `aliasesForWrite({ aliases, names }, { forImport? })` (design 7.5). Spread next to `namesForWrite` in the 13 create and update writers and 12 imports (list: `docs/features/items/2026-12-06-catalog-names-as-built.md`). `applyUnitSwitch` takes no aliases. `cleanAliases` error → `BAD_USER_INPUT`, reason `ALIAS_TOO_LONG` / `ALIASES_TOO_MANY` / `UNKNOWN_NAME_LANGUAGE`, `extensions.field: 'aliases'` |
| Storage | the R1 storage-boundary map applies to alias keys too (`tw` in release A); R3 removes it |
| Guard | extend the writer guard that lists `namesForWrite` callers (if one exists) or add `aliasWriters.guard.test.ts`: every writer that spreads `namesForWrite` also spreads `aliasesForWrite`, with a control count |
| Test first | per model: absent keeps; `[]` clears; a list replaces; a direct write over the limit → `ALIASES_TOO_MANY`; an import with a broken alias keeps the row and drops the alias; an alias equal to the same-language name is dropped (the names of the same write, else the stored names) |
| Mutation | `aliasesForWrite` treats absent as clear → "absent keeps" goes red (design 18); refuse in an import → the import test goes red; drop the spread in `updateShelf` → the guard goes red |

**Docs (S2):** root `CLAUDE.md` (*Catalog names*: aliases, `aliasesForWrite`, not in
`emptyHouseholdWhere` and why); the catalog names as-built doc.

**Gate:** full. **E2E** (cloud): a new `e2e/tests/aliases-api.spec.ts` (add it to
`CLOUD_SPECS`): write, read back, clear, the import drop, the refusal reasons, against real
SQL; plus `catalog-names-api.spec.ts`, `settings/import-export-cloud.spec.ts`.
**Screenshots:** none.

---

## Release B — the web (needs release A ACTIVE on Railway)

### PR R2 — the web speaks `huayu` (`feature/names-r2-web-huayu`)

Design 16.5, 16.6. Traps T20, T25.

**Task R2.1 — the bump and the senders**

| | |
|---|---|
| Files | `packages/types/src/clientApiLevel.ts`: `CLIENT_API_LEVEL = NAMES_HUAYU_TAIGI_LEVEL` (check L3 first, T20); remove R1.6's `nameLanguageToWire` mapping (the web sends `huayu`, also in `x-app-language` and the socket) |
| Guard (T25) | `apps/web/src/lib/nameLanguageSenders.guard.test.ts`: no web source outside the tolerant readers writes `'tw'` as a language code. A control: it finds the readers it allows |
| Test first | **the keep test of design 16.6**: in a web hook test, a save from the R2 bundle of a row whose stored names include `taigi` sends a map that still holds `taigi`, for every edit form that sends `newNames` (tag, tag type, vendor, recipe, shelf, item; the units do not carry `taigi`) and for `useApproveMissingName`. If one path builds its map from `CORE_NAME_LANGUAGES` and cannot keep `taigi` without UI work, STOP: the bump moves to the last web PR of release B, R2 keeps sending `tw`, and the plan gets a note |
| Mutation | build the edit map from `CORE_NAME_LANGUAGES` in one hook → the keep test goes red; add a `lang: 'tw'` sender → the guard goes red |

**Docs (R2):** root `CLAUDE.md` (*The client API level*: the level and what it means).

**Gate:** full. **E2E:** `catalog-names-api.spec.ts` (cloud: an old-level request still gets
`tw`, a current-level request gets `huayu`), `client-too-old.spec.ts` (cloud),
`catalog-names.spec.ts` (local and cloud). Note: cloud E2E runs with
`E2E_MIN_CLIENT_API_LEVEL=2` since catalog templates plan PR L3 (it was `1` when this plan
was written). So an old-level request in a spec must send level 2, not 1 or 0. L3 took
level 2, so `NAMES_HUAYU_TAIGI_LEVEL` is 3 unless another bump comes first.
**Screenshots:** none.

### PR R3 — store `huayu` (`feature/names-r3-store-huayu`)

Design 16.5 (*In the database*). Traps T1, T7. Ships in a LATER release than R1.

**Task R3.1 — the migration `rename_tw_to_huayu`**

| | |
|---|---|
| Files | `migrations/<next>_rename_tw_to_huayu/migration.sql`. First check the column type is `jsonb` (`\d "Item"`; the catalog names migration uses `jsonb_build_object`). For each of the 10 maps (`names` on the six models; `packageUnitNames`, `measurementUnitNames` on `Item`; `Nutrient.names`, `Effect.names`) and for `aliases` on the six models: `UPDATE … SET col = (col - 'tw') \|\| jsonb_build_object('huayu', col->'tw') WHERE col ? 'tw' AND NOT col ? 'huayu'`, then `UPDATE … SET col = col - 'tw' WHERE col ? 'tw'` (a row with both keys keeps `huayu`). `ReferenceOverride.data`: the same on `data->'names'` (and any nested description map) with `jsonb_set`. `NameSuggestion`, `NameProposalRejection`: the T7 deletes, then `SET lang = 'huayu' WHERE lang = 'tw'`. A guard at the end: fail when any row still has `tw`. No mirror change. `InventoryLog.logParams` is NOT migrated |
| Seed and assert | `verify-migration.ts`: seed before the deploy a row per map with `tw`, one with both keys, a `ReferenceOverride` with `tw`, a `NameSuggestion` pair that would collide; assert after: `huayu` only, the both-keys row kept its `huayu` value, the collision resolved |
| Run | `e2e:db:migrate`. **`verify:migration` owed to the main session** |
| Mutation (main session, with `verify:migration`) | drop the "both keys" branch → the both-keys row loses `huayu`, red (design 18) |

**Task R3.2 — remove the storage-boundary map**

| | |
|---|---|
| Files | remove `namesForStorage` (R1.4) from every writer. `NameSuggestion` slot reads ask `lang IN ('huayu', 'tw')` until R4 (T7) |
| Test first | a write with `huayu` stores key `huayu`; a stored `tw` pending suggestion is found and replaced by a new `huayu` suggestion of the same slot, not doubled |
| Mutation | slot read asks `lang = 'huayu'` only → the "not doubled" test goes red |

**Docs (R3):** root `CLAUDE.md` (storage is `huayu`; the boundary map is gone); the
catalog names as-built doc.

**Gate:** full. **E2E** (cloud): `catalog-names-api.spec.ts` (readback: stored key `huayu`),
`mcp-suggestions-api.spec.ts`, `settings/import-export-cloud.spec.ts`, `aliases-api.spec.ts`.
**Screenshots:** none.

### PR W1 — web data: aliases, search, template matching (`feature/names-w1-aliases-web-data`)

Design 7.3, 10, 14. Traps T17, T18.

**Task W1.1 — documents, rows, writers, hooks**

| | |
|---|---|
| Files | the web documents select `aliases { lang value }` on the six types (one commit with the generated files, T23); deserializers; Dexie row types (`aliases?`, no new version: no index); `lib/catalogRows.ts` (`withNames` / `withItemNames` give `{}` when missing); the local writers (`lib/catalogNameWrites.ts`, the update operations) call `cleanAliases`; `lib/catalogNameInput.ts`: `withNewAliases` / `withoutAliasMaps`, so the hooks send aliases only from `newAliases`, never the stored list; `usePostLoginMigration.ts` sends `aliases` |
| Test first | `useItems.test.ts` (both modes): an update without `newAliases` sends no `aliases` and keeps the stored ones; with `newAliases` replaces them; local: over the limit throws the same error the cloud gives |
| Mutation | send the stored aliases on every update → the "sends no `aliases`" test goes red |

**Task W1.2 — backups**

| | |
|---|---|
| Files | new `apps/web/src/lib/aliasBackup.ts` (shape of `lib/linkBackup.ts`): export an `aliases` map on every catalog row (`{}` for none); import through `cleanAliases` with `forImport`; a dropped alias is counted on the import card; an old file without the key keeps the stored aliases on `replace`. Cloud: the six bulk import inputs |
| Test first | round trip both modes; an old file without `aliases` on `replace` keeps them; a broken alias is dropped and counted |
| Mutation | write `{}` on `replace` when the key is missing → the old-file test goes red |

**Task W1.3 — search reads aliases**

| | |
|---|---|
| Files | `apps/web/src/lib/catalogNameRows.ts`: `rowNameIncludes` true when any name or any alias matches (aliases also by `aliasSearchText`); `rowNameEquals` true when any name or alias equals the text (so an exact alias hides **Create**, owner Q4). Names keep today's rule. No highlight for an alias match (decision D4) |
| Test first (T18) | `catalogNameRows.test.ts`: a row 豆漿 with alias 豆奶, query 豆奶 → found (no name contains 豆奶); a row with alias `tāu-ling`, query `tau-ling` → found; `rowNameEquals(row, '豆奶')` true. One component test: `NewItemDialog` hides Create for an alias text |
| Mutation | `rowNameIncludes` ignores aliases → the 豆奶 test goes red; `aliasSearchText` without mark removal → the `tau-ling` test goes red; `rowNameEquals` ignores aliases → the Create test goes red (design 18) |

**Task W1.4 — template matching reads `taigi` names and aliases**

| | |
|---|---|
| Files | `apps/web/src/lib/templateMatch.ts` (any name or alias of the household row against any name or alias, `taigi` included, of the template row); `lib/templateSuggestions.ts` (`suggestionText` loops `NAME_LANGUAGES`, skipping empty: "豆漿 · Soy Milk · 豆奶"; the search reads template aliases and `taigi`); `TemplateItemsBrowser`, `TemplateVendorsBrowser` search the same way; `applyTemplate.ts` and the bulk imports write the template's `taigi` name and aliases on a NEW row only (design 11.4) |
| Test first | `templateMatch.test.ts`: a household 番薯 (no EN or Mandarin name that matches) matches a template row with `taigi: '番薯'`; an existing matched row gets no Taigi name or alias added |
| Mutation | `templateMatch` ignores the template `taigi` name → the 番薯 test goes red (design 18) |

**Docs (W1):** `apps/web/src/hooks/CLAUDE.md` (*Catalog names*: `newAliases`);
`apps/web/src/db/CLAUDE.md` (the optional field, no version); the design guide
*Patterns › Search* (aliases match, an exact alias hides Create).

**Gate:** full. **E2E:** `unified-item-search.spec.ts`, `entity-switcher.spec.ts`,
`catalog-templates.spec.ts`, `settings/import-export-local.spec.ts` (local),
`settings/import-export-cloud.spec.ts`, `aliases-api.spec.ts` (cloud). A new E2E case in
`unified-item-search.spec.ts`: an alias finds the item (local and cloud).
**Screenshots:** none (search behaviour only; the PR says so), unless a list changes.

### PR W2 — web UI (`feature/names-w2-web-ui`)

Design 9, 15. Traps T8, T13, T22.

**Task W2.1 — the display order**

| | |
|---|---|
| Files | `packages/types`: `displayNameIn(names, order)`; `displayName(names, lang)` becomes `displayNameIn(names, [lang, ...NAME_LANGUAGES])`. New `apps/web/src/hooks/useNameOrder.ts`: reads `localStorage['name-language']` (try/catch; values `auto`, `en`, `huayu`, `taigi`) and `useAppLanguage()`, returns `nameOrder(pref, appLanguage)` (design 9). It writes nothing. `useDisplayName()` and `useUnitName()` use it (units skip `taigi`). `lib/nameCollator.ts`: the collator of the FIRST language of the order; `taigi` uses `zh-TW-u-co-zhuyin` (T8). Lib functions that take a `language` for names (`sortItems`, `deriveFilterAxes`, `detectConflicts`, `sortTagsByName`, …): pass the first language of the order; let `tsc` find every caller |
| Test first | `nameOrder('taigi', 'huayu')` → `taigi, huayu, en`; `('taigi', 'en')` → `taigi, en, huayu`; `('huayu', 'en')` → `huayu, en, taigi`. `useDisplayName` test: Name language `taigi` in a Mandarin app shows 豆奶 for `{ en, huayu: 豆漿, taigi: 豆奶 }`; `auto` shows 豆漿 |
| Mutation | `useNameOrder` ignores the setting → the 豆奶 test goes red (design 18) |

**Task W2.2 — the Name language card**

| | |
|---|---|
| Files | new `apps/web/src/components/settings/NameLanguageCard/` (same look as `LanguageCard`; **four buttons**, owner Q11: Same as app language, English, 華語, 台語; no "More languages" dropdown); `PreferencesPanel` shows it under the Language card; locale keys `settings.nameLanguage.*`, `settings.language.languages.taigi`, `common.nameLanguages.taigi` (EN "Taigi", Mandarin 台語) |
| Stories | `NameLanguageCard.stories.tsx` (each choice selected; EN and Mandarin app) + `.stories.test.tsx` (asserts the four buttons by role); update `PreferencesPanel` stories |
| Test first | picking 台語 stores `name-language = taigi` and a list re-renders with 豆奶 |
| Mutation | the card writes `i18n-language` instead → the test goes red |

**Task W2.3 — the Taigi input and Other names**

| | |
|---|---|
| Files | `LocalizedNameField`: catalog-name callers pass `NAME_LANGUAGES` (the fold now has two inputs); units keep `CORE_NAME_LANGUAGES`; the summary lists the other names; the Taigi placeholder `settings.names.taigiPlaceholder` ("Han characters, for example 豆奶"). `nameField.ts` `sameNames` loops `NAME_LANGUAGES` (a Taigi edit makes Save active). New `apps/web/src/components/shared/AliasesField/` (design 15.2: heading "Other names" / 其他名稱, help line "Used only for search.", one group per language in the name order, chips with a real "Remove {alias}" button, an input with Add and Enter, a "romanization" / 羅馬字 tag from `isRomanization`, read only for a `member`, Save off over a limit with a reason) on the Info tabs of item, vendor, recipe, shelf, tag and in the tag type edit dialog. Not in create dialogs. The page's own Save sends `newAliases` only when changed |
| Stories | `AliasesField.stories.tsx` (empty, three languages, at the limit, read only) + smoke test; update the Info tab and `LocalizedNameField` stories |
| Test first | the S1 test "no Taigi input" (T13) flips: the fold shows a Taigi input on a catalog name, not on a unit field; a Taigi edit enables Save; an alias added and saved reaches the hook as `newAliases`; a member sees no Add button (assert the chips first, T22) |
| Mutation | `sameNames` loops `CORE_NAME_LANGUAGES` → the "Taigi edit enables Save" test goes red; `AliasesField` editable for a member → the read-only test goes red |

**Docs (W2):** `apps/web/src/components/CLAUDE.md` (`AliasesField`, `NameLanguageCard`);
root `CLAUDE.md` *Name Display Convention* (which name shows: the name order); the design
guide (*Patterns › Forms*: the fold and Other names); `docs/INDEX.md`.

**Gate:** full (with Storybook). **E2E:** `catalog-names.spec.ts` (local and cloud: set
台語, see 豆奶; add an alias; search by it), `a11y.spec.ts` (local: the Preferences page
with the new card and an Info tab with Other names, light and dark, 390 px),
`settings/tags.spec.ts`, `settings/vendors.spec.ts`, `settings-global-pages.spec.ts`.

**Screenshots** (design 15.3; 390 px; EN and TW; light, plus dark for the card and the
chips): Settings › Preferences (the Name language card, both app languages); Pantry list
with Name language `auto` and `taigi` (豆奶, 番薯 shown); item Info tab (fold open with the
Taigi input; Other names with chips in three languages and one romanization tag); tag and
vendor page read only as a member (cloud); search "tau-ling" finding 豆漿.

### PR T1c — template content: Taigi names and aliases (`feature/templates-t1c-taigi-content`)

Design 11, 12. Trap T19. **Waits for #643 (T1b) to merge**, and for W1.

**Task T1c.1 — the format and the content tests**

| | |
|---|---|
| Files | `apps/web/src/data/template/types.ts` (`aliases?: LocalizedAliases`, `nameSources?: { taigi?: string }` on items, tags, tag types, vendors); new `TAIGI_NAME_SOURCES` constant beside `emergencySources.ts`; `template.test.ts`: every `taigi` name and `taigi` alias has a `nameSources.taigi` URL; every `taigi` name has a Tâi-lô alias; a `taigi` name differs from the Mandarin name; no two rows of the same kind share a match key, names and aliases together (T19); every alias passes `cleanAliases` unchanged; the v1 frozen `en \| huayu` pairs are unchanged (design 11.3) |
| Mutation | delete the `nameSources.taigi` value of one content row → the source test goes red (design 18); give two rows one alias → the unique-key test goes red |

**Task T1c.2 — the content (design 11.2)**

| | |
|---|---|
| Rows | `soy-milk` 豆奶 (tāu-ling, tāu-ni), `sweet-potato` 番薯 (han-tsî), `pumpkin` 金瓜 (kim-kue), `eggs` 雞卵 (ke-nn̄g); Rice Vinegar and Black Vinegar of #643: no `taigi` name (same Han text), aliases 米酢, 烏酢 and their Tâi-lô readings. EN and Mandarin aliases only where people really use them (`en: ['soybean milk']`, `huayu: ['豆奶']`) |
| Rule (design 12) | look up ONE word at a time by hand (moedict.tw or the MOE site) and record the entry URL. Never download or script the dictionary; never copy definitions, examples or the 華語對照表. Check each romanization again; the research notes are not a source |
| Credit | the line of design 12 in `TAIGI_NAME_SOURCES` and on the design guide's templates page (a credits section) |
| Owner review | the content is shown to the owner before merge (like T1b batches) |

**Gate:** web tier + the design guide build (`pnpm gate`). **E2E:** `onboarding.spec.ts`
and `catalog-templates.spec.ts` (local and cloud: a new row from the template has its
`taigi` name and aliases, read back from the backend in cloud).
**Screenshots** (390 px, EN and TW): onboarding / Add from template showing
"豆漿 · Soy Milk · 豆奶".

---

## Release C — optional

### PR R4 — drop `tw` on the wire (`chore/names-r4-drop-tw-wire`)

Design 16.5 (*When can `tw` be dropped?*). Only with the owner's yes, after the hourly
`client-api-level via=… level=… requests=… refused=…` lines (`lib/clientLevelLog.ts`) show
no level 0 or 1 since release B.

| Task | What | Test and mutation |
|---|---|---|
| R4.1 | `MIN_CLIENT_API_LEVEL = NAMES_HUAYU_TAIGI_LEVEL` | `clientApiLevel.test.ts`; `client-too-old.spec.ts` (cloud) |
| R4.2 | remove the level branch of `wireNameLanguage` and the keep rule's level table (every client now knows `taigi`); GraphQL input refuses `tw` (T25: the web never sends it since R2) | a `tw` input is `UNKNOWN_NAME_LANGUAGE`; mutation: accept `tw` again → red |
| R4.3 | the sweep: a second migration with the SQL of R3.1, for rows written with `tw` by release A's server in the R3 window; `NameSuggestion` slot reads back to `lang = 'huayu'` | `verify-migration.ts` seed and assert (owed to the main session) |

Keep forever: `tw` in `x-app-language`, MCP inputs, backup files, `localStorage`, URL
`unit=`, old `logParams` snapshots (one read rule in `normaliseNames` / `fromNamePairs`).

The design allowed R4 to take two releases. One is enough: the raise and the branch removal
are both server changes, and release B's server, which answers in the C deploy window,
already writes `huayu`.

---

## Later (own small designs or plan PRs)

The Missing names Taigi view (Q3, opt-in), AI suggestions for Taigi and aliases, `aliases`
in the MCP reads, Taigi unit names, a per-account sync of the display setting, the Taigi app
locale (`Language` gains `taigi`; `nan…` browser tags map to it), a `hakka` name language,
`lang="nan-Hant-TW"` on shown Taigi names (design 19).

## What the design may have got wrong (check during the PR)

| Design said | Check | In which PR |
|---|---|---|
| Dexie "v27, or the next free one" | v27 is PR M2b's (`nameProposalRejections`); the rename is v28 and must also rename that store's `lang` | R1 (fixed in the design 2026-12-14) |
| `CLIENT_API_LEVEL` "goes from 1 to 2" | catalog templates plan PR L3 also plans 1 → 2; use `NAMES_HUAYU_TAIGI_LEVEL`, the next free level | R2 |
| "the update writers must read the stored map" for every `names` write | count the writers that do not read it today; one more query per save | S1 |
| R4 "needs one or two later releases" | one release is enough (see R4) | R4 |
| the size counts of design 16.4 (2,083 lines in 251 files at `87c3a136`) | count again at the start of R1; never subtract the doc's number | R1 |

## Questions for the owner

None open. Q1 to Q11 were answered on 2026-12-14 (brainstorming log).
