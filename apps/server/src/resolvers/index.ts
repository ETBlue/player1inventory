import type { Resolvers } from '../generated/graphql.js'
import { cartResolvers } from './cart.resolver.js'
import { importResolvers } from './import.resolver.js'
import { importCheckResolvers } from './importCheck.resolver.js'
import { inventoryLogResolvers, JSONScalar } from './inventoryLog.resolver.js'
import { itemResolvers } from './item.resolver.js'
import { itemBulkResolvers } from './itemBulk.resolver.js'
import { itemStockResolvers } from './itemStock.resolver.js'
import { locationResolvers } from './location.resolver.js'
import { recipeResolvers } from './recipe.resolver.js'
import { tagResolvers } from './tag.resolver.js'
import { vendorResolvers } from './vendor.resolver.js'
import { shelfResolvers } from './shelf.resolver.js'
import { householdResolvers } from './household.resolver.js'
import { inviteResolvers } from './invite.resolver.js'
import { liveResolvers } from './live.resolver.js'
import { activityResolvers } from './activity.resolver.js'
import { ownershipResolvers } from './ownership.resolver.js'
import { accessTokenResolvers } from './accessToken.resolver.js'
import { locationNoteResolvers } from './locationNote.resolver.js'
import { nutrientResolvers } from './nutrient.resolver.js'
import { referenceResolvers } from './reference.resolver.js'
import { referenceMergeResolvers } from './referenceMerge.resolver.js'
import { nutrientImportResolvers } from './nutrientImport.resolver.js'
import { nameSuggestionResolvers } from './nameSuggestion.resolver.js'
import { linkSuggestionResolvers } from './linkSuggestion.resolver.js'
import { vendorCategorySuggestionResolvers } from './vendorCategorySuggestion.resolver.js'
import { itemGroupResolvers } from './itemGroup.resolver.js'
import { itemGroupImportResolvers } from './itemGroupImport.resolver.js'
import { forgetRolesAroundEach } from '../lib/mutationRoleCache.js'

const resolversObject: Resolvers = {
  Query: {
    health: () => 'ok',
    ...itemResolvers.Query,
    ...tagResolvers.Query,
    ...vendorResolvers.Query,
    ...recipeResolvers.Query,
    ...cartResolvers.Query,
    ...inventoryLogResolvers.Query,
    ...shelfResolvers.Query,
    ...locationResolvers.Query,
    ...itemStockResolvers.Query,
    ...householdResolvers.Query,
    ...inviteResolvers.Query,
    ...importCheckResolvers.Query,
    ...activityResolvers.Query,
    ...ownershipResolvers.Query,
    ...accessTokenResolvers.Query,
    ...locationNoteResolvers.Query,
    // The nutrient and effect reads (catalog templates plan PR N1b).
    ...nutrientResolvers.Query,
    // Name suggestions (catalog templates plan PR M1).
    ...nameSuggestionResolvers.Query,
    // Link suggestions (vendor links plan PR V1b).
    ...linkSuggestionResolvers.Query,
    ...vendorCategorySuggestionResolvers.Query,
    // Interchangeable groups (plan PR G1a).
    ...itemGroupResolvers.Query,
  },
  // Every root mutation field forgets the role caches before and after it
  // runs (lib/mutationRoleCache.ts), so no resolver has to remember to.
  Mutation: forgetRolesAroundEach({
    ...itemResolvers.Mutation,
    ...itemBulkResolvers.Mutation,
    ...tagResolvers.Mutation,
    ...vendorResolvers.Mutation,
    ...recipeResolvers.Mutation,
    ...importResolvers.Mutation,
    ...cartResolvers.Mutation,
    ...inventoryLogResolvers.Mutation,
    ...shelfResolvers.Mutation,
    ...locationResolvers.Mutation,
    ...itemStockResolvers.Mutation,
    ...householdResolvers.Mutation,
    ...inviteResolvers.Mutation,
    ...ownershipResolvers.Mutation,
    ...accessTokenResolvers.Mutation,
    ...locationNoteResolvers.Mutation,
    // The nutrient and effect writes (catalog templates plan PR N1c-1).
    ...referenceResolvers.Mutation,
    // The merges, the tag conversion and the two nutrient imports (PR N1c-2).
    ...referenceMergeResolvers.Mutation,
    ...nutrientImportResolvers.Mutation,
    // Name suggestions (catalog templates plan PR M1).
    ...nameSuggestionResolvers.Mutation,
    // Link suggestions (vendor links plan PR V1b).
    ...linkSuggestionResolvers.Mutation,
    ...vendorCategorySuggestionResolvers.Mutation,
    ...itemGroupResolvers.Mutation,
    ...itemGroupImportResolvers.Mutation,
  }),
  // `names` as a list of pairs (catalog names in two languages). These are
  // type resolvers, not root fields, so `forgetRolesAroundEach` (which wraps
  // only `Mutation`) does not touch them.
  // `Item.nutrients` since catalog templates plan PR N1b.
  Item: { ...itemResolvers.Item, ...nutrientResolvers.Item },
  TagType: tagResolvers.TagType,
  Tag: tagResolvers.Tag,
  Vendor: vendorResolvers.Vendor,
  Shelf: shelfResolvers.Shelf,
  FilterConfig: shelfResolvers.FilterConfig,
  Recipe: recipeResolvers.Recipe,
  NameSuggestion: nameSuggestionResolvers.NameSuggestion,
  NameProposalRejection: nameSuggestionResolvers.NameProposalRejection,
  LinkSuggestion: linkSuggestionResolvers.LinkSuggestion,
  VendorCategorySuggestion: vendorCategorySuggestionResolvers.VendorCategorySuggestion,
  InventoryLog: inventoryLogResolvers.InventoryLog,
  Cart: cartResolvers.Cart,
  // `addedBy`, `addedAt`, `updatedAt` (2026-12-07, for the MCP `get_carts`).
  CartItem: cartResolvers.CartItem,
  Location: locationResolvers.Location,
  // `hasOwner` and `pendingTransfer` (households H6b task K.3).
  Household: ownershipResolvers.Household,
  // `email`, read only by any household role (2026-12-09)
  HouseholdPerson: householdResolvers.HouseholdPerson,
  // `kind`, `targetId`, `updatedAt` (ISO) and `updatedBy` (notes plan PR 2).
  LocationNote: locationNoteResolvers.LocationNote,
  Subscription: liveResolvers.Subscription,
}

export const resolvers = {
  ...(resolversObject as Resolvers),
  JSON: JSONScalar,
}
