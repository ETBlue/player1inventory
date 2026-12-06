import { createRequire } from 'node:module'
import { type DocumentNode, type GraphQLSchema, Kind } from 'graphql'
import type { Context } from '../../context.js'
import { createExecutableSchema } from '../../schema/executableSchema.js'

// `execute` and `validate` come from the CommonJS build of `graphql`, the copy
// `@graphql-tools/schema` builds the schema with. Node itself loads that same
// copy for a plain `import ... from 'graphql'` (the package has no `exports`
// map, so Node uses `main`), so in production this changes nothing. Vitest
// follows the `module` field instead and would give this file the ESM build;
// graphql-js then refuses the schema: "Cannot use GraphQLSchema ... from
// another module or realm" (measured 2026-12-07; see also the note in
// schema/executableSchema.test.ts).
const { execute, validate } = createRequire(import.meta.url)('graphql') as typeof import('graphql')

// Runs ONE GraphQL query document against the app's own executable schema,
// with the token owner's `Context` (MCP plan PR 2b, task 2b.2; design
// docs/global/mcp/2026-12-06-mcp-shopping-design.md, section 9.4).
//
// ── WHY IN PROCESS, THROUGH THE SCHEMA ──
//
// Every role check of a tool is the resolver's own check (`locations`,
// `vendors`, `allCarts`, `allCartItems`, `itemStocks`, `items`, `household`).
// No tool reads Prisma directly, so the checks stay in one place.
//
// ── WHY ONLY QUERIES ──
//
// The MCP endpoint is read-only (design decision M8). A document that holds
// any operation that is not a `query` (a `mutation` or a `subscription`) is
// refused BEFORE anything runs, so no tool can write, even by mistake.
// `readOnly.test.ts` checks every document the tools use, too.

/** The one schema, built on the first call. `index.ts` builds its own copy. */
let defaultSchema: GraphQLSchema | undefined

function schemaOf(given: GraphQLSchema | undefined): GraphQLSchema {
  if (given) return given
  defaultSchema ??= createExecutableSchema()
  return defaultSchema
}

/** The refusal for a document that is not query-only. */
export const ONLY_QUERIES = 'runQuery: only query operations'

/** True when every operation in `document` is a `query`. */
export function isQueryOnly(document: DocumentNode): boolean {
  const operations = document.definitions.filter((d) => d.kind === Kind.OPERATION_DEFINITION)
  return operations.length > 0 && operations.every((d) => d.operation === 'query')
}

/**
 * Run `document` with `ctx` and answer its `data`. The first GraphQL error is
 * thrown as it is (it keeps `extensions.code`, such as `FORBIDDEN`).
 *
 * `schema` is for tests only; production uses the app's schema.
 */
export async function runQuery<T>(
  ctx: Context,
  document: DocumentNode,
  variables?: Record<string, unknown>,
  schema?: GraphQLSchema,
): Promise<T> {
  if (!isQueryOnly(document)) throw new Error(ONLY_QUERIES)
  const executable = schemaOf(schema)
  // `execute` does not validate. A document with a typo would run partly.
  const [invalid] = validate(executable, document)
  if (invalid) throw invalid
  const result = await execute({
    schema: executable,
    document,
    variableValues: variables,
    contextValue: ctx,
  })
  const [first] = result.errors ?? []
  if (first) throw first.originalError ?? first
  return result.data as T
}
