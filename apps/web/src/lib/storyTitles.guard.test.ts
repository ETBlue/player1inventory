// The Storybook sidebar has one rule per level (owner decision 2027-01-01,
// "option A"; full text: docs/global/code-reference/components-storybook-sidebar.md).
//
// - Level 1 is what kind of thing it is: `Foundations`, `UI Library`,
//   `Components`, `Pages`.
// - Under `Components`, level 2 is which data the component shows, never
//   which screen it is on (`COMPONENT_GROUPS`).
//
// This test reads the meta `title` of every `*.stories.tsx` under
// `apps/web/src`. A story arg can also be called `title` (for example a link
// title in `LinkSuggestionLine.stories.tsx`), so it reads only the `title`
// key at the top level of the meta object (`const meta = {` or
// `export default {`), not the first `title:` in the file.
//
// - Each folder in `apps/web/src/components/` holds one group
//   (`FOLDER_GROUPS`), so a component's folder and its sidebar group agree.
//
// The order of the groups in the sidebar lives in `.storybook/preview.tsx`
// (`storySort`). Keep both lists the same when you add a group.
import { execSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

const TOP_LEVELS = ['Foundations', 'UI Library', 'Components', 'Pages']

const COMPONENT_GROUPS = [
  'App Shell',
  'Shared',
  'Account & Data',
  'Household',
  'Location',
  'Item',
  'Tag',
  'Vendor',
  'Recipe',
  'Shelf',
  'Cart',
  'Notes',
  'Reference',
  'Template',
  'Names & Suggestions',
]

// Each folder in `apps/web/src/components/` and the one sidebar place its
// stories go. `ui` is the UI Library; every other folder is one Components
// group. A new folder needs a row here.
const FOLDER_GROUPS: Record<string, string> = {
  ui: 'UI Library',
  'app-shell': 'Components/App Shell',
  shared: 'Components/Shared',
  account: 'Components/Account & Data',
  household: 'Components/Household',
  location: 'Components/Location',
  item: 'Components/Item',
  tag: 'Components/Tag',
  vendor: 'Components/Vendor',
  recipe: 'Components/Recipe',
  shelf: 'Components/Shelf',
  cart: 'Components/Cart',
  notes: 'Components/Notes',
  reference: 'Components/Reference',
  template: 'Components/Template',
  names: 'Components/Names & Suggestions',
}

/**
 * What is wrong with the folder of a story file, or `null`. `path` is
 * relative to `apps/web/src`, with `/`. Only files in `components/` are read.
 */
function folderProblem(path: string, title: string | null): string | null {
  const m = /^components\/([^/]+)\//.exec(path)
  if (!m || title === null) return null
  const folder = m[1] ?? ''
  const place = FOLDER_GROUPS[folder]
  if (!place) return `folder "components/${folder}" has no row in FOLDER_GROUPS`
  if (!title.startsWith(`${place}/`))
    return `title "${title}" is not under "${place}", the place of folder "components/${folder}"`
  return null
}

function storyFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.worktrees') continue
    const path = join(dir, entry.name)
    if (entry.isDirectory()) out.push(...storyFiles(path))
    else if (entry.name.endsWith('.stories.tsx')) out.push(path)
  }
  return out
}

/**
 * The `title` at depth 1 of the meta object, or `null`. It walks the
 * characters from the meta's `{`, counts braces, brackets and parentheses,
 * and skips comments, string and template literals, so a `title` inside `args` or a
 * nested object is not read.
 */
function metaTitle(src: string): string | null {
  const open = /(?:const\s+meta\b[^=]*=\s*\{|export\s+default\s+\{)/.exec(src)
  if (!open) return null
  let depth = 0
  for (let i = open.index + open[0].length - 1; i < src.length; i++) {
    const ch = src.charAt(i)
    if (ch === '/' && src.charAt(i + 1) === '/') {
      const end = src.indexOf('\n', i)
      if (end < 0) return null
      i = end
      continue
    }
    if (ch === '/' && src.charAt(i + 1) === '*') {
      const end = src.indexOf('*/', i + 2)
      if (end < 0) return null
      i = end + 1
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const end = src.indexOf(ch, i + 1)
      if (end < 0) return null
      i = end
      continue
    }
    if (ch === '{' || ch === '[' || ch === '(') depth++
    else if (ch === '}' || ch === ']' || ch === ')') {
      depth--
      if (depth === 0) return null
    } else if (depth === 1) {
      const m = /^title\s*:\s*(['"`])([^'"`]*)\1/.exec(src.slice(i))
      if (m && /[\s,{]/.test(src.charAt(i - 1))) return m[2] ?? null
    }
  }
  return null
}

/** What is wrong with a title, or `null` when it fits the tree. */
function titleProblem(title: string | null): string | null {
  if (title === null) return 'no meta title found'
  const [top, group, name] = title.split('/')
  if (!top || !TOP_LEVELS.includes(top))
    return `level 1 "${top}" is not one of ${TOP_LEVELS.join(', ')}`
  if (top === 'Components') {
    if (!group || !COMPONENT_GROUPS.includes(group))
      return `Components group "${group}" is not one of ${COMPONENT_GROUPS.join(', ')}`
    if (!name)
      return 'a Components title needs a component name after the group'
  }
  return null
}

// Storybook builds a story id from the title and the export name:
// `sanitize(title)--sanitize(startCase(exportName))` (`toId` and
// `storyNameFromExport` in `storybook/internal/csf`). These two copy that
// rule, so a link to a story can be checked without a Storybook build.
function sanitize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

function storyNameFromExport(name: string): string {
  return (name.match(/[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+/g) ?? []).join(' ')
}

/** Every story id (and `--docs` id, for a file with autodocs) in the stories. */
function storyIds(files: string[]): Set<string> {
  const ids = new Set<string>()
  for (const file of files) {
    const src = readFileSync(file, 'utf8')
    const title = metaTitle(src)
    if (!title) continue
    const kind = sanitize(title)
    for (const m of src.matchAll(/^export const (\w+)/gm)) {
      ids.add(`${kind}--${sanitize(storyNameFromExport(m[1] ?? ''))}`)
    }
    if (src.includes("'autodocs'")) ids.add(`${kind}--docs`)
  }
  return ids
}

// The repo root, from `apps/web/src/lib/`.
const ROOT = join(SRC, '..', '..', '..')

/** Every `?path=/story/<id>` or `?path=/docs/<id>` link in the tracked docs. */
function storybookLinks(): { file: string; id: string }[] {
  const files = execSync('git ls-files -- "*.md" "*.mdx" "*.astro" "*.mjs"', {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    .filter((f) => f && !f.startsWith('.worktrees/'))
  return files.flatMap((file) =>
    [
      ...readFileSync(join(ROOT, file), 'utf8').matchAll(
        /\?path=\/(?:story|docs)\/([a-z0-9-]+--[a-z0-9-]+)/g,
      ),
    ].map((m) => ({ file, id: m[1] ?? '' })),
  )
}

describe('Storybook story titles', () => {
  const files = storyFiles(SRC)

  it('finds the story files', () => {
    // A broken walk would find nothing and pass every check below.
    expect(files.length).toBeGreaterThan(200)
  })

  it('every story title fits the sidebar tree', () => {
    const problems = files.flatMap((file) => {
      const problem = titleProblem(metaTitle(readFileSync(file, 'utf8')))
      return problem
        ? [`${relative(SRC, file).split(sep).join('/')}: ${problem}`]
        : []
    })
    expect(problems).toEqual([])
  })

  it("every component's folder matches its sidebar group", () => {
    const problems = files.flatMap((file) => {
      const path = relative(SRC, file).split(sep).join('/')
      const problem = folderProblem(path, metaTitle(readFileSync(file, 'utf8')))
      return problem ? [`${path}: ${problem}`] : []
    })
    expect(problems).toEqual([])
  })

  it('has one folder for each Components group, and no other', () => {
    const folders = readdirSync(join(SRC, 'components'), {
      withFileTypes: true,
    })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    expect(folders).toEqual(Object.keys(FOLDER_GROUPS).sort())
    const groups = Object.values(FOLDER_GROUPS)
      .filter((place) => place.startsWith('Components/'))
      .map((place) => place.slice('Components/'.length))
    expect(groups.sort()).toEqual([...COMPONENT_GROUPS].sort())
  })

  it('reads the folder of a story, not only its title', () => {
    expect(
      folderProblem('components/cart/X/X.stories.tsx', 'Components/Cart/X'),
    ).toBeNull()
    expect(
      folderProblem('components/cart/X/X.stories.tsx', 'Components/Notes/X'),
    ).not.toBeNull()
    expect(
      folderProblem('components/cartx/X/X.stories.tsx', 'Components/Cart/X'),
    ).not.toBeNull()
    expect(folderProblem('routes/index.stories.tsx', 'Pages/Pantry')).toBeNull()
  })

  it('every Storybook link in the docs points to a story that exists', () => {
    // A story id comes from the title, so renaming a title breaks every
    // link to it (the design guide links to the UI Library stories).
    const ids = storyIds(files)
    const links = storybookLinks()
    expect(links.length).toBeGreaterThan(0)
    const broken = links.filter((link) => !ids.has(link.id))
    expect(broken).toEqual([])
  })

  it('builds story ids the way Storybook does', () => {
    expect(sanitize('Components/Names & Suggestions/LinkSuggestionLine')).toBe(
      'components-names-suggestions-linksuggestionline',
    )
    expect(sanitize(storyNameFromExport('WithIconLoading'))).toBe(
      'with-icon-loading',
    )
    expect(sanitize(storyNameFromExport('Step2Done'))).toBe('step-2-done')
  })

  it('reads the meta title, not a story arg called title', () => {
    const src = [
      "const link = { title: 'Online shop' }",
      'const meta = {',
      '  component: X,',
      "  // the person's title is not read",
      "  args: { title: 'Arg title', nested: { title: 'Deep' } },",
      "  title: 'Components/Cart/Thing',",
      '} satisfies Meta<typeof X>',
    ].join('\n')
    expect(metaTitle(src)).toBe('Components/Cart/Thing')
    expect(titleProblem('Settings/LinkSuggestionLine')).not.toBeNull()
    expect(titleProblem('Components/Settings/ThemeCard')).not.toBeNull()
    expect(titleProblem('Components/Cart')).not.toBeNull()
    expect(titleProblem('Pages/Settings/Home')).toBeNull()
  })
})
