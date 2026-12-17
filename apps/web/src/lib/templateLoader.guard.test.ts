// The guard that keeps the template out of the main bundle (catalog
// templates plan PR T1a, task T1a.3; trap "The template must not grow the
// main bundle").
//
// The app bundles every statically imported module into one main chunk.
// `lib/templateLoader.ts` loads the template with `import()`, so it gets its
// own chunk, but ONE static import of `@/data/template` (or of a data file
// inside it) anywhere in app code puts it back in the main chunk, and no
// other test would notice.
//
// This test reads every app source file (not tests, not stories: they are
// not in the app bundle) and fails on a static import of a template data
// module. Allowed:
// - `import type …`: erased from the bundle (`verbatimModuleSyntax`);
// - `@/data/template/tags`, `/types` and `/tagIcons`: small, on purpose;
// - `@/data/templateNutrientsVersion`: one hash string, so the app can tell
//   at start that the template nutrients did not change, with no load;
// - the files inside `data/template/` themselves.
// What it cannot see: an import through another path alias or a re-export
// in a third module. A code review is still needed.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..')

const ALLOWED = new Set([
  '@/data/template/tags',
  '@/data/template/types',
  '@/data/template/tagIcons',
  '@/data/templateNutrientsVersion',
])

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(path)
    if (!/\.tsx?$/.test(entry.name)) return []
    if (/\.(test|stories)\.tsx?$/.test(entry.name)) return []
    return [path]
  })
}

// `import … from '…'` and `export … from '…'`, over several lines
const STATIC = /^(import|export)\s+(type\s+)?[^;'"]*?\sfrom\s+'([^']+)'/gms

function staticTemplateImports(text: string): string[] {
  const found: string[] = []
  for (const match of text.matchAll(STATIC)) {
    const [, , typeOnly, path] = match
    if (typeOnly || path === undefined) continue
    if (!path.startsWith('@/data/template')) continue
    if (ALLOWED.has(path)) continue
    found.push(path)
  }
  return found
}

describe('the template stays out of the main bundle', () => {
  it('finds a static import, and not a type import or the tags', () => {
    expect(
      staticTemplateImports(
        [
          "import { templateItems } from '@/data/template'",
          'import {',
          '  templateVendors,',
          "} from '@/data/template/vendors'",
          "import type { TemplateItem } from '@/data/template'",
          "import { templateTags } from '@/data/template/tags'",
        ].join('\n'),
      ),
    ).toEqual(['@/data/template', '@/data/template/vendors'])
  })

  it('has no static import of the template data in app code', () => {
    const offenders = sourceFiles(SRC)
      .filter((path) => !path.includes(`${sep}data${sep}template${sep}`))
      .flatMap((path) =>
        staticTemplateImports(readFileSync(path, 'utf8')).map(
          (imported) => `${relative(SRC, path)} imports ${imported}`,
        ),
      )
    expect(offenders).toEqual([])
  })
})
