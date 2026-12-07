import { makeExecutableSchema } from '@graphql-tools/schema'
import { GraphQLError, parse } from 'graphql'
import { describe, expect, it } from 'vitest'
import type { Context } from '../../context.js'
import { ONLY_QUERIES, runQuery } from './runQuery.js'

// `runQuery` (MCP plan PR 2b, task 2b.2). A small stub schema whose resolvers
// record each call, so "throws before any resolver runs" can be counted.

function stubSchema() {
  const calls: string[] = []
  const schema = makeExecutableSchema({
    typeDefs: `
      type Query { hello: String!, refused: String }
      type Mutation { write: Boolean! }
      type Subscription { tick: Int }
    `,
    resolvers: {
      Query: {
        hello: (_: unknown, __: unknown, ctx: Context) => {
          calls.push('hello')
          return `hi ${ctx.userId}`
        },
        refused: () => {
          calls.push('refused')
          throw new GraphQLError('Forbidden', { extensions: { code: 'FORBIDDEN' } })
        },
      },
      Mutation: {
        write: () => {
          calls.push('write')
          return true
        },
      },
    },
  })
  return { schema, calls }
}

const CTX: Context = { userId: 'user_a', requestCache: {} }

describe('runQuery', () => {
  it('refuses a mutation document before any resolver runs', async () => {
    const { schema, calls } = stubSchema()
    await expect(runQuery(CTX, parse('mutation { write }'), {}, schema)).rejects.toThrow(ONLY_QUERIES)
    expect(calls).toEqual([])
  })

  it('refuses a document that holds a query AND a mutation', async () => {
    const { schema, calls } = stubSchema()
    const both = parse('query A { hello } mutation B { write }')
    await expect(runQuery(CTX, both, {}, schema)).rejects.toThrow(ONLY_QUERIES)
    expect(calls).toEqual([])
  })

  it('refuses a subscription document', async () => {
    const { schema, calls } = stubSchema()
    await expect(runQuery(CTX, parse('subscription { tick }'), {}, schema)).rejects.toThrow(ONLY_QUERIES)
    expect(calls).toEqual([])
  })

  it('runs a query with the given context and answers its data', async () => {
    const { schema, calls } = stubSchema()
    const data = await runQuery<{ hello: string }>(CTX, parse('query { hello }'), {}, schema)
    expect(data).toEqual({ hello: 'hi user_a' })
    expect(calls).toEqual(['hello'])
  })

  it('throws the resolver GraphQL error as it is, with its code', async () => {
    const { schema } = stubSchema()
    const error = await runQuery(CTX, parse('query { refused }'), {}, schema).catch((e: unknown) => e)
    expect(error).toBeInstanceOf(GraphQLError)
    expect((error as GraphQLError).extensions.code).toBe('FORBIDDEN')
  })

  it('refuses a document that does not validate, before any resolver runs', async () => {
    const { schema, calls } = stubSchema()
    await expect(runQuery(CTX, parse('query { hello nope }'), {}, schema)).rejects.toThrow(/nope/)
    expect(calls).toEqual([])
  })
})
