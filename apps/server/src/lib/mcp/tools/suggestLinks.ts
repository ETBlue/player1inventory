import { LINK_TITLE_MAX_LENGTH, LINK_URL_MAX_LENGTH } from '@p1i/types'
import * as z from 'zod/v4'
import type { McpAuth } from '../../mcpAuth.js'
import {
  type CreateLinkSuggestionsAnswer,
  createLinkSuggestions,
  MAX_LINK_SUGGESTIONS_PER_CALL,
} from '../../linkSuggestions.js'
import { prisma } from '../../prisma.js'

// The `suggest_links` tool (vendor links plan PR V1b, task V1b.6; design
// 2026-12-17, 4.5). The second tool that writes: it adds rows to
// `LinkSuggestion` and nothing else. A household owner or manager reviews them
// in the app before any link changes.
//
// Like `suggest_names`, it does NOT run a GraphQL mutation through
// `runQuery`: the token's household pin holds only for a query
// (lib/mcp/context.ts). It calls the server function `createLinkSuggestions`
// with the token's person and household, and that function checks the role
// and the ids itself (lib/authz.ts).
//
// `kind` is a plain string here, not an enum, so a wrong kind is a skip with
// the reason KIND_INVALID, not a refusal of the whole call. The URL and the
// title get loose length limits only; the exact rules are the skip reasons.

export const SUGGEST_LINKS_INPUT = z.object({
  entries: z
    .array(
      z.object({
        vendorId: z.string().min(1).describe('A vendor id from list_vendors.'),
        url: z
          .string()
          .min(1)
          .max(LINK_URL_MAX_LENGTH + 100)
          .describe('The address of the page: https:// only, at most 2000 characters.'),
        kind: z
          .string()
          .min(1)
          .describe('website, online-shop, store-list (the chain\'s list of stores) or map (one store on a map).'),
        title: z
          .string()
          .max(LINK_TITLE_MAX_LENGTH * 4)
          .optional()
          .describe('Optional: a few words about the page, at most 100 characters. A person sees it marked as from the AI.'),
      }),
    )
    .min(1)
    .max(MAX_LINK_SUGGESTIONS_PER_CALL),
})

export type SuggestLinksInput = z.infer<typeof SUGGEST_LINKS_INPUT>

export async function suggestLinks(
  auth: Pick<McpAuth, 'userId' | 'householdId'>,
  input: SuggestLinksInput,
): Promise<CreateLinkSuggestionsAnswer> {
  return createLinkSuggestions(prisma, { userId: auth.userId, householdId: auth.householdId }, input.entries)
}
