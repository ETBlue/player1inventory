#!/usr/bin/env node
// One-off move (2027-01-02): one folder in `apps/web/src/components/` for
// each Storybook "Components" group (rules: apps/web/src/components/CLAUDE.md,
// docs/global/code-reference/components-storybook-sidebar.md).
//
// What it does:
//   1. Rewrites every path that names an old place: `@/components/...`
//      imports, relative imports, and paths in comments and current docs.
//   2. Moves the files with `git mv`.
//   3. Adds a thin `index.ts` barrel to each page view that got its own folder.
//
// It is safe to run twice: a move whose source is gone is skipped, and the
// old paths no longer appear after the first run. It reads only
// `git ls-files`, so it never walks into `.worktrees/`.
//
// Run from the repo root: `node scripts/move-component-folders.mjs`.
// Historical docs (dated files in docs/global/ and docs/features/) are not
// edited: they describe the tree as it was.
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, posix, relative } from 'node:path'

const ROOT = execFileSync('git', ['rev-parse', '--show-toplevel'], {
  encoding: 'utf8',
}).trim()
const WEB = 'apps/web/src/'

// [old, new], relative to apps/web/src, without a file extension.
// A key names a folder, or a file without its extension.
const MOVES = [
  // App Shell
  ['components/global', 'components/app-shell'],
  // Shared
  ['components/pantry/SelectAllCheckbox', 'components/shared/SelectAllCheckbox'],
  ['components/pantry/SelectModeBar', 'components/shared/SelectModeBar'],
  ['components/pantry/SelectModeButton', 'components/shared/SelectModeButton'],
  // The pantry page views: each goes to the folder of its data.
  ['components/pantry/PantryListView', 'components/item/PantryListView/PantryListView'],
  ['components/pantry/effectFilter.test', 'components/item/PantryListView/effectFilter.test'],
  ['components/pantry/RecipeDetailView', 'components/recipe/RecipeDetailView/RecipeDetailView'],
  ['components/pantry/RecipeGroupView', 'components/recipe/RecipeGroupView/RecipeGroupView'],
  ['components/pantry/ShelfDetailView', 'components/shelf/ShelfDetailView/ShelfDetailView'],
  ['components/pantry/ShelfGroupView', 'components/shelf/ShelfGroupView/ShelfGroupView'],
  ['components/pantry/VendorDetailView', 'components/vendor/VendorDetailView/VendorDetailView'],
  ['components/pantry/VendorGroupView', 'components/vendor/VendorGroupView/VendorGroupView'],
  // Tests of several pantry views at once.
  ['components/pantry/catalogNames.display.test', 'components/pantryViews.catalogNames.test'],
  ['components/pantry/pantryTexts.tw.test', 'components/pantryViews.tw.test'],
  // Tests that render the whole pantry page (route `/`) through the router.
  ...[
    'bulkSelect',
    'catalogReadOnly',
    'detailToolbarRows',
    'entitySwitcher',
    'pantryNotes',
    'pantryWarnings',
    'quickEditSettings.cloud',
    'quickEditSettings',
    'quickUpdateActive.cloud',
    'saveFailed.cloud',
    'searchCreate',
    'totalView',
  ].map((name) => [`components/pantry/${name}.test`, `routes/index.${name}.test`]),
  // Template (the onboarding screens show the template)
  ['components/onboarding', 'components/template'],
  ['components/settings/AddFromTemplateCard', 'components/template/AddFromTemplateCard'],
  ['components/shared/TemplateSuggestions', 'components/template/TemplateSuggestions'],
  // Account & Data
  ...[
    'AccessTokens',
    'AccountPanel',
    'ConflictDialog',
    'DataModeCard',
    'ExportCard',
    'ImportCard',
    'ImportLocationDialog',
    'LanguageCard',
    'PreferencesPanel',
    'SettingsNavCard',
    'ThemeCard',
  ].map((name) => [`components/settings/${name}`, `components/account/${name}`]),
  // Household
  ...['HouseholdDangerZone', 'HouseholdLabel', 'HouseholdNameCard', 'HouseholdPageTitle'].map(
    (name) => [`components/settings/${name}`, `components/household/${name}`],
  ),
  // Names & Suggestions
  ...[
    'LinkSuggestionLine',
    'LinkSuggestionsCount',
    'MissingNameLine',
    'MissingNamesCount',
    'RejectedSuggestionLine',
  ].map((name) => [`components/settings/${name}`, `components/names/${name}`]),
  ['components/shared/NameProposals', 'components/names/NameProposals'],
  ['components/vendor/VendorLinkSuggestionsNote', 'components/names/VendorLinkSuggestionsNote'],
  // Location
  ['components/shared/LocationSwitcher', 'components/location/LocationSwitcher'],
  // Cart
  ['components/shopping', 'components/cart'],
  ['components/notes/CartDescriptionEditor', 'components/cart/CartDescriptionEditor'],
]

// The page views that get their own folder and a barrel.
const NEW_BARRELS = MOVES.filter(([, to]) => /\/(\w+)\/\1$/.test(to)).map(
  ([, to]) => to,
)

// Longest key first, so `components/pantry/PantryListView` wins over a
// shorter key, and `quickEditSettings.cloud` over `quickEditSettings`.
const SORTED = [...MOVES].sort((a, b) => b[0].length - a[0].length)

/** The new place of a path under apps/web/src (no leading `apps/web/src/`). */
function mapPath(path) {
  for (const [from, to] of SORTED) {
    if (path === from) return to
    const next = path.charAt(from.length)
    if (path.startsWith(from) && (next === '/' || next === '.'))
      return to + path.slice(from.length)
  }
  return path
}

const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
// Any text that names an old place, as `components/<old>` with no letter
// before `components` and no name character after the key.
const TEXT_RE = new RegExp(
  `(?<![A-Za-z0-9_-])(${SORTED.map(([from]) => escape(from)).join('|')})(?![A-Za-z0-9_-])`,
  'g',
)
// `@/components/x/Y/Y` (a view moved into its own folder) -> `@/components/x/Y`.
const COLLAPSE_RE = /(['"`])@\/components\/([\w-]+)\/(\w+)\/\3\1/g
// Relative specifiers in import contexts.
const REL_RE =
  /((?:from\s+|import\s*\(\s*|import\s+|vi\.mock\(\s*|importActual(?:<[^>]*>)?\(\s*|require\(\s*))(['"])(\.\.?\/[^'"]+)\2/g

const SELF = 'scripts/move-component-folders.mjs'
const TEXT_EXT = /\.(ts|tsx|mts|mjs|js|jsx|mdx|md|astro)$/
const CODE_EXT = /\.(ts|tsx|mts|mjs|js|jsx)$/
const HISTORICAL = /^docs\/(global|features)\/.*\/\d{4}-\d{2}-\d{2}-/

function tracked() {
  return execFileSync('git', ['ls-files'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter(
      (f) =>
        f &&
        !f.startsWith('.worktrees/') &&
        f !== SELF &&
        !f.endsWith('routeTree.gen.ts') &&
        TEXT_EXT.test(f) &&
        !HISTORICAL.test(f),
    )
}

/** The repo path a web file will have after the move. */
function newFilePath(file) {
  if (!file.startsWith(WEB)) return file
  return WEB + mapPath(file.slice(WEB.length))
}

function rewriteRelative(file, src) {
  const newFile = newFilePath(file)
  return src.replace(REL_RE, (whole, lead, quote, spec) => {
    const target = posix.normalize(posix.join(posix.dirname(file), spec))
    if (!target.startsWith(WEB)) return whole
    const newTarget = WEB + mapPath(target.slice(WEB.length))
    if (newTarget === target && newFile === file) return whole
    let next = posix.relative(posix.dirname(newFile), newTarget)
    if (!next.startsWith('.')) next = `./${next}`
    return `${lead}${quote}${next}${quote}`
  })
}

let changed = 0
for (const file of tracked()) {
  const abs = join(ROOT, file)
  if (!existsSync(abs)) continue
  const src = readFileSync(abs, 'utf8')
  let out = CODE_EXT.test(file) ? rewriteRelative(file, src) : src
  out = out.replace(TEXT_RE, (key) => mapPath(key))
  out = out.replace(COLLAPSE_RE, (_, q, folder, name) => `${q}@/components/${folder}/${name}${q}`)
  if (out !== src) {
    writeFileSync(abs, out)
    changed++
  }
}

// The files to move: every tracked file under an old key.
const webFiles = execFileSync('git', ['ls-files', WEB], {
  cwd: ROOT,
  encoding: 'utf8',
})
  .split('\n')
  .filter(Boolean)
let moved = 0
for (const file of webFiles) {
  const to = newFilePath(file)
  if (to === file) continue
  mkdirSync(join(ROOT, dirname(to)), { recursive: true })
  execFileSync('git', ['mv', file, to], { cwd: ROOT })
  moved++
}

let barrels = 0
for (const to of NEW_BARRELS) {
  const name = posix.basename(to)
  const barrel = join(ROOT, WEB, posix.dirname(to), 'index.ts')
  if (existsSync(barrel)) continue
  writeFileSync(barrel, `export * from './${name}'\n`)
  execFileSync('git', ['add', relative(ROOT, barrel)], { cwd: ROOT })
  barrels++
}

console.log(`rewrote ${changed} files, moved ${moved} files, added ${barrels} barrels`)
