import { describe, expect, it } from 'vitest'
import { mcpEndpointUrl } from './mcpEndpoint'

describe('mcpEndpointUrl', () => {
  it('replaces the last /graphql with /mcp', () => {
    expect(mcpEndpointUrl('https://api.example.com/graphql')).toBe(
      'https://api.example.com/mcp',
    )
    expect(mcpEndpointUrl('http://localhost:4000/graphql/')).toBe(
      'http://localhost:4000/mcp',
    )
  })

  it('keeps a /graphql that is not at the end', () => {
    expect(mcpEndpointUrl('https://graphql.example.com/graphql')).toBe(
      'https://graphql.example.com/mcp',
    )
  })
})
