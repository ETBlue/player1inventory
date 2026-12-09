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
// Element opacity follows the same rule (owner rule 2026-12-09, the
// follow-up PR after #577): `opacity-disabled`, `opacity-muted` and
// `opacity-dragging` come from the `--opacity-*` tokens; never a number
// such as `opacity-50`. `opacity-0` and `opacity-100` are allowed: they
// show or hide a thing, they choose no level.
//
// What it cannot see: a colour built in a template string from parts, and a
// colour in a `style={{ … }}` object read from a variable. The audit:
// `docs/global/ui-polish/2026-12-09-colour-tokens-audit.md`.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

// Known breaks, each with the reason it stays. An entry that is no longer
// in the source fails too, so this list cannot rot.
const ALLOWED: Record<string, { matches: string[]; reason: string }> = {}

// Element opacities with no token yet, each with its reason (the audit doc,
// *Element opacity*). The same "still in the source" check runs on them.
const OPACITY_ALLOWED: Record<string, { matches: string[]; reason: string }> = {
  'components/ui/button.tsx': {
    matches: ['opacity-90'],
    reason:
      'a button at rest: the known contrast defect, with its own fix plan (e2e/helpers/axe.ts, REMOVAL CONDITION)',
  },
  'components/ui/dialog.tsx': {
    matches: ['opacity-75'],
    reason: 'the close icon at rest: an icon level, no token yet',
  },
  'components/ui/dropdown-menu.tsx': {
    matches: ['opacity-60'],
    reason: 'the shortcut text of a menu item: an icon level, no token yet',
  },
  'components/ui/select.tsx': {
    matches: ['opacity-50'],
    reason: 'the chevron of a select at rest (not disabled): an icon level',
  },
  'components/ui/label.tsx': {
    matches: ['peer-disabled:opacity-70'],
    reason:
      'a label next to a disabled control: 0.7, not the 0.5 of opacity-disabled; it needs a visual check before it moves',
  },
  'components/shared/EntitySwitcher/EntitySwitcher.tsx': {
    matches: ['opacity-70'],
    reason: 'a chevron icon: an icon level, no token yet',
  },
  'components/shared/LocationSwitcher/LocationSwitcher.tsx': {
    matches: ['opacity-70'],
    reason: 'a chevron icon: an icon level, no token yet',
  },
  'components/household/HouseholdSwitcher/HouseholdSwitcher.tsx': {
    matches: ['opacity-70'],
    reason: 'a chevron icon: an icon level, no token yet',
  },
  'routes/cooking.tsx': {
    matches: ['opacity-50'],
    reason:
      'an item of an open recipe that is not stocked: 0.5, not the 0.8 of opacity-muted on the recipe card; it needs an owner decision',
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

// Element opacity as a number, with its variant prefix kept, so an allowed
// `opacity-50` (an icon) cannot hide a `disabled:opacity-50` in the same
// file. `opacity-0` and `opacity-100` show or hide; they are not a level.
const OPACITY_NUMBER =
  /(?<![\w\]:-])((?:[\w-]*(?:\[[^\]]*\])?:)*)opacity-(\d+)(?![\w-])/g

function findOpacities(source: string): string[] {
  const text = withoutComments(source)
  const found: string[] = []
  for (const match of text.matchAll(OPACITY_NUMBER)) {
    if (match[2] !== '0' && match[2] !== '100') found.push(match[0])
  }
  return found
}

// The Tailwind `dark:` variant. The app has no `@custom-variant dark`, so
// `dark:` follows the OS colour scheme, NOT the app's `.dark` theme: a
// person who picks Dark in the app on a light OS never sees it (measured
// 2026-12-09: Cooking's old `dark:bg-yellow-800` showed the light yellow in
// the app's dark mode). A token has its own dark value; use that.
const DARK_VARIANT = /(?<![\w-])dark:[\w[\]-]+/g

function findDarkVariants(source: string): string[] {
  return [...withoutComments(source).matchAll(DARK_VARIANT)].map((m) => m[0])
}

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

  it('finds an element opacity number when one is there', () => {
    // A rule that matches nothing would pass every file
    expect(
      findOpacities(
        'className="opacity-80 disabled:opacity-50 data-[disabled]:opacity-50"',
      ),
    ).toEqual([
      'opacity-80',
      'disabled:opacity-50',
      'data-[disabled]:opacity-50',
    ])
    // Tokens, show and hide, and the transition utility are not numbers
    expect(
      findOpacities(
        'className="opacity-disabled opacity-muted opacity-0 opacity-100 transition-opacity"',
      ),
    ).toEqual([])
  })

  it('no component picks its own opacity: it uses an --opacity-* token', () => {
    const breaks: string[] = []
    for (const path of sourceFiles()) {
      const allowed = OPACITY_ALLOWED[path]?.matches ?? []
      for (const level of findOpacities(
        readFileSync(join(SRC, path), 'utf8'),
      )) {
        if (!allowed.includes(level)) breaks.push(`${path}: ${level}`)
      }
    }
    expect(
      breaks,
      'use opacity-disabled, opacity-muted or opacity-dragging',
    ).toEqual([])
  })

  it('finds a dark: variant when one is there', () => {
    expect(findDarkVariants('className="bg-overlay dark:bg-gray-800"')).toEqual(
      ['dark:bg-gray-800'],
    )
    // The words in a sentence or a CSS selector are not the variant
    expect(findDarkVariants("const s = '.dark .x'; // dark: not here")).toEqual(
      [],
    )
  })

  it('no component uses the dark: variant: a token carries its dark value', () => {
    const breaks: string[] = []
    for (const path of sourceFiles()) {
      for (const used of findDarkVariants(
        readFileSync(join(SRC, path), 'utf8'),
      )) {
        breaks.push(`${path}: ${used}`)
      }
    }
    expect(breaks, 'use a token with a dark value in theme.css').toEqual([])
  })

  it('every allowed opacity is still in the source', () => {
    const gone: string[] = []
    for (const [path, { matches }] of Object.entries(OPACITY_ALLOWED)) {
      const found = findOpacities(readFileSync(join(SRC, path), 'utf8'))
      for (const level of matches) {
        if (!found.includes(level)) gone.push(`${path}: ${level}`)
      }
    }
    expect(gone, 'remove these from OPACITY_ALLOWED').toEqual([])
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
