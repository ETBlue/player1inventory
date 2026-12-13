// Loads the template data on demand (catalog templates design 6.2; plan PR
// T1a, task T1a.3).
//
// The template grows to 400 to 600 items with stores, links and nutrient
// amounts. A static import would put all of it in the main bundle, which
// every page downloads. `loadTemplate()` uses `import()`, so Vite puts the
// template in its own chunk, fetched the first time a reader asks for it.
//
// Readers:
// - `useTemplate()` (below) for a component: it returns `undefined` until
//   the chunk is loaded, then the template, and re-renders once.
// - `await loadTemplate()` in async code (the onboarding writes).
// - `loadedTemplate()` for sync code that may run before the load
//   (`suggest` in `lib/templateSuggestions.ts`: no item or store rows until
//   the template is loaded).
//
// The tags (`data/template/tags.ts`) are NOT loaded here: they are small and
// stay in the main bundle (`lib/applyTemplate.ts`, `lib/templateTagCreate.ts`).
// The one-time name fill reads its own frozen copy
// (`data/catalogNameFillPairs.ts`).
import { useEffect, useSyncExternalStore } from 'react'

export type Template = typeof import('@/data/template')

let loaded: Template | undefined
let pending: Promise<Template> | undefined
const listeners = new Set<() => void>()

/** The template, once loaded. Every call after the first gets the same one. */
export function loadTemplate(): Promise<Template> {
  if (loaded) return Promise.resolve(loaded)
  pending ??= import('@/data/template').then(
    (template) => {
      loaded = template
      for (const listener of listeners) listener()
      return template
    },
    (error: unknown) => {
      // A failed chunk load (offline, a new deploy) may work next time
      pending = undefined
      throw error
    },
  )
  return pending
}

/**
 * Tests only: forget the loaded template, so a test can render the moment
 * before the load. The test setup loads it before every file; a test that
 * calls this loads it again after (`await loadTemplate()`).
 */
export function forgetTemplateForTests(): void {
  loaded = undefined
  pending = undefined
}

/** The template if it is loaded already, else `undefined`. Never loads. */
export function loadedTemplate(): Template | undefined {
  return loaded
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * The template for a component: `undefined` while the chunk loads, then the
 * template. Starts the load on mount. `load: false` never starts the load:
 * it gives the template only once another reader loaded it (plan PR M2c: a
 * recipe or shelf name has no template proposal, so its Info tab does not
 * fetch the chunk).
 */
export function useTemplate(
  options: { load?: boolean } = {},
): Template | undefined {
  const load = options.load !== false
  const template = useSyncExternalStore(subscribe, loadedTemplate)
  useEffect(() => {
    if (load && !template) {
      // A failed load leaves `undefined`; the next mount tries again
      loadTemplate().catch(() => {})
    }
  }, [load, template])
  return template
}
