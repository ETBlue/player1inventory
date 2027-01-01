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
