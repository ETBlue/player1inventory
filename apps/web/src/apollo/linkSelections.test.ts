import type { DocumentNode } from '@apollo/client'
import { describe, expect, it } from 'vitest'
import * as generated from '@/generated/graphql'

// Every web document that selects `links` must select `{ url kind title }`
// (catalog templates plan PR L2c). A document without `title` reads a cloud
// row with no titles, and the Info tab's Save then sends the list back
// without them: a stored title is lost.
//
// The read tests (`hooks/useItems.cloud.test.tsx`) cannot catch this:
// measured 2026-12-11, `MockedProvider` hands a mock's `title` to the hook
// even when the document does not select it. So this test reads the
// documents themselves.

type Node = { kind: string; [key: string]: unknown }

/** Each `links { … }` selection in a document, as its field names. */
function linkSelections(doc: DocumentNode): string[][] {
  const found: string[][] = []
  const walk = (node: unknown) => {
    if (Array.isArray(node)) {
      for (const child of node) walk(child)
      return
    }
    if (node === null || typeof node !== 'object') return
    const n = node as Node
    if (n.kind === 'Field') {
      const name = (n.name as { value: string }).value
      const set = n.selectionSet as { selections: Node[] } | undefined
      if (name === 'links' && set) {
        found.push(
          set.selections
            .filter((s) => s.kind === 'Field')
            .map((s) => (s.name as { value: string }).value),
        )
      }
    }
    for (const value of Object.values(n)) walk(value)
  }
  walk(doc.definitions)
  return found
}

const documents = Object.entries(generated).filter(
  ([name, value]) =>
    name.endsWith('Document') &&
    typeof value === 'object' &&
    value !== null &&
    (value as { kind?: string }).kind === 'Document',
) as Array<[string, DocumentNode]>

const withLinks = documents.filter(([, doc]) => linkSelections(doc).length > 0)

describe('web documents select the link title', () => {
  for (const [name, doc] of withLinks) {
    it(`${name} selects url, kind and title in every links field`, () => {
      for (const fields of linkSelections(doc)) {
        expect(fields).toEqual(expect.arrayContaining(['url', 'kind', 'title']))
      }
    })
  }

  it('finds the item and vendor documents (a guard against an empty list)', () => {
    const names = withLinks.map(([name]) => name)
    expect(names).toEqual(
      expect.arrayContaining([
        'PantryDataDocument',
        'GetItemDocument',
        'GetItemsDocument',
        'UpdateItemDocument',
        'GetVendorsDocument',
        'UpdateVendorDocument',
      ]),
    )
  })
})
