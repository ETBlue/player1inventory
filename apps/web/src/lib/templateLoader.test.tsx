import { act, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

// The template loader (catalog templates plan PR T1a, task T1a.3). The test
// setup loads the template before every file (`src/test/setup.ts`), so each
// test here takes a FRESH copy of the modules, with nothing loaded yet.
async function freshModules() {
  vi.resetModules()
  const loader = await import('./templateLoader')
  const suggestions = await import('./templateSuggestions')
  return { ...loader, ...suggestions }
}

describe('loadTemplate', () => {
  it('loads the template once and gives the same one every time', async () => {
    const { loadTemplate, loadedTemplate } = await freshModules()
    expect(loadedTemplate()).toBeUndefined()

    const [first, second] = await Promise.all([loadTemplate(), loadTemplate()])

    expect(first).toBe(second)
    expect(loadedTemplate()).toBe(first)
    expect(first.templateItems.length).toBeGreaterThan(0)
  })
})

describe('useTemplate', () => {
  it('renders without the template first, then again with it', async () => {
    const { useTemplate } = await freshModules()
    function Probe() {
      const template = useTemplate()
      return (
        <p>{template ? `${template.templateItems.length} items` : 'loading'}</p>
      )
    }

    render(<Probe />)

    // Given nothing is loaded, the first render has no template
    expect(screen.getByText('loading')).toBeInTheDocument()
    // Then the hook starts the load and renders again when it is in
    expect(await screen.findByText(/^\d+ items$/)).toBeInTheDocument()
  })
})

describe('suggest before and after the load', () => {
  it('gives item and store rows only once the template is loaded', async () => {
    const { suggest, loadTemplate } = await freshModules()

    // Tags are in the main bundle: they are there at once
    expect(suggest('tag', 'Drinks').map((e) => e.key)).toContain('drinks')
    expect(suggest('item', 'Milk')).toEqual([])
    expect(suggest('vendor', 'Costco')).toEqual([])

    await act(async () => {
      await loadTemplate()
    })

    expect(suggest('item', 'Milk').map((e) => e.key)).toContain('milk')
    expect(suggest('vendor', 'Costco').map((e) => e.key)).toEqual(['costco'])
  })
})
