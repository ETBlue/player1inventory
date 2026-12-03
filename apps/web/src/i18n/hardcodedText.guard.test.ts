// The guard against new English-only text in the web source (2026-12-03).
//
// It parses every web source file (not tests, not stories) with the
// TypeScript compiler and finds two kinds of hard-coded text:
//
// - JSX text with a word in it: `<h1>Shelves</h1>`;
// - a plain string in a prop a person reads or hears:
//   `aria-label="Go back"`, `title="No tags"`, `placeholder="Shelf name"`.
//
// Each one must be a `t()` call instead, or be listed in `ALLOWED` with a
// reason (a brand name, for example). The failure message names the file,
// the line and the text.
//
// What this guard cannot see (a code review is still needed):
// - a string in a JSX expression: `{'Add'}`, `aria-label={'Add'}`,
//   `{x ? 'Add' : 'Remove'}`, or a template string `aria-label={`Add ${n}`}`;
// - a string stored in a variable or an object first, and shown later:
//   `const title = 'Unsorted'`, `{ label: 'Filter' }`;
// - a string passed to a function: `toast('Saved')`;
// - a prop name that is not in `TEXT_PROPS`.
// The inventory of 2026-12-03 used wider scans for those cases; see the
// i18n `CLAUDE.md`, *English-only text*.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

/** Props whose plain string value a person reads or hears. */
const TEXT_PROPS = new Set([
  'aria-label',
  'aria-description',
  'aria-valuetext',
  'title',
  'placeholder',
  'alt',
  'label',
  'description',
  'dialogTitle',
  'dialogDescription',
  'buttonAriaLabel',
  'confirmLabel',
  'trigger',
  'text',
  'name',
])

/** `file:text` pairs that may stay as they are, with the reason. */
const ALLOWED: Record<string, string> = {
  'components/onboarding/OnboardingWelcome/OnboardingWelcome.tsx:GitHub':
    'a brand name',
}

const hasWord = (text: string) => /[A-Za-z]{2,}/.test(text)

function sourceFiles(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'test' || entry.name === 'generated') continue
      out.push(...sourceFiles(path))
    } else if (
      entry.name.endsWith('.tsx') &&
      !/\.(test|stories)\.tsx$/.test(entry.name)
    ) {
      out.push(path)
    }
  }
  return out
}

type Finding = { file: string; line: number; text: string }

function findHardcodedText(file: string, source: string): Finding[] {
  const sf = ts.createSourceFile(
    file,
    source,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  )
  const found: Finding[] = []
  const add = (node: ts.Node, text: string) =>
    found.push({
      file,
      line: sf.getLineAndCharacterOfPosition(node.getStart()).line + 1,
      text,
    })
  const visit = (node: ts.Node) => {
    if (ts.isJsxText(node)) {
      const text = node.getText().replace(/\s+/g, ' ').trim()
      if (hasWord(text)) add(node, text)
    } else if (
      ts.isJsxAttribute(node) &&
      TEXT_PROPS.has(node.name.getText()) &&
      node.initializer &&
      ts.isStringLiteral(node.initializer) &&
      hasWord(node.initializer.text)
    ) {
      add(node, node.initializer.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return found
}

describe('hard-coded English text in the web source', () => {
  const findings = sourceFiles(SRC).flatMap((path) =>
    findHardcodedText(
      relative(SRC, path).split(sep).join('/'),
      readFileSync(path, 'utf8'),
    ),
  )

  it('every JSX text and text prop goes through t(), or is allowed', () => {
    const notAllowed = findings
      .filter((f) => !(`${f.file}:${f.text}` in ALLOWED))
      .map((f) => `${f.file}:${f.line}  ${f.text}`)
    expect(notAllowed, 'use t() for these texts').toEqual([])
  })

  it('every allowed entry is still in the source', () => {
    const present = new Set(findings.map((f) => `${f.file}:${f.text}`))
    const stale = Object.keys(ALLOWED).filter((key) => !present.has(key))
    expect(stale, 'remove these entries from ALLOWED').toEqual([])
  })

  it('finds JSX text and a text prop, and skips a t() call', () => {
    const found = findHardcodedText(
      'probe.tsx',
      `const A = () => (
        <div title="No tags">
          <h1>Shelves</h1>
          <p aria-label={t('common.close')}>{t('common.add')}</p>
          <span>·</span>
        </div>
      )`,
    )
    expect(found.map((f) => f.text)).toEqual(['No tags', 'Shelves'])
  })
})
