import { describe, expect, it } from 'vitest'
import { claudeCodeCommand, mcpEndpointUrl } from './mcpEndpoint'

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

describe('claudeCodeCommand', () => {
  // A made-up token of the real shape. Never a real one.
  const TOKEN = 'p1i_pat_DEMOonly-NotA_RealToken000000000000000000'

  it('is the guide command on one line, with the URL and the token', () => {
    expect(claudeCodeCommand('https://api.example.com/mcp', TOKEN)).toBe(
      'claude mcp add --transport http p1i https://api.example.com/mcp ' +
        `--header "Authorization: Bearer ${TOKEN}"`,
    )
  })

  it('has no line break, so it pastes in any shell', () => {
    const command = claudeCodeCommand('http://localhost:4000/mcp', TOKEN)
    expect(command).not.toMatch(/[\r\n\\]/)
  })
})
