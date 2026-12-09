// An icon inside an actionable element (a button, a toggle badge, a
// <summary>, a nav link, an expand/collapse heading) shows at ONE level,
// `--opacity-icon-actionable` (owner rule 2026-12-10; design guide *Tokens ›
// Colors*, *Element opacity*; `design-tokens/CLAUDE.md`). It is set in two
// places only: the `Button` variants (so a link styled as a button gets it)
// and a base rule in `index.css` (every other button-like element).
//
// jsdom computes no Tailwind style, so, like `colorTokens.guard.test.ts`,
// this test reads the source text. A raw `opacity-75` on an icon is already
// caught there (no opacity numbers in a component).
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { buttonVariants } from '@/components/ui/button'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')
const read = (path: string) => readFileSync(join(SRC, path), 'utf8')

// The base rule's selector, without spaces, so a reformat does not matter
function baseRule(): string {
  const css = read('index.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const match = css.match(/@layer base\s*\{([\s\S]*?\{[^}]*\})\s*\}/)
  return (match?.[1] ?? '').replace(/\s+/g, '')
}

describe('icon opacity in actionable elements', () => {
  it('the token is 90%', () => {
    expect(read('design-tokens/theme.css')).toMatch(
      /--opacity-icon-actionable:\s*90%;/,
    )
  })

  it('every Button icon uses the token, also a link styled as a button', () => {
    expect(buttonVariants()).toContain('[&_svg]:opacity-icon-actionable')
  })

  it('the base rule gives every other actionable element the token', () => {
    const rule = baseRule()
    expect(rule).toContain('opacity:var(--opacity-icon-actionable)')
    // The elements it covers
    expect(rule).toContain('button:not(')
    expect(rule).toContain("[role='button'][aria-pressed]")
    expect(rule).toContain('summary')
    expect(rule).toContain('nava')
    // A checkbox, radio or switch mark is the control's state, not an icon
    expect(rule).toContain("[role='checkbox']")
    expect(rule).toContain("[role='radio']")
    expect(rule).toContain("[role='switch']")
    // Weak on purpose: `:where()` keeps a class on the icon stronger
    expect(rule).toMatch(/^:where\(/)
  })

  it('no component sets the token by hand: the two places above do it', () => {
    const files = readdirSync(SRC, { recursive: true, encoding: 'utf8' })
      .map((entry) => entry.split(sep).join('/'))
      .filter((path) => /\.(ts|tsx)$/.test(path))
      .filter((path) => !/\.(test|stories)\.(ts|tsx)$/.test(path))
      .filter((path) => !path.startsWith('generated/'))
    expect(files.length).toBeGreaterThan(300)
    const users = files.filter((path) =>
      read(path).includes('opacity-icon-actionable'),
    )
    expect(users).toEqual(['components/ui/button.tsx'])
  })
})
