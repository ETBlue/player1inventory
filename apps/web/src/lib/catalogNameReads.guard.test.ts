// The guard against raw name reads of catalog rows (catalog names in two
// languages, decision D11; plan task D.2).
//
// A catalog row (item, tag, tag type, vendor, recipe, shelf) has a name in
// each language (`names`) and a mirror `name` in one language. A screen must
// show `displayName(...)` (`hooks/useDisplayName.ts`), never the mirror. Units
// are the same: `packageUnitNames` and `measurementUnitNames`, shown through
// `useUnitName()`.
//
// This test reads the text of every web source file and finds every `.name`,
// `.packageUnit` and `.measurementUnit` read. Each read must be counted in one
// of three lists below:
//
// - `HELPER_FILES`: the helpers that turn a row into names. Every read there
//   is allowed.
// - `NOT_CATALOG`: per file, how many reads are NOT the name of a catalog row
//   for display: a location, a household, a person, an error's `this.name`,
//   a writer that forwards a write input or writes a log snapshot.
// - `NOT_MOVED_YET`: per file, the catalog reads that tasks D.3, D.4 and D.5
//   of the plan still have to move. Each of those tasks lowers its entries.
//   After D.5 this list is empty and is deleted.
//
// A file with MORE reads than its entries fails, and the message names the
// file and every line. A file with FEWER reads fails too, so a list never
// keeps room for a read that is gone.
//
// What this guard cannot see (a code review is still needed):
// - a destructured name: `const { name } = item`, `({ name }) => …`;
// - a read through another name: `item['name']`, `get(item, 'name')`;
// - a new read in a file that already has an entry, when an old read of
//   that file is removed in the same change (the count stays the same);
// - which reads of a file are which: the lists count reads, not lines;
// - a read on the same line after an apostrophe or a `"` in JSX text
//   (`<p>Don't buy {item.name}</p>`): the scanner takes it for a quote
//   string, which ends at the line break;
// - a read after a regular expression that holds a quote or `//` (the rest
//   of that line), or a backtick (the REST OF THE FILE: a template string
//   does not end at a line break).
// When this was written, a TypeScript syntax tree found the same reads, on
// the same lines, in every file, so none of these hides a read today.
// It reads code only: comments and the text inside strings are skipped, but
// the `${…}` parts of a template string are code and are read.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

type Kind = 'name' | 'unit'
type Counts = { name?: number; unit?: number }

/** The helpers themselves. Every read in these files is allowed. */
const HELPER_FILES: Record<string, string> = {
  'hooks/useDisplayName.ts': 'the display helpers',
  'lib/catalogRows.ts': 'fills `names` from the old `name` on read',
  'lib/catalogNameWrites.ts': 'builds the names map and the mirror on write',
  'lib/catalogNameBackup.ts': 'the names fields of a backup row',
  'lib/deserialization.ts': 'reads `name` and `names` from the wire',
}

/** Reads that are not a catalog row's name for display. */
const NOT_CATALOG: Record<string, Counts & { reason: string }> = {
  // Households, locations and people keep one name.
  'apollo/householdGuard.ts': { name: 2, reason: 'household names' },
  'components/global/PostLoginMigrationDialog/PostLoginMigrationDialog.tsx': {
    name: 10,
    reason: 'household names',
  },
  'components/household/HouseholdSwitcher/HouseholdSwitcher.tsx': {
    name: 1,
    reason: 'household name',
  },
  'components/household/InviteDialog/InviteDialog.tsx': {
    name: 2,
    reason: 'location names',
  },
  'components/household/OwnershipOfferBanner/OwnershipOfferBanner.tsx': {
    name: 1,
    reason: 'household name',
  },
  'components/item/LocationPager/LocationPager.tsx': {
    name: 5,
    reason: 'location names',
  },
  'components/item/NewItemDialog/NewItemDialog.tsx': {
    name: 3,
    reason: 'two location names; the Create option holds the typed text',
  },
  'components/location/LocationList/LocationList.tsx': {
    name: 8,
    reason: 'location names',
  },
  'components/recipe/CookingControlBar/CookingControlBar.tsx': {
    name: 1,
    reason: 'the label of the "name" sort',
  },
  'components/settings/ConflictDialog/ConflictDialog.tsx': {
    name: 1,
    reason: '`ConflictEntry.name`, built in lib/importData.ts',
  },
  'components/settings/HouseholdDangerZone/HouseholdDangerZone.tsx': {
    name: 1,
    reason: 'household name',
  },
  'components/settings/HouseholdLabel/HouseholdLabel.tsx': {
    name: 1,
    reason: 'household name',
  },
  'components/settings/HouseholdNameCard/HouseholdNameCard.tsx': {
    name: 4,
    reason: 'household name',
  },
  'components/settings/ImportCard/ImportCard.tsx': {
    name: 1,
    reason: 'household name',
  },
  'components/settings/ImportLocationDialog/ImportLocationDialog.tsx': {
    name: 1,
    reason: 'location name',
  },
  'components/shared/LocationSwitcher/LocationSwitcher.tsx': {
    name: 2,
    reason: 'location names',
  },
  'components/shelf/ShelfFilterPicksDialog/ShelfFilterPicksDialog.tsx': {
    name: 2,
    reason: 'filter option names, built in lib/shelfUtils.ts',
  },
  'hooks/useActiveLocation.tsx': { name: 1, reason: 'location name' },
  'hooks/useItemSearchTailWiring.tsx': { name: 2, reason: 'location names' },
  'hooks/useLocations.ts': { name: 2, reason: 'location name write' },
  'lib/locationSort.ts': { name: 2, reason: 'location names' },
  'routes/items/$id/index.tsx': { name: 1, reason: 'location name' },
  'routes/items/$id/stock.tsx': { name: 5, reason: 'location names' },
  'routes/settings/household/locations/$id.tsx': {
    name: 2,
    reason: 'location name',
  },
  'routes/settings/household/locations/index.tsx': {
    name: 1,
    reason: 'location name',
  },
  'routes/settings/household/members.tsx': {
    name: 2,
    reason: 'household names',
  },
  // An error class sets its own `this.name`.
  'apollo/offlineWriteLink.ts': { name: 1, reason: 'error name' },
  'hooks/useCloudLocationId.ts': { name: 1, reason: 'error name' },
  'lib/recipeConsumables.ts': { name: 1, reason: 'error name' },
  // Writers: they pass on the mirror the caller gave, or fill the maps.
  'db/index.ts': { name: 2, reason: 'the v23 upgrade fills `names`' },
  'db/operations.ts': { name: 6, reason: 'local writers write the mirror' },
  'hooks/useItems.ts': {
    name: 1,
    unit: 4,
    reason: 'the write hook passes on its input',
  },
  'hooks/useOnboardingSetup.ts': {
    unit: 2,
    reason: 'template item units, not a stored row',
  },
  'hooks/useRecipes.ts': {
    name: 4,
    reason: 'the write hook passes on its input',
  },
  'hooks/useShelves.ts': {
    name: 4,
    reason: 'the write hook passes on its input',
  },
  'hooks/useTags.ts': {
    name: 6,
    reason: 'the write hooks pass on their input',
  },
  'hooks/useVendors.ts': {
    name: 2,
    reason: 'the write hook passes on its input',
  },
  'lib/importData.ts': {
    name: 7,
    unit: 2,
    reason: 'location names, error names, and the units an import writes',
  },
  // A log snapshot stores the whole map: `namesOrLegacy(x.names, x.name)`.
  'routes/cooking.tsx': { name: 1, reason: 'log snapshot map' },
  'routes/shopping/$vendorId.tsx': { name: 1, reason: 'log snapshot map' },
}

/**
 * Catalog reads that tasks D.3, D.4 and D.5 still move. D.3: names shown
 * on screen. D.4: search, exact match and sort. D.5: units and the one name
 * field of each form. Each commit of those tasks lowers or deletes entries.
 * D.5 ends with this list empty, and deletes it.
 */
const NOT_MOVED_YET: Record<string, Counts & { task: string }> = {
  'components/item/ItemCard/ItemCard.tsx': { name: 15, task: 'D.3' },
  'components/item/ItemFilters/ItemFilters.tsx': { name: 2, task: 'D.4' },
  'components/item/ItemForm/ItemForm.tsx': { name: 3, unit: 6, task: 'D.5' },
  'components/item/ItemSearchTail/ItemSearchTail.tsx': { name: 1, task: 'D.3' },
  'components/item/ItemStockSummary/ItemStockSummary.tsx': {
    name: 1,
    unit: 6,
    task: 'D.3, D.5',
  },
  'components/item/NewItemDialog/NewItemDialog.tsx': {
    name: 7,
    task: 'D.3, D.4',
  },
  'components/item/QuickUpdateDialog/QuickUpdateDialog.tsx': {
    name: 1,
    unit: 9,
    task: 'D.3, D.5',
  },
  'components/onboarding/TemplateItemsBrowser/TemplateItemRow.tsx': {
    name: 1,
    task: 'D.3',
  },
  'components/pantry/PantryListView.tsx': { name: 1, task: 'D.4' },
  'components/pantry/RecipeDetailView.tsx': { name: 3, task: 'D.3, D.4' },
  'components/pantry/RecipeGroupView.tsx': { name: 1, task: 'D.3' },
  'components/pantry/ShelfDetailView.tsx': { name: 3, task: 'D.3, D.4' },
  'components/pantry/VendorDetailView.tsx': { name: 4, task: 'D.3, D.4' },
  'components/pantry/VendorGroupView.tsx': { name: 1, task: 'D.3' },
  'components/recipe/CookingControlBar/CookingControlBar.tsx': {
    name: 1,
    task: 'D.4',
  },
  'components/recipe/RecipeCard/RecipeCard.tsx': { name: 4, task: 'D.3' },
  'components/recipe/RecipeFilterDropdown/RecipeFilterDropdown.tsx': {
    name: 1,
    task: 'D.3',
  },
  'components/recipe/RecipeInfoForm/RecipeInfoForm.tsx': {
    name: 2,
    task: 'D.5',
  },
  'components/shelf/AddShelfDialog/AddShelfDialog.tsx': {
    name: 2,
    task: 'D.4',
  },
  'components/shelf/ShelfList/ShelfList.tsx': { name: 1, task: 'D.3' },
  'components/shopping/CartAmountDialog/CartAmountDialog.tsx': {
    unit: 1,
    task: 'D.5',
  },
  'components/tag/TagBadge/TagBadge.tsx': { name: 1, task: 'D.3' },
  'components/tag/TagInfoForm/TagInfoForm.tsx': {
    name: 6,
    task: 'D.3, D.4, D.5',
  },
  'components/tag/TagTypeDropdown/TagTypeDropdown.tsx': {
    name: 2,
    task: 'D.3',
  },
  'components/tag/TagTypeInfoForm/TagTypeInfoForm.tsx': {
    name: 2,
    task: 'D.5',
  },
  'components/vendor/VendorCard/VendorCard.tsx': { name: 4, task: 'D.3' },
  'components/vendor/VendorFilterDropdown/VendorFilterDropdown.tsx': {
    name: 1,
    task: 'D.3',
  },
  'components/vendor/VendorInfoForm/VendorInfoForm.tsx': {
    name: 2,
    task: 'D.5',
  },
  'hooks/useItemSearchTail.ts': { name: 4, task: 'D.4' },
  'hooks/useItemSearchTailWiring.tsx': { name: 1, task: 'D.3' },
  'lib/importData.ts': {
    name: 2,
    task: 'D.3 (the names in the import conflict list)',
  },
  'lib/inventoryLogDisplay.ts': { unit: 3, task: 'D.5' },
  'lib/shelfUtils.ts': { name: 6, task: 'D.3' },
  'lib/sortUtils.ts': { name: 2, task: 'D.4' },
  'lib/tagSortUtils.ts': { name: 8, task: 'D.4' },
  'routes/cooking.tsx': { name: 12, task: 'D.3, D.4' },
  'routes/items/$id.tsx': { name: 1, task: 'D.3' },
  'routes/items/$id/index.tsx': { name: 5, unit: 10, task: 'D.3, D.5' },
  'routes/items/$id/log.tsx': { name: 2, task: 'D.3' },
  'routes/items/$id/recipes.tsx': { name: 3, task: 'D.3, D.4' },
  'routes/items/$id/stock.tsx': { name: 5, unit: 2, task: 'D.3, D.5' },
  'routes/items/$id/tags.tsx': { name: 4, task: 'D.3, D.4' },
  'routes/items/$id/vendors.tsx': { name: 3, task: 'D.3, D.4' },
  'routes/settings/household/recipes/$id.tsx': { name: 1, task: 'D.3' },
  'routes/settings/household/recipes/$id/index.tsx': { name: 2, task: 'D.3' },
  'routes/settings/household/recipes/$id/items.tsx': { name: 2, task: 'D.4' },
  'routes/settings/household/recipes/index.tsx': { name: 2, task: 'D.4' },
  'routes/settings/household/shelves/$shelfId.tsx': { name: 1, task: 'D.3' },
  'routes/settings/household/shelves/$shelfId/filters.tsx': {
    name: 6,
    task: 'D.3, D.4',
  },
  'routes/settings/household/shelves/$shelfId/index.tsx': {
    name: 3,
    task: 'D.3, D.5',
  },
  'routes/settings/household/shelves/$shelfId/items.tsx': {
    name: 2,
    task: 'D.4',
  },
  'routes/settings/household/shelves/index.tsx': { name: 6, task: 'D.3, D.5' },
  'routes/settings/household/tags/$id.tsx': { name: 1, task: 'D.3' },
  'routes/settings/household/tags/$id/index.tsx': { name: 3, task: 'D.3, D.5' },
  'routes/settings/household/tags/$id/items.tsx': { name: 2, task: 'D.4' },
  'routes/settings/household/tags/index.tsx': {
    name: 12,
    task: 'D.3, D.4, D.5',
  },
  'routes/settings/household/vendors/$id.tsx': { name: 1, task: 'D.3' },
  'routes/settings/household/vendors/$id/index.tsx': { name: 2, task: 'D.3' },
  'routes/settings/household/vendors/$id/items.tsx': { name: 2, task: 'D.4' },
  'routes/settings/household/vendors/index.tsx': { name: 2, task: 'D.4' },
  'routes/shopping/$vendorId.tsx': { name: 5, unit: 1, task: 'D.3, D.4, D.5' },
  'routes/shopping/index.tsx': { name: 3, task: 'D.3, D.4' },
}

function sourceFiles(): string[] {
  const entries = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  return entries
    .map((entry) => entry.split(sep).join('/'))
    .filter((path) => /\.(ts|tsx)$/.test(path))
    .filter((path) => !/\.(test|stories)\.(ts|tsx)$/.test(path))
    .filter((path) => !path.startsWith('generated/'))
    .filter((path) => !path.startsWith('test/'))
    .filter((path) => path !== 'routeTree.gen.ts')
}

/**
 * The file's text with comments and string text replaced by spaces. Line
 * breaks stay, so line numbers do not move. The `${…}` parts of a template
 * string stay code. A quote string ends at a line break, so an apostrophe in
 * JSX text blanks at most the rest of its line.
 */
function codeOnly(text: string): string {
  let out = ''
  let mode: 'code' | 'line' | 'block' | 'single' | 'double' | 'template' =
    'code'
  let depth = 0
  // The brace depth at each open `${`, so its `}` returns to the template.
  const templates: number[] = []
  const blank = (c: string) => (c === '\n' ? '\n' : ' ')
  let i = 0
  while (i < text.length) {
    const c = text.charAt(i)
    const next = text.charAt(i + 1)
    if (mode === 'code') {
      if (c === '/' && next === '/') {
        mode = 'line'
        out += '  '
        i += 2
        continue
      }
      if (c === '/' && next === '*') {
        mode = 'block'
        out += '  '
        i += 2
        continue
      }
      if (c === "'") mode = 'single'
      else if (c === '"') mode = 'double'
      else if (c === '`') mode = 'template'
      else if (c === '{') depth++
      else if (c === '}') {
        if (templates.length > 0 && templates[templates.length - 1] === depth) {
          templates.pop()
          mode = 'template'
        } else depth--
      }
      out += c
      i++
      continue
    }
    if (mode === 'line') {
      if (c === '\n') mode = 'code'
      out += blank(c)
      i++
      continue
    }
    if (mode === 'block') {
      if (c === '*' && next === '/') {
        mode = 'code'
        out += '  '
        i += 2
        continue
      }
      out += blank(c)
      i++
      continue
    }
    if (c === '\\') {
      out += ` ${blank(next)}`
      i += 2
      continue
    }
    if (mode === 'template') {
      if (c === '`') {
        mode = 'code'
        out += c
      } else if (c === '$' && next === '{') {
        templates.push(depth)
        mode = 'code'
        out += '${'
        i += 2
        continue
      } else out += blank(c)
      i++
      continue
    }
    // A quote string.
    const quote = mode === 'single' ? "'" : '"'
    if (c === quote || c === '\n') {
      mode = 'code'
      out += c
    } else out += ' '
    i++
  }
  return out
}

// `.name`, `?.name`, `.packageUnit`, `.measurementUnit`. Not `.names`, and
// not a spread like `...name`.
const READ = /(?<!\.)\.(name|packageUnit|measurementUnit)\b/g

/** Every read in a file's text, with its 1-based line number. */
function findReads(text: string): { line: number; kind: Kind }[] {
  const reads: { line: number; kind: Kind }[] = []
  codeOnly(text)
    .split('\n')
    .forEach((line, index) => {
      for (const match of line.matchAll(READ)) {
        reads.push({
          line: index + 1,
          kind: match[1] === 'name' ? 'name' : 'unit',
        })
      }
    })
  return reads
}

function allowed(path: string, kind: Kind): number {
  return (NOT_CATALOG[path]?.[kind] ?? 0) + (NOT_MOVED_YET[path]?.[kind] ?? 0)
}

/** One line per file whose reads do not match its list entries. */
function mismatches(): string[] {
  const problems: string[] = []
  for (const path of sourceFiles()) {
    if (path in HELPER_FILES) continue
    const reads = findReads(readFileSync(join(SRC, path), 'utf8'))
    for (const kind of ['name', 'unit'] as const) {
      const found = reads.filter((read) => read.kind === kind)
      const limit = allowed(path, kind)
      if (found.length === limit) continue
      const what = kind === 'name' ? '`.name`' : 'unit'
      const lines = found.map((read) => `${path}:${read.line}`).join(', ')
      problems.push(
        found.length > limit
          ? `${path}: ${found.length} ${what} reads, the lists allow ${limit}. ` +
              `Use displayName / useUnitName, or add the read to NOT_CATALOG ` +
              `with a reason. Reads: ${lines}`
          : `${path}: ${found.length} ${what} reads, the lists allow ${limit}. ` +
              `Lower its NOT_MOVED_YET or NOT_CATALOG entry (delete the ` +
              `entry when it reaches 0). Reads: ${lines || 'none'}`,
      )
    }
  }
  return problems
}

// The test inputs below write a template placeholder as `#{…}`, so Biome does
// not read them as a mistake (`noTemplateCurlyInString`).
function placeholders(text: string): string {
  return text.split('#{').join(['$', '{'].join(''))
}

describe('catalog name reads guard (D11)', () => {
  it('reads the source files', () => {
    // A broken walk would find nothing and pass every test below.
    const files = sourceFiles()
    expect(files.length).toBeGreaterThan(300)
    expect(files).toContain('components/item/ItemCard/ItemCard.tsx')
    expect(files).not.toContain('test/cloudFixtures.ts')
  })

  it('finds a read in code and in the code part of a template string', () => {
    const text = [
      'const a = item.name',
      'const b = tag?.name ?? vendor.packageUnit',
      'const c = `Add #{item.measurementUnit} "#{recipe.name}"`',
      'const d = { x: `#{`#{shelf.name}`}` }',
    ].join('\n')
    expect(findReads(placeholders(text))).toEqual([
      { line: 1, kind: 'name' },
      { line: 2, kind: 'name' },
      { line: 2, kind: 'unit' },
      { line: 3, kind: 'unit' },
      { line: 3, kind: 'name' },
      { line: 4, kind: 'name' },
    ])
  })

  it('skips comments, string text, `.names` and a spread', () => {
    const text = [
      "t('settings.household.name.label')",
      'const a = "item.name"',
      'const b = `item.name #{x}`',
      '// item.name',
      '/* item.name',
      '   vendor.name */',
      'const c = item.names',
      'const d = { ...name }',
      "<p>Don't stop</p> // tag.name",
      'const e = item.nameX',
    ].join('\n')
    expect(findReads(placeholders(text))).toEqual([])
  })

  it('the code after a template string is still code', () => {
    expect(findReads(placeholders('const a = `x #{y}` + item.name'))).toEqual([
      { line: 1, kind: 'name' },
    ])
  })

  it('every list entry names a source file once, with a count above 0', () => {
    const files = new Set(sourceFiles())
    const lists = [
      Object.keys(HELPER_FILES),
      Object.keys(NOT_CATALOG),
      Object.keys(NOT_MOVED_YET),
    ]
    for (const path of lists.flat()) expect(files).toContain(path)
    for (const path of Object.keys(HELPER_FILES)) {
      expect(NOT_CATALOG).not.toHaveProperty([path])
      expect(NOT_MOVED_YET).not.toHaveProperty([path])
    }
    for (const [path, entry] of [
      ...Object.entries(NOT_CATALOG),
      ...Object.entries(NOT_MOVED_YET),
    ]) {
      expect((entry.name ?? 0) + (entry.unit ?? 0), path).toBeGreaterThan(0)
    }
  })

  it('no file reads a catalog name or unit outside the lists', () => {
    expect(mismatches()).toEqual([])
  })
})
