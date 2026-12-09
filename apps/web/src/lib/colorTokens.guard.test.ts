// Colours come from the design tokens only (owner rule 2026-12-09; design
// guide *Tokens › Colors*, *Always use design tokens*;
// `design-tokens/CLAUDE.md`). A component never customises a colour:
//
// - no raw colour value: `#1a2b3c`, `rgb(…)`, `hsl(…)`, `oklch(…)`,
// - no Tailwind palette colour: `bg-gray-500`, `text-yellow-800`, `bg-white`,
// - no one-off opacity on a colour: `bg-overlay/50`, `bg-background-surface/50`.
//   A see-through colour is a token with its alpha built in (`--overlay`).
//
// jsdom computes no style, so this test reads the source text, like
// `pageHeightRule.test.ts`. It walks `apps/web/src` and skips tests, stories,
// `generated/`, `test/` and `design-tokens/` (where the values live).
//
// What it cannot see: a colour built in a template string from parts, a
// colour in a `style={{ … }}` object read from a variable, and element
// opacity (`opacity-50`), which is not a colour (see the audit doc,
// `docs/global/ui-polish/2026-12-09-colour-tokens-audit.md`).
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

// Known breaks, each with the reason it stays. An entry that is no longer
// in the source fails too, so this list cannot rot.
const ALLOWED: Record<string, { matches: string[]; reason: string }> = {
  'routes/cooking.tsx': {
    matches: ['bg-yellow-100', 'bg-yellow-800'],
    reason:
      'the search match <mark>: no highlight token yet (audit doc, gap 1: proposed --highlight-background)',
  },
  'routes/shopping/$vendorId.tsx': {
    matches: ['bg-background-surface/50'],
    reason:
      'the veil over the cart while checkout reads it again: no veil token yet (audit doc, gap 2: proposed --veil)',
  },
}

const PALETTE =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose'
const UTILITY =
  'bg|text|border(?:-[trblxy])?|ring|ring-offset|fill|stroke|outline|shadow|decoration|divide|placeholder|accent|caret|from|via|to'

const RULES: RegExp[] = [
  // A Tailwind palette colour, or black / white: `bg-gray-500`, `text-white`
  new RegExp(
    `(?<![\\w-])(?:[a-z-]+:)*(?:${UTILITY})-(?:(?:${PALETTE})-\\d{2,3}|black|white)(?![\\w-])`,
    'g',
  ),
  // An opacity modifier on a colour utility: `bg-overlay/50`
  new RegExp(
    `(?<![\\w-])(?:[a-z-]+:)*(?:${UTILITY})-[a-z][a-z0-9-]*/\\d+(?![\\w-])`,
    'g',
  ),
  // An arbitrary colour value: `bg-[#fff]`, `text-[rgb(0,0,0)]`
  new RegExp(
    `(?<![\\w-])(?:${UTILITY})-\\[(?:#|rgb|hsl|oklch|color)[^\\]]*\\]`,
    'g',
  ),
  // A raw colour value anywhere (a style object, a CSS file)
  /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{8}\b|\b(?:rgba?|hsla?|oklch)\(/g,
]

function sourceFiles(): string[] {
  const entries = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
  return entries
    .map((entry) => entry.split(sep).join('/'))
    .filter((path) => /\.(ts|tsx|css)$/.test(path))
    .filter((path) => !/\.(test|stories)\.(ts|tsx)$/.test(path))
    .filter((path) => !path.startsWith('generated/'))
    .filter((path) => !path.startsWith('test/'))
    .filter((path) => !path.startsWith('design-tokens/'))
    .filter((path) => path !== 'routeTree.gen.ts')
}

// Comments may name a colour (an axe measurement, a history note); only code
// counts. Block comments (`/* */`, JSX `{/* */}`) and line comments go.
function withoutComments(text: string): string {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .split('\n')
    .map((line) => (/^\s*\/\//.test(line) ? '' : line))
    .join('\n')
}

function findColours(source: string): string[] {
  const text = withoutComments(source)
  const found: string[] = []
  for (const rule of RULES) {
    for (const match of text.matchAll(rule)) {
      // A variant prefix (`dark:`) is not part of the colour
      found.push(match[0].replace(/^(?:[a-z-]+:)+/, ''))
    }
  }
  return found
}

describe('colour token rule', () => {
  it('reads the source files', () => {
    // A broken walk would find nothing and pass the test below
    const files = sourceFiles()
    expect(files.length).toBeGreaterThan(300)
    expect(files).toContain('components/ui/dialog.tsx')
    expect(files).toContain('index.css')
  })

  it('finds a customised colour when one is there', () => {
    // A rule that matches nothing would pass every file
    expect(findColours('className="bg-gray-500 dark:text-white"')).toEqual([
      'bg-gray-500',
      'text-white',
    ])
    expect(findColours('className="bg-overlay/50"')).toEqual(['bg-overlay/50'])
    expect(findColours("style={{ color: '#1a2b3c' }}")).toEqual(['#1a2b3c'])
    expect(findColours('className="border-[#ccc]"')).toEqual(['border-[#ccc]'])
    // Not colours: element opacity, transparent, an issue number, a size
    expect(
      findColours(
        'className="opacity-50 bg-transparent text-current text-[10px] w-1/2" // #405',
      ),
    ).toEqual([])
  })

  it('no component customises a colour: it uses a design token', () => {
    const breaks: string[] = []
    for (const path of sourceFiles()) {
      const allowed = ALLOWED[path]?.matches ?? []
      for (const colour of findColours(readFileSync(join(SRC, path), 'utf8'))) {
        if (!allowed.includes(colour)) breaks.push(`${path}: ${colour}`)
      }
    }
    expect(breaks, 'use a token from design-tokens/theme.css').toEqual([])
  })

  it('every allowed break is still in the source', () => {
    const gone: string[] = []
    for (const [path, { matches }] of Object.entries(ALLOWED)) {
      const found = findColours(readFileSync(join(SRC, path), 'utf8'))
      for (const colour of matches) {
        if (!found.includes(colour)) gone.push(`${path}: ${colour}`)
      }
    }
    expect(gone, 'remove these from ALLOWED').toEqual([])
  })
})
