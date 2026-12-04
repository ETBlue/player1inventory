import { GraphQLError } from 'graphql'
import type { Resolvers } from '../generated/graphql.js'

// `bulkUpdateItems`: many items, one change, one transaction (design
// docs/features/items/2026-12-05-bulk-edit-items-design.md, section 6).
//
// A STUB until task A.4 of the plan
// (docs/features/items/2026-12-05-bulk-edit-items-plan.md). It exists so the
// schema field has a resolver: `lib/mutationRoleCache.test.ts` fails on a
// Mutation field with no resolver. It writes nothing.
export const itemBulkResolvers: Resolvers = {
  Mutation: {
    bulkUpdateItems: async () => {
      throw new GraphQLError('Not implemented', {
        extensions: { code: 'NOT_IMPLEMENTED' },
      })
    },
  },
}
