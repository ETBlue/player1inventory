import { NAME_LANGUAGES } from '@p1i/types'
import * as z from 'zod/v4'
import type { McpAuth } from '../../mcpAuth.js'
import {
  CATALOG_KINDS,
  type CreateSuggestionsAnswer,
  createNameSuggestions,
  MAX_SUGGESTION_TEXT,
  MAX_SUGGESTIONS_PER_CALL,
} from '../../nameSuggestions.js'
import { prisma } from '../../prisma.js'

// The `suggest_names` tool (catalog templates plan PR M1, task M1.5; design
// 9.5). The ONE tool that writes: it adds rows to `NameSuggestion` and
// nothing else. A household owner or manager reviews them in the app before
// any name changes.
//
// It does NOT run a GraphQL mutation through `runQuery`: the token's
// household pin holds only for a query (lib/mcp/context.ts). It calls the
// server function `createNameSuggestions` with the token's person and
// household, and that function checks the role and the ids itself
// (lib/authz.ts).

export const SUGGEST_NAMES_INPUT = z.object({
  suggestions: z
    .array(
      z.object({
        kind: z.enum(CATALOG_KINDS).describe('The kind of row. nutrient and effect are the household\'s own rows only.'),
        targetId: z.string().min(1).describe('The row id, from list_missing_names (or list_tags, list_vendors, get_shopping_needs).'),
        field: z
          .enum(['names', 'packageUnitNames', 'measurementUnitNames'])
          .default('names')
          .describe('names, or one of the two unit names of an item.'),
        lang: z.enum(NAME_LANGUAGES).describe('The EMPTY language to fill: en or tw.'),
        text: z.string().min(1).max(MAX_SUGGESTION_TEXT).describe('The proposed name, one line.'),
      }),
    )
    .min(1)
    .max(MAX_SUGGESTIONS_PER_CALL),
})

export type SuggestNamesInput = z.infer<typeof SUGGEST_NAMES_INPUT>

export async function suggestNames(
  auth: Pick<McpAuth, 'userId' | 'householdId'>,
  input: SuggestNamesInput,
): Promise<CreateSuggestionsAnswer> {
  return createNameSuggestions(prisma, { userId: auth.userId, householdId: auth.householdId }, input.suggestions)
}
