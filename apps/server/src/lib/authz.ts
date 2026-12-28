import { GraphQLError } from 'graphql'
import type { HouseholdRole, LocationRole, Prisma, Location as PrismaLocation } from '@prisma/client'
import {
  BUILT_IN_REFERENCE,
  LOCATION_ROLE_RANK,
  type LocationRoleName,
  parseCartId,
  type ReferenceKind,
} from '@p1i/types'
import { type Context, requireAuth } from '../context.js'
import { ensureHousehold } from './household.js'
import { prisma } from './prisma.js'

// The two role ladders (decision H14, design *Household roles* and *Location
// roles*). Both are Prisma enums, so a typo at a call site fails `tsc`.
export type { HouseholdRole, LocationRole } from '@prisma/client'

/** Higher is stronger. `owner` passes every household check. */
const HOUSEHOLD_RANK: Record<HouseholdRole, number> = { member: 1, manager: 2, owner: 3 }

/**
 * Higher is stronger. `organizer` passes every location check. The shared map
 * in `@p1i/types` (households H5c, decision T33), so the web and the server
 * rank roles the same way.
 */
const LOCATION_RANK: Record<LocationRole, number> = LOCATION_ROLE_RANK

// The Prisma enum and the package type must be the same three strings. Each
// line fails `tsc` when one side has a role the other does not.
const _prismaRolesAreSharedRoles = 'viewer' as LocationRole satisfies LocationRoleName
const _sharedRolesArePrismaRoles = 'viewer' as LocationRoleName satisfies LocationRole
void _prismaRolesAreSharedRoles
void _sharedRolesArePrismaRoles

/**
 * The one refusal every role check uses. "Not a member", "role too low", "no
 * such row" and "another household's row" all give this same error, so a
 * caller cannot use it to find out which ids exist.
 */
export function forbidden(): GraphQLError {
  return new GraphQLError('Forbidden', { extensions: { code: 'FORBIDDEN' } })
}

/** Options of `requireHousehold`. */
export interface RequireHouseholdOptions {
  /**
   * Skip the shown-household compare (households H7 task L.1, decision T67).
   * Only for a field that must tell the web the TRUE household so a stale tab
   * can recover: the `household` query. `myHouseholds` and `setActiveHousehold`
   * (task L.2) do not call `requireHousehold` at all, so they need no option.
   * Every other caller leaves it out.
   */
  ignoreShown?: boolean
}

/**
 * The refusal for a tab that shows another household than the one the person
 * acts in now (households H7 task L.1, decision T67). A code of its own, not
 * `FORBIDDEN`, so the web can tell "your household changed" from "your role
 * is too low". It names no household id: the web asks the `household` query
 * for the true one.
 */
export function householdChanged(): GraphQLError {
  return new GraphQLError('The household on this screen is not the one you are in now.', {
    extensions: { code: 'HOUSEHOLD_CHANGED' },
  })
}

/**
 * The caller's household id. A new person gets their household, and their
 * first location, here (`ensureHousehold`, lib/household.ts).
 *
 * Worked out once per request: the context function in `index.ts` gives every
 * request its own `requestCache`, and the answer is kept there. A context
 * without one (most tests) works it out on every call. The PROMISE is kept,
 * not the id, so resolvers that run in parallel in one request share one
 * lookup.
 *
 * ── THE SHOWN HOUSEHOLD (households H7 task L.1, decision T67) ──
 *
 * A tab sends the household it shows in `x-household-id`
 * (`ctx.shownHouseholdId`). When it names another household than the one
 * worked out here, this refuses with `HOUSEHOLD_CHANGED` (owner decision
 * O21). So a tab that still shows household A, after the person switched to
 * B or left A, can neither read nor write B. Every read and write that calls
 * this function gets the check, with no change at the call site.
 *
 * This compare is NOT an authorization check. Both ids belong to the same
 * person: one is the household they act in, the other is the one their own
 * tab shows. It grants nothing and chooses nothing. The role checks
 * (`requireHouseholdRole`, `requireLocationRole`, ...) still run after it, as
 * before.
 *
 * The compare runs AFTER the cached lookup, so the cache holds the household
 * id, never the refusal. A field that passes `{ ignoreShown: true }` in the
 * same request still gets the id. No header (an old web bundle, `makeGql` in
 * E2E) means nothing is compared.
 */
export function requireHousehold(
  ctx: Context,
  options: RequireHouseholdOptions = {},
): Promise<string> {
  const userId = requireAuth(ctx)
  const cache = ctx.requestCache
  let lookup = cache?.householdId
  if (!lookup) {
    lookup = ensureHousehold(userId, ctx.language ?? 'en')
    if (cache) cache.householdId = lookup
  }
  const shown = ctx.shownHouseholdId
  if (options.ignoreShown || shown === undefined) return lookup
  return lookup.then((householdId) => {
    if (householdId !== shown) throw householdChanged()
    return householdId
  })
}

/**
 * Refuse unless the caller holds `role` or higher in `householdId`.
 * `owner` > `manager` > `member`. Returns the role the caller holds.
 *
 * `db` is the client to read with. Inside an interactive transaction, pass
 * its `tx` (households H5b task G.5: `setHouseholdRole`, `removeMember`,
 * `leaveHousehold`). The read then runs on the transaction's own connection,
 * after its `lockHousehold`. With the global client it would need a SECOND
 * pool connection while the transaction holds the first, and a small pool
 * would make the two wait on each other until a timeout.
 */
export async function requireHouseholdRole(
  ctx: Context,
  householdId: string,
  role: HouseholdRole,
  db: { householdMember: Prisma.TransactionClient['householdMember'] } = prisma,
): Promise<HouseholdRole> {
  const userId = requireAuth(ctx)
  const membership = await db.householdMember.findUnique({
    where: { householdId_userId: { householdId, userId } },
    select: { role: true },
  })
  if (!membership || HOUSEHOLD_RANK[membership.role] < HOUSEHOLD_RANK[role]) {
    throw forbidden()
  }
  return membership.role
}

/**
 * The `where` for "a location role of `userId` that still counts".
 *
 * A `LocationMember` row counts only while the same person is also a
 * `HouseholdMember` of the location's household (decision H18). So a person
 * removed from a household (H5) loses their location rights at once, even if
 * a `LocationMember` row is left behind. Postgres cannot check this with a
 * simple constraint, so every read of a location role must carry it. Use this
 * one builder, so no read can forget it.
 *
 * `some` matches when AT LEAST ONE member row passes, so the `userId` inside
 * it is what makes it about this person. Without it, any household with any
 * member would pass.
 */
function countedLocationRole(userId: string) {
  return {
    userId,
    location: { household: { members: { some: { userId } } } },
  }
}

/**
 * The `where` for "a counted role of `userId` on the TOP location of
 * `locationId`" (sub-locations design 2026-12-25, 3.1 and 3.2).
 *
 * A sub-location has no members of its own: every role on it is the role on
 * its top location. Member rows exist only on top locations, and the top of
 * a row is `Location.topLocationId` (written only by lib/locationTree.ts).
 * So the member row that decides is the one whose location has `locationId`
 * among its tree rows (`treeLocations`, the rows whose `topLocationId` is
 * it). A top location is in its own tree, so for a top location this is the
 * same row as before the tree. ONE read, as before.
 *
 * The decision H18 filter of `countedLocationRole` stays in the same
 * `location` object: a second `location` key would replace it.
 */
function countedTopRole(userId: string, locationId: string) {
  const counted = countedLocationRole(userId)
  return {
    ...counted,
    location: { ...counted.location, treeLocations: { some: { id: locationId } } },
  }
}

/**
 * Every location of the trees whose TOP is in `topIds`, as a map from
 * location id to its top (sub-locations design 3.2). One read of `Location`.
 * With `householdId`, only that household's rows count. An empty `topIds`
 * reads nothing.
 */
async function treeRowsOf(
  topIds: readonly string[],
  householdId?: string,
): Promise<{ id: string; topLocationId: string }[]> {
  if (topIds.length === 0) return []
  return prisma.location.findMany({
    where: {
      topLocationId: { in: [...new Set(topIds)] },
      ...(householdId === undefined ? {} : { householdId }),
    },
    select: { id: true, topLocationId: true },
  })
}

/**
 * The single authorization seam for location-scoped data.
 *
 * Call sites ask "does the caller hold this role, or a higher one, on this
 * location?" and never compare a `userId` themselves (root CLAUDE.md,
 * Authorization). `organizer` > `participant` > `viewer`.
 *
 * The household role does NOT count here. A household `owner` with no
 * `LocationMember` row on a location is refused (design, *Rules that cross
 * the two levels*). That happens as soon as a second person in the
 * household creates a location: only its creator gets a role (decision O4 of
 * the H5 plan). The owner then sees it on `householdLocations` with
 * `myRole: null`, and is refused here.
 *
 * Returns the location id and the role the caller holds.
 */
export async function requireLocationRole(
  ctx: Context,
  locationId: string,
  role: LocationRole,
): Promise<{ id: string; role: LocationRole }> {
  const userId = requireAuth(ctx)

  // The role on the TOP location (sub-locations design 3.2): a sub-location
  // has no member rows. `countedTopRole` says how.
  const membership = await prisma.locationMember.findFirst({
    where: countedTopRole(userId, locationId),
    select: { role: true },
  })

  // The same refusal for "no such location", "another household's location",
  // "no role" and "role too low", so a caller cannot probe for ids.
  if (!membership || LOCATION_RANK[membership.role] < LOCATION_RANK[role]) {
    throw forbidden()
  }

  return { id: locationId, role: membership.role }
}

/** `extensions.reason` when a write names locations of two households (move stock design 2.1). */
export const OTHER_HOUSEHOLD = 'OTHER_HOUSEHOLD'

/**
 * Refuse unless the caller holds `role` or higher on EVERY location in
 * `locationIds`, and all of them are in ONE household. Returns that
 * household's id. For a write that touches two places at once: `moveStock`
 * (move stock design 2026-12-28, 2.1 and 4).
 *
 * | Case | Result |
 * |---|---|
 * | the role is missing or too low on any location (or it does not exist) | `FORBIDDEN`, as `requireLocationRole` |
 * | the locations are in two households | `BAD_USER_INPUT`, reason `OTHER_HOUSEHOLD` |
 *
 * A person in two households can hold `participant` in both, so the role
 * check alone cannot refuse a move into the other household. An item belongs
 * to one household's catalog, so its stock cannot leave it.
 *
 * One `requireLocationRole` per id and one read of the location rows, all
 * sent together: the caller waits for ONE round trip. A role refusal wins
 * over the household answer, so a caller with no role learns nothing about
 * where a location is. The household ids are compared here, inside this
 * file, never at a call site (root CLAUDE.md, *Authorization*).
 */
export async function requireLocationsInOneHousehold(
  ctx: Context,
  locationIds: readonly string[],
  role: LocationRole,
): Promise<string> {
  requireAuth(ctx)
  const ids = [...new Set(locationIds)]
  const [roles, rows] = await Promise.allSettled([
    Promise.all(ids.map((id) => requireLocationRole(ctx, id, role))),
    prisma.location.findMany({ where: { id: { in: ids } }, select: { id: true, householdId: true } }),
  ])
  if (roles.status === 'rejected') throw roles.reason
  if (rows.status === 'rejected') throw rows.reason
  const households = new Set(rows.value.map((row) => row.householdId))
  // Every id passed the role check, so every row exists.
  const [householdId] = [...households]
  if (rows.value.length !== ids.length || householdId === undefined) throw forbidden()
  if (households.size > 1) {
    throw new GraphQLError('These locations are in different households.', {
      extensions: { code: 'BAD_USER_INPUT', reason: OTHER_HOUSEHOLD },
    })
  }
  return householdId
}

/**
 * The caller's COUNTED role on one location (decision H18), or `null`.
 *
 * Unlike `requireLocationRole`, it never throws for a role: "no role", "a
 * role that does not count any more", "a location of a household the caller
 * is not in" and "no such location" all give `null`. A person in two
 * households gets their real role on a location of their OTHER household, so
 * a caller that must stay in one household checks the location's household
 * first (decision T34). It is for a check that needs the role
 * itself, such as `canChangeLocationRole` (`@p1i/types`), where no role is a
 * valid input and not a refusal. It still throws `Unauthorized` when there is
 * no signed-in user.
 *
 * `db` is the client to read with. Inside an interactive transaction, pass
 * its `tx`, so the read uses the transaction's own connection (the same
 * reason as `requireHouseholdRole`'s `db`).
 */
export async function locationRoleOf(
  ctx: Context,
  locationId: string,
  db: { locationMember: Prisma.TransactionClient['locationMember'] } = prisma,
): Promise<LocationRole | null> {
  const userId = requireAuth(ctx)
  // The role on the TOP location (sub-locations design 3.2).
  const membership = await db.locationMember.findFirst({
    where: countedTopRole(userId, locationId),
    select: { role: true },
  })
  return membership?.role ?? null
}

/**
 * Refuse unless `locationId` is a TOP location (sub-locations design 3.2).
 * A sub-location has no members, so a role write on it is refused with
 * `BAD_USER_INPUT`, reason `SUB_LOCATION_HAS_NO_MEMBERS`. A location that
 * does not exist is the usual `FORBIDDEN`.
 *
 * `setLocationRole`, `removeLocationRole`, `leaveLocation` and the invite
 * writers call it under the household lock, with `tx` as `db`. It checks no
 * role: call it next to the role check.
 */
export async function requireTopLocation(
  ctx: Context,
  locationId: string,
  db: { location: Prisma.TransactionClient['location'] } = prisma,
): Promise<void> {
  requireAuth(ctx)
  const row = await db.location.findUnique({
    where: { id: locationId },
    select: { parentId: true },
  })
  if (!row) throw forbidden()
  if ((row.parentId ?? null) !== null) {
    throw new GraphQLError('A sub-location has no members. Its people come from its top location.', {
      extensions: { code: 'BAD_USER_INPUT', reason: 'SUB_LOCATION_HAS_NO_MEMBERS' },
    })
  }
}

/**
 * Refuse unless `locationId` is in the tree whose top is `topLocationId`
 * (sub-locations plan PR S1, task S1.4): `BAD_USER_INPUT`, reason
 * `LOCATION_NOT_IN_TREE`. For a write that names a second location in the
 * same tree as one already checked (PR S2: a checkout line or a cooking line
 * that goes to a sub-location). One SCOPED read; it checks no role. Pass
 * `tx` inside a transaction.
 */
export async function requireLocationInTree(
  ctx: Context,
  locationId: string,
  topLocationId: string,
  db: { location: Prisma.TransactionClient['location'] } = prisma,
): Promise<void> {
  requireAuth(ctx)
  const row = await db.location.findFirst({
    where: { id: locationId, topLocationId },
    select: { id: true },
  })
  if (!row) {
    throw new GraphQLError('That location is not in the same location tree.', {
      extensions: { code: 'BAD_USER_INPUT', reason: 'LOCATION_NOT_IN_TREE' },
    })
  }
}

/**
 * The caller may edit one location's long-lasting text about a place there (a
 * cart description): location `organizer`, or household `manager` / `owner`
 * with a counted role on the location (cart description design 5.1, decision
 * Q5). `FORBIDDEN` otherwise, with the same error for every refusal, so a
 * caller cannot probe ids.
 *
 * | The caller is | Result |
 * |---|---|
 * | `organizer` of the location (counted, decision H18) | passes |
 * | household `manager` or `owner`, with ANY counted role on the location | passes |
 * | household `manager` or `owner`, with no counted role on the location | `FORBIDDEN` |
 * | `participant` or `viewer` of the location, household `member` | `FORBIDDEN` |
 *
 * The household role does not count alone: a manager with no role on the
 * location is refused, as `requireLocationRole` refuses an owner.
 *
 * It does not check that the location is in `householdId`. Run
 * `requireLocationInHousehold` first, so a location of the caller's OTHER
 * household is refused (decision T34). `db` is the client to read with: pass
 * `tx` inside an interactive transaction.
 */
export async function requireLocationOrganizerOrManager(
  ctx: Context,
  locationId: string,
  householdId: string,
  db: {
    locationMember: Prisma.TransactionClient['locationMember']
    householdMember: Prisma.TransactionClient['householdMember']
  } = prisma,
): Promise<void> {
  const role = await locationRoleOf(ctx, locationId, db)
  if (role === null) throw forbidden()
  if (role === 'organizer') return
  // `requireHouseholdRole` throws the same `forbidden()` below `manager`.
  await requireHouseholdRole(ctx, householdId, 'manager', db)
}

/**
 * True when `role` is `min` or stronger on the location ladder
 * (`viewer` < `participant` < `organizer`). For a resolver that asks a low
 * role to pass and then does more for a higher one, such as `vendorCart`
 * (households H5 task F.2, decision T7). Use this rather than reading the
 * rank map at a call site.
 */
export function roleAtLeast(role: LocationRole, min: LocationRole): boolean {
  return LOCATION_RANK[role] >= LOCATION_RANK[min]
}

/**
 * The ids of every location on which the caller holds a location role that
 * still counts (decision H18). With no `role`, any role counts: this is the
 * list a person sees, and the `locations` query reads it (task 3.6). With a
 * `role`, only that role or a stronger one counts. Imports ask for
 * `participant`, the lowest role that may write (H3b task B.7).
 *
 * The household role does NOT add locations here. A location the caller has
 * no `LocationMember` row on is never in this list, even for an owner or
 * manager. The settings list of every location of the household is
 * `householdLocations` (resolvers/location.resolver.ts, households H5 task
 * F.1), which reads the `Location` table, not this.
 *
 * With `options.householdId`, only the locations of that household count
 * (households H4 task E.1, decision T7). A person can be a member of two
 * households, so "every location I have a role on" can hold another
 * household's locations. An import into one household asks for that
 * household only.
 */
export async function locationIdsWithRole(
  ctx: Context,
  role: LocationRole = 'viewer',
  options: { householdId?: string } = {},
): Promise<string[]> {
  const userId = requireAuth(ctx)
  const roles = (Object.keys(LOCATION_RANK) as LocationRole[]).filter(
    (r) => LOCATION_RANK[r] >= LOCATION_RANK[role],
  )
  const counted = countedLocationRole(userId)
  const memberships = await prisma.locationMember.findMany({
    where: {
      ...counted,
      // The household filter goes INSIDE the same `location` object as the
      // decision H18 filter. A second `location` key would replace the first
      // one and drop H18.
      ...(options.householdId === undefined
        ? {}
        : { location: { ...counted.location, householdId: options.householdId } }),
      // Left out for `viewer`, so the read every page makes is unchanged.
      ...(role === 'viewer' ? {} : { role: { in: roles } }),
    },
    select: { locationId: true },
  })
  // Member rows exist only on top locations. Every location of those trees
  // counts (sub-locations design 3.2): one read of `Location`, not a second
  // membership query. The household filter is applied again here, so a tree
  // row of another household can never be listed.
  const rows = await treeRowsOf(
    memberships.map((m) => m.locationId),
    options.householdId,
  )
  return rows.map((row) => row.id)
}

/**
 * The caller's counted location role on every location of `householdId`, as
 * a map from location id to role (households H5 task F.1, decision T3). A
 * location the caller has no counted role on is not in the map. This is what
 * `Location.myRole` reads.
 *
 * ONE read per household per request: the promise is kept on
 * `ctx.requestCache.locationRoles`, so a list of N locations costs one query,
 * not N. A context with no cache (most tests) reads again on every call.
 *
 * Built on `countedLocationRole`, so decision H18 holds: a role row of a
 * household the caller is no longer in does not count.
 */
export function locationRolesByLocation(
  ctx: Context,
  householdId: string,
): Promise<Map<string, LocationRole>> {
  const known = ctx.requestCache?.locationRoles?.get(householdId)
  if (known) return known
  return rememberRoles(ctx, householdId, rolesAndRowsOf(ctx, householdId)).then((r) => r.roles)
}

/**
 * Every location of `householdId` the caller holds a counted role on (any
 * role, so the same set as `locationIdsWithRole(ctx, 'viewer', { householdId })`),
 * as whole `Location` rows. This is the location switcher's list (the
 * `locations` query).
 *
 * It makes the same two reads as `locationRolesByLocation`, and fills that
 * cache from them. So `Location.myRole` on each row waits for no new query,
 * and the tree read returns the whole rows: no second read by id (bug doc
 * docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md).
 */
export async function locationsWithRole(ctx: Context, householdId: string): Promise<PrismaLocation[]> {
  const read = rolesAndRowsOf(ctx, householdId)
  if (!ctx.requestCache?.locationRoles?.has(householdId)) rememberRoles(ctx, householdId, read)
  const { roles, rows } = await read
  return rows.filter((row) => roles.has(row.id))
}

/** Keep the role map of `read` on the request, for `locationRolesByLocation`. */
function rememberRoles<T extends { roles: Map<string, LocationRole> }>(
  ctx: Context,
  householdId: string,
  read: Promise<T>,
): Promise<T> {
  const cache = ctx.requestCache
  if (cache) {
    cache.locationRoles ??= new Map()
    cache.locationRoles.set(
      householdId,
      read.then((r) => r.roles),
    )
  }
  return read
}

/**
 * The two reads behind `locationRolesByLocation` and `locationsWithRole`:
 * the caller's counted role rows in `householdId` (decision H18), then every
 * row of those trees. Every sub-location gets its top's role (sub-locations
 * design 3.2), so `Location.myRole` on a sub-location is the inherited role.
 */
async function rolesAndRowsOf(
  ctx: Context,
  householdId: string,
): Promise<{ roles: Map<string, LocationRole>; rows: PrismaLocation[] }> {
  const userId = requireAuth(ctx)
  const counted = countedLocationRole(userId)
  const members = await prisma.locationMember.findMany({
    where: {
      ...counted,
      // Inside the same `location` object as the H18 filter, as in
      // `locationIdsWithRole`: a second `location` key would replace it.
      location: { ...counted.location, householdId },
    },
    select: { locationId: true, role: true },
  })
  const topRoles = new Map(members.map((r) => [r.locationId, r.role]))
  if (topRoles.size === 0) return { roles: new Map(), rows: [] }
  // The household filter is applied again here, so a tree row of another
  // household can never be listed.
  const rows = await prisma.location.findMany({
    where: { topLocationId: { in: [...topRoles.keys()] }, householdId },
  })
  const roles = new Map<string, LocationRole>()
  for (const row of rows) {
    const role = topRoles.get(row.topLocationId)
    if (role) roles.set(row.id, role)
  }
  return { roles, rows }
}

/**
 * Forget the role caches of this request: `householdId`
 * (`requireHousehold`), `locationRoles` (`locationRolesByLocation`),
 * `organizedLocations` (`locationIdsWithOrganizer`), `locationPreferences`
 * (`locationPreferencesOf` in lib/locationPreferences.ts, households H7b).
 * (Until the old-bundle shim was removed it also forgot `firstLocationIds`,
 * the cache behind `Location.isDefault`.) A `reorderLocations` or
 * `markLocationVisited` changes the caller's preference rows, so
 * `locationPreferences` must be read again after one.
 *
 * The root fields of a mutation run one after another in ONE request, so
 * they share the cache. Without a forget,
 * `mutation { a: createLocation(…) { myRole } b: createLocation(…) { myRole } }`
 * gives `b` the map `a` read before `b`'s organizer row existed: `myRole: null`
 * and `hasOrganizer: false` (found in the review of H5 task F.1).
 *
 * No resolver calls this. `forgetRolesAroundEach` (lib/mutationRoleCache.ts)
 * calls it before and after EVERY root `Mutation` field, so a new writer of a
 * role row is covered without remembering to (review of H5 task F.2).
 *
 * `householdId` IS forgotten, since households H5b (decision T15).
 * `joinHousehold`, `leaveHousehold`, `removeMember` and `createHousehold`
 * change which household a person is in. A later root field of the same
 * mutation must look it up again, not use the household an earlier field
 * read. The forget before the FIRST field clears an empty cache, so a
 * one-field mutation still looks the household up once.
 *
 * A test that wants a person in two households to act in one of them sets
 * that person's `User.activeHouseholdId` (decision T14). A household pinned
 * on `requestCache` does NOT survive a `Mutation` field any more.
 */
export function forgetLocationRoles(ctx: Context): void {
  const cache = ctx.requestCache
  if (!cache) return
  delete cache.householdId
  delete cache.locationRoles
  delete cache.organizedLocations
  // The caller's own location preferences (households H7b, decision T77).
  // `reorderLocations` and `markLocationVisited` write them, and a later
  // root field of the same mutation must read the new value. Pinned by
  // "a second reorder in the same request sees the first one" in
  // resolvers/location-order.resolver.test.ts.
  delete cache.locationPreferences
}

/**
 * The `where` for "an organizer row whose OWN person is still a member of
 * `householdId`", on the locations of that household.
 *
 * This is decision H18 applied to the ORGANIZER, not to the caller, so it is
 * NOT `countedLocationRole`. `countedLocationRole(userId)` asks "does THIS
 * caller still count?" and names the caller twice. Here the person is
 * whoever is on each row, so the membership check goes through the row's own
 * `user` relation. Asking `location.household.members.some` with no `userId`
 * would be wrong: it is true whenever ANYONE is still in the household, so an
 * organizer who left would still count.
 *
 * An organizer whose account is deleted (`User.deletedAt` set) does not count
 * either (decision T61), so their location shows **No organizer**.
 */
function countedOrganizerIn(householdId: string) {
  return {
    role: 'organizer' as const,
    location: { householdId },
    // `deletedAt: null`: a deleted account does not count as an organizer
    // (households H6 task K.2, decision T61). The hand-over (K.4) removes a
    // deleted person's rows from H6 on. This filter covers the rows of
    // accounts deleted before H6 deploys, and a webhook that is late.
    user: { deletedAt: null, householdMemberships: { some: { householdId } } },
  }
}

/**
 * The people who are a counted organizer of at least one location of
 * `householdId` (`countedOrganizerIn`: decision H18 applied to the row's own
 * person, and not a deleted account). For the hand-over table (households
 * H6b task K.3, `startHandover` in lib/handover.ts): "no managers, some
 * members organize a location".
 *
 * `db` is the transaction client: the hand-over runs inside the transaction
 * that holds the household lock. No cache: a write must read the rows as
 * they are now.
 */
export async function countedOrganizerIds(
  householdId: string,
  db: { locationMember: Prisma.TransactionClient['locationMember'] },
): Promise<Set<string>> {
  const rows = await db.locationMember.findMany({
    where: countedOrganizerIn(householdId),
    select: { userId: true },
    distinct: ['userId'],
  })
  return new Set(rows.map((r) => r.userId))
}

/**
 * The ids of the locations of `householdId` that have at least one organizer
 * who still counts (`countedOrganizerIn`). `Location.hasOrganizer` reads it
 * (households H5 task F.1). The settings list warns "No organizer" for a
 * location that is not in the set.
 *
 * It checks no role of the caller. The caller only learns whether a location
 * of their own household has an organizer, which every member may know.
 *
 * ONE read per household per request, kept on
 * `ctx.requestCache.organizedLocations`.
 */
export function locationIdsWithOrganizer(ctx: Context, householdId: string): Promise<Set<string>> {
  requireAuth(ctx)
  const cache = ctx.requestCache
  const known = cache?.organizedLocations?.get(householdId)
  if (known) return known
  // Organizer rows exist only on top locations; a sub-location has the
  // organizer of its top (sub-locations design 3.2).
  const lookup = prisma.locationMember
    .findMany({ where: countedOrganizerIn(householdId), select: { locationId: true } })
    .then((rows) => treeRowsOf(rows.map((r) => r.locationId), householdId))
    .then((rows) => new Set(rows.map((r) => r.id)))
  if (cache) {
    cache.organizedLocations ??= new Map()
    cache.organizedLocations.set(householdId, lookup)
  }
  return lookup
}

/**
 * Refuse unless `locationId` is a location of `householdId` (households H4
 * task E.1, decision T7).
 *
 * One SCOPED read: `location.findFirst({ where: { id, householdId } })`. The
 * comparison happens in SQL, here, so no call site writes
 * `row.householdId === …` (root CLAUDE.md, *Authorization*).
 *
 * It checks no role. Call it next to `requireLocationRole`, which is the role
 * check. A person in two households holds roles in both, so
 * `requireLocationRole` alone cannot say WHICH household a location is in.
 * A missing location gets the same `FORBIDDEN` as another household's.
 */
export async function requireLocationInHousehold(
  ctx: Context,
  locationId: string,
  householdId: string,
): Promise<void> {
  requireAuth(ctx)
  const location = await prisma.location.findFirst({
    where: { id: locationId, householdId },
    select: { id: true },
  })
  if (!location) throw forbidden()
}

/**
 * The caller's household id, after checking the caller holds `role` or higher
 * in it. This is the one entry point of every catalog resolver (households
 * H3a, task 3.7): reads ask for `member`, writes ask for `manager` (design,
 * *Household roles*: members read the catalog, managers write it).
 *
 * `member` is the lowest household role, so asking for it refuses only a
 * person in no household at all. Nobody can be in that state before H5, so a
 * `member` check cannot be told apart from no check in a test today.
 */
export async function requireCatalogRole(ctx: Context, role: HouseholdRole): Promise<string> {
  const householdId = await requireHousehold(ctx)
  await requireHouseholdRole(ctx, householdId, role)
  return householdId
}

/**
 * The catalog models whose ids a write may ATTACH (`requireCatalogIds`). Their
 * rows belong to a household (H3a, task 3.7), not to an account and not to a
 * location. Six until catalog templates plan PR N1b added the household's
 * own `nutrient` and `effect` rows (design 10.6).
 */
export type CatalogModel =
  | 'item'
  | 'tag'
  | 'tagType'
  | 'vendor'
  | 'recipe'
  | 'shelf'
  | 'nutrient'
  | 'effect'
  // Interchangeable groups (plan PR G1a): household catalog rows that a
  // member write and a group stock write attach by id.
  | 'itemGroup'

/**
 * Every model scoped by its own `householdId` column: the catalog models, plus
 * the two reference models no write attaches by id (an own nutrient -> effect
 * link and a household version of a built-in row; catalog templates plan PR
 * N1b). An import writes all of them by id.
 */
export type HouseholdScopedModel = CatalogModel | 'nutrientEffect' | 'referenceOverride'

/**
 * The thirteen models an import writes by the id in the file (nine until
 * catalog templates plan PR N1b added `Nutrient`, `Effect`, `NutrientEffect`
 * and `ReferenceOverride`). `requireLocationRole`
 * alone cannot decide these, because an import must tell a free id from a
 * taken one, and `requireLocationRole` refuses both the same way. (Until H4
 * this said "the
 * nine models that belong to no location". That was wrong: `Cart`,
 * `CartItem`, through its cart, and `InventoryLog` all have a location.)
 *
 * `ItemStock` is NOT here: an import checks it by its location and item
 * (`requireOwnItemStockRefs`). `Location` is not here either: it IS the
 * location (`requireOwnLocationIdsOrUnclaimed`).
 *
 * Six of them are catalog models, scoped by household since H3a task 3.7.
 * `Cart`, `CartItem` and `InventoryLog` are scoped by location: the caller
 * must be `participant` or higher at a location of the target household
 * (H3b task B.7 for carts; H4 task E.1 for logs and for the household).
 * `CartItem.userId` and `InventoryLog.userId` mean "added by" and "written
 * by". They are never a scope.
 *
 * This is a hand-maintained list, and a wrong literal at a call site compiles.
 * Every call site therefore needs its own test, and deleting a guard must turn
 * a named test red.
 */
export type OwnedModel = HouseholdScopedModel | 'inventoryLog' | 'cart' | 'cartItem'

/** The reads the guards need on a catalog model: by id, by id and household. */
interface CatalogDelegate {
  findUnique(args: {
    where: { id: string }
    select: { id: true }
  }): Promise<{ id: string } | null>
  findFirst(args: {
    where: { id: string; householdId: string }
    select: { id: true }
  }): Promise<{ id: string } | null>
  findMany(args: {
    where: { id: { in: string[] }; householdId?: string }
    select: { id: true }
  }): Promise<{ id: string }[]>
}

function isHouseholdScoped(model: OwnedModel): model is HouseholdScopedModel {
  return model !== 'inventoryLog' && model !== 'cart' && model !== 'cartItem'
}

// Both tables are built PER CALL, not captured at module load, so a test that
// swaps a method on the mocked `prisma` after import still sees its own swap.
//
// `satisfies` type-checks each entry, so no `as unknown as Record<…>` cast is
// needed. Prisma's `findUnique` is generic, and assignability to this
// non-generic target instantiates its type parameter from the target.
//
// What `satisfies` catches here, measured on Prisma 6.19.3 on 2026-10-28:
// `prisma.itemTag` (a composite-key model with no `id`) fails TS2322, and so
// does any value that is not a delegate at all. What it does NOT catch: a
// model with an `id` but without the scope column, such as
// `prisma.itemStock`, is accepted — a `where` with an extra key is assignable
// to its `WhereInput` because excess-property checking does not apply to a
// type-level assignability check. Nor can it catch a swap between two models
// in the same table. So a wrong model literal at a call site still compiles,
// and per-call-site tests are what catch it.
function catalogDelegate(model: HouseholdScopedModel): CatalogDelegate {
  const delegates = {
    item: prisma.item,
    tag: prisma.tag,
    tagType: prisma.tagType,
    vendor: prisma.vendor,
    recipe: prisma.recipe,
    shelf: prisma.shelf,
    nutrient: prisma.nutrient,
    effect: prisma.effect,
    itemGroup: prisma.itemGroup,
    nutrientEffect: prisma.nutrientEffect,
    referenceOverride: prisma.referenceOverride,
  } satisfies Record<HouseholdScopedModel, CatalogDelegate>
  return delegates[model]
}

/**
 * The single authorization seam for the nine models in `OwnedModel`: the rows
 * an import writes by the id in the file. `requireLocationRole` alone cannot
 * decide these, because an import must tell a free id from a taken one.
 *
 * Three cases for one row id:
 *
 * | The id is | Result |
 * |---|---|
 * | held by a row the caller may write in the target household | returns `'own'` |
 * | held by any other row | **throws** `FORBIDDEN` |
 * | held by no row | returns `'unclaimed'` |
 *
 * `targetHouseholdId` is the household the import writes INTO (households H4
 * task E.1, decision T4). It is an explicit argument, not
 * `requireHousehold(ctx)`, because a person can be a member of two
 * households, and then "the caller's household" has no fixed answer. Every
 * call site passes the id `requireCatalogRole` (or, for the import helpers
 * until H4 task E.3, `requireHousehold`) returned. Since H7 (decision T71)
 * that IS the household the person acts in: there is no other target. To
 * write into another household, the person switches to it first
 * (`setActiveHousehold`), and `requireHousehold` refuses a tab that still
 * shows the old one (`HOUSEHOLD_CHANGED`, decision T67).
 *
 * "A row the caller may write" means, since H4 task E.1 (decision T5), with
 * `writable` = the locations of the target household where the caller is
 * `participant` or higher:
 *
 * | Model | The row is "own" when |
 * |---|---|
 * | the eight catalog models, `NutrientEffect`, `ReferenceOverride` | it is in the target household |
 * | `InventoryLog` | its location is in `writable` |
 * | `CartItem` | its cart's location is in `writable` |
 * | `Cart` | see below |
 *
 * `InventoryLog.userId` and `CartItem.userId` mean "written by" and "added
 * by". They are never a scope, so a row another member wrote is `'own'`.
 *
 * **`Cart` is checked in a fixed order (decision T6, issue #361).** A cart id
 * is `${locationId}:${vendor}` (`cartIdFor`, `@p1i/types`):
 *
 * 1. An id with no colon is refused with `BAD_USER_INPUT`.
 * 2. The prefix must be in `writable`, else `FORBIDDEN`. This runs BEFORE the
 *    cart table is read at all. So a caller with no write role on that
 *    location never learns whether a cart id there is free or taken.
 * 3. Only then the unscoped "is this id taken" read.
 * 4. "Own" means the stored cart is AT the location its id names
 *    (`{ id, locationId: prefix }`). A stored cart whose `locationId` is not
 *    its prefix is refused. The old import fallback could make such a row.
 *
 * A viewer may read a cart or a log, but an import WRITES the row it names,
 * so it needs the write role.
 *
 * It does NOT check the caller's household ROLE. The catalog resolvers check
 * `manager` first, with `requireCatalogRole`. Import role gating is H4 task
 * E.3.
 *
 * The "any other row" case throws rather than returning, so a call site
 * cannot ignore it.
 *
 * Call sites never inspect `userId`, `householdId` or `locationId`
 * themselves (root CLAUDE.md forbids `row.userId === ctx.userId` as an
 * authorization check). They say "this id must be one I may write", and this
 * body is what decides. When the scope changes again, the `where` below
 * changes and no call site moves.
 *
 * See docs/features/settings/2026-10-28-design-import-ownership-guard.md and
 * docs/global/permissions/2026-11-16-households-plan-h4.md.
 */
export async function requireOwnRowOrUnclaimed(
  ctx: Context,
  model: OwnedModel,
  id: string,
  targetHouseholdId: string,
): Promise<'own' | 'unclaimed'> {
  requireAuth(ctx)

  if (model === 'cart') return cartVerdict(ctx, id, targetHouseholdId)

  // UNSCOPED on purpose, and only `id` is selected. "Is this primary key
  // taken" is not an authorization question and has no scope.
  const delegate: Pick<CatalogDelegate, 'findUnique'> =
    model === 'cartItem'
      ? prisma.cartItem
      : model === 'inventoryLog'
        ? prisma.inventoryLog
        : catalogDelegate(model)
  const taken = await delegate.findUnique({ where: { id }, select: { id: true } })
  if (!taken) return 'unclaimed'

  // The AUTHORIZATION decision, SCOPED IN SQL. Never a comparison of a fetched
  // row's `householdId` or `locationId` against the caller's.
  let own: { id: string } | null
  if (isHouseholdScoped(model)) {
    own = await catalogDelegate(model).findFirst({
      where: { id, householdId: targetHouseholdId },
      select: { id: true },
    })
  } else {
    const writable = await writableLocationIds(ctx, targetHouseholdId)
    own =
      model === 'inventoryLog'
        ? await prisma.inventoryLog.findFirst({
            where: { id, locationId: { in: writable } },
            select: { id: true },
          })
        : await prisma.cartItem.findFirst({
            where: { id, cart: { locationId: { in: writable } } },
            select: { id: true },
          })
  }

  // Same wording and code as `requireLocationRole`'s refusal above, so a
  // refusal reveals neither which model nor who owns the row.
  //
  // Note what this does NOT hide, because it cannot: a free id returns
  // `'unclaimed'` and another household's id throws, so the caller can tell
  // those two apart. An import has to be able to create new rows, so that
  // difference cannot be avoided.
  //
  // What protects the ids: a row id made by the server (`cuid()`) or by local
  // mode (`crypto.randomUUID()`) cannot be guessed. That is NOT true for two
  // kinds of id. `Cart.id` is derived from a location id and a vendor id, so
  // it can be worked out. And an id a hand-edited file chooses can be
  // anything. For carts the protection is the location check that runs
  // BEFORE the cart table is read (`cartVerdict` below). `requireLocationRole`
  // above is stricter (it refuses a missing id too), and its stated reason
  // does not carry over here unchanged.
  if (!own) throw forbidden()

  return 'own'
}

/**
 * `requireOwnRowOrUnclaimed` for MANY ids at once. Returns the ids the caller
 * may write ('own'); every other id is free. Throws `FORBIDDEN` when any id is
 * held by a row the caller may not write, before anything is written.
 *
 * Same three cases and the same order as the one-id form: first the UNSCOPED
 * "is this id taken" read, then the SCOPED read of the taken ids. For a
 * catalog model that is a FIXED number of queries (one when every id is free,
 * two otherwise), not one or two per id. Production pays 150 to 250 ms for
 * each query (`lib/transactionLimits.ts`), so a 50-row import that read each
 * id alone spent 10 s on this check.
 *
 * `Cart`, `CartItem` and `InventoryLog` are scoped by location and keep the
 * one-id form, in a loop.
 */
export async function requireOwnRowsOrUnclaimed(
  ctx: Context,
  model: OwnedModel,
  ids: readonly string[],
  targetHouseholdId: string,
): Promise<Set<string>> {
  requireAuth(ctx)
  const distinct = [...new Set(ids)]
  const own = new Set<string>()
  if (distinct.length === 0) return own

  if (!isHouseholdScoped(model)) {
    for (const id of distinct) {
      if ((await requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)) === 'own') own.add(id)
    }
    return own
  }

  const delegate = catalogDelegate(model)
  // UNSCOPED on purpose, and only `id` is selected, as in the one-id form.
  const taken = await delegate.findMany({ where: { id: { in: distinct } }, select: { id: true } })
  if (taken.length === 0) return own

  // The AUTHORIZATION decision, SCOPED IN SQL.
  const takenIds = taken.map((row) => row.id)
  const scoped = await delegate.findMany({
    where: { id: { in: takenIds }, householdId: targetHouseholdId },
    select: { id: true },
  })
  for (const row of scoped) own.add(row.id)
  if (takenIds.some((id) => !own.has(id))) throw forbidden()
  return own
}

/**
 * The locations of `householdId` where the caller is `participant` or
 * higher: the lowest role that may write.
 */
function writableLocationIds(ctx: Context, householdId: string): Promise<string[]> {
  return locationIdsWithRole(ctx, 'participant', { householdId })
}

/**
 * The `Cart` branch of `requireOwnRowOrUnclaimed`, in the order of decision
 * T6: id shape, then the location check, and only then the cart table.
 * Moving the `findUnique` above the location check would let a caller with
 * no role find out which cart ids are taken at another location.
 */
async function cartVerdict(
  ctx: Context,
  id: string,
  targetHouseholdId: string,
): Promise<'own' | 'unclaimed'> {
  if (!id.includes(':')) {
    throw new GraphQLError('A cart id must start with its location id and a colon.', {
      extensions: { code: 'BAD_USER_INPUT' },
    })
  }
  const { locationId: prefix } = parseCartId(id)

  const writable = await writableLocationIds(ctx, targetHouseholdId)
  if (!writable.includes(prefix)) throw forbidden()

  // UNSCOPED on purpose, as above. It runs only for a location the caller
  // may write to.
  const taken = await prisma.cart.findUnique({ where: { id }, select: { id: true } })
  if (!taken) return 'unclaimed'

  const own = await prisma.cart.findFirst({
    where: { id, locationId: prefix },
    select: { id: true },
  })
  if (!own) throw forbidden()
  return 'own'
}

/**
 * The household a location belongs to. Refuses with the usual `FORBIDDEN`
 * when no location has that id.
 *
 * It does NOT check a role. Call it AFTER `requireLocationRole`, which is the
 * check. A location that passed `requireLocationRole` always has a household:
 * a role counts only through `location.household.members` (decision H18).
 *
 * Read from the LOCATION row on purpose, not from `requireHousehold(ctx)`.
 * `requireHousehold` answers "the caller's household", and nothing in the
 * schema stops a person being a member of two (H5 makes that real). The
 * location's own household is the one its stock, carts and vendors belong
 * to.
 */
export async function householdOfLocation(locationId: string): Promise<string> {
  const location = await prisma.location.findUnique({
    where: { id: locationId },
    select: { householdId: true },
  })
  if (!location) throw forbidden()
  return location.householdId
}

/**
 * Refuse unless every id in `itemIds` is an item of the household that
 * `locationId` belongs to (households H3a, task 3.8).
 *
 * For the writes that take an item id together with a location id:
 * `upsertItemStock`, `addItemToLocation`, `applyUnitSwitch`,
 * `addInventoryLog`, `addToCart` and `consumeRecipes`. Before task 3.8 none of
 * them checked the item, so a client could write a stock row, a log or a cart
 * entry for another household's item into its own location.
 *
 * The answers are `requireCatalogIds`': another household's item is
 * `FORBIDDEN`, an id no row holds is `BAD_USER_INPUT`.
 *
 * Call it AFTER `requireLocationRole(ctx, locationId, …)`. It checks no role.
 *
 * Why a location of another household cannot be used to slip an item in:
 *
 * 1. `requireLocationRole` refuses a location of a household the caller is
 *    not a member of. A location role counts only while the caller is also a
 *    `HouseholdMember` of that location's household (decision H18).
 * 2. The household checked here is the LOCATION's (`householdOfLocation`),
 *    not the caller's. So even a caller in two households cannot put one
 *    household's item into the other household's location: the item and the
 *    location must be in the same household.
 *
 * Costs one location read plus `requireCatalogIds`' one query (two when an id
 * is refused). No call site compares a `householdId`.
 */
export async function requireLocationItems(
  ctx: Context,
  locationId: string,
  itemIds: readonly string[],
): Promise<void> {
  requireAuth(ctx)
  if (itemIds.length === 0) return
  const householdId = await householdOfLocation(locationId)
  await requireCatalogIds(ctx, householdId, 'item', itemIds)
}

const CATALOG_LABEL: Record<CatalogModel, string> = {
  item: 'item',
  tag: 'tag',
  tagType: 'tag type',
  vendor: 'vendor',
  recipe: 'recipe',
  shelf: 'shelf',
  nutrient: 'nutrient',
  effect: 'effect',
  itemGroup: 'interchangeable group',
}

/**
 * Refuse unless every id in `ids` names a `model` row of `householdId`.
 *
 * For the ids a write ATTACHES to a row of the caller's household: an item's
 * tags and vendors, a recipe's items, a shelf's items and filter ids, a tag's
 * type and parent (households H3a task 3.7, issue #273). Before this, those
 * ids were taken on trust, so a client could attach another household's tag
 * to its own item and raise that household's `itemCountByTag`.
 *
 * | An id is | Result |
 * |---|---|
 * | a row of `householdId` | passes |
 * | a row of another household | throws `FORBIDDEN`, the same refusal as every role check |
 * | held by no row | throws `BAD_USER_INPUT`, unless `missing: 'allow'` |
 *
 * A stranger's id is checked first, so a list with both kinds gets
 * `FORBIDDEN`.
 *
 * `BAD_USER_INPUT` for a missing id keeps what `createTag` / `updateTag`
 * have done since `fix/catalog-write-scope` (2026-11-04). For the other
 * sites it replaces a foreign-key error from Postgres, which reached the
 * client as `INTERNAL_SERVER_ERROR`.
 *
 * `missing: 'allow'` is for the shelf arrays (`itemIds`, `filterConfig`).
 * They are plain arrays, not foreign keys, and nothing removes an id from
 * them when its row is deleted. So a shelf the client saves may still name
 * a deleted item, and refusing that would refuse the user's own edit.
 *
 * A repeated id is not refused here: what a repeat does to the write is the
 * write's business (for `ItemTag` it is a `P2002`, as before). The ids are
 * not de-duplicated first. `id IN (...)` matches each row once however often
 * its id is listed, and the check below compares id SETS, not counts, so a
 * repeat changes neither query's answer. (Task 3.7 had a `new Set(ids)` here
 * and a test that "proved" it; the test passed without it, so both went.)
 *
 * Costs one query when every id is the household's, and two otherwise. No
 * call site compares a `householdId`.
 */
export async function requireCatalogIds(
  ctx: Context,
  householdId: string,
  model: CatalogModel,
  ids: readonly string[],
  options: { missing?: 'refuse' | 'allow' } = {},
): Promise<void> {
  requireAuth(ctx)
  if (ids.length === 0) return

  const delegate = catalogDelegate(model)
  const own = await delegate.findMany({
    where: { id: { in: [...ids] }, householdId },
    select: { id: true },
  })
  const ownIds = new Set(own.map((row) => row.id))
  const rest = ids.filter((id) => !ownIds.has(id))
  if (rest.length === 0) return

  // UNSCOPED on purpose: "is this id held by any row" tells a stranger's id
  // from one no row holds. Only `id` is selected.
  const taken = await delegate.findMany({ where: { id: { in: rest } }, select: { id: true } })
  if (taken.length > 0) throw forbidden()
  if (options.missing === 'allow') return
  throw new GraphQLError(`No ${CATALOG_LABEL[model]} matches one of the ids given`, {
    extensions: { code: 'BAD_USER_INPUT' },
  })
}

/** Every built-in key of each reference kind, retired keys included. */
const BUILT_IN_KEYS: Record<ReferenceKind, ReadonlySet<string>> = {
  nutrient: new Set(BUILT_IN_REFERENCE.nutrients.map((row) => row.key)),
  effect: new Set(BUILT_IN_REFERENCE.effects.map((row) => row.key)),
  nutrientEffect: new Set(BUILT_IN_REFERENCE.nutrientEffects.map((row) => row.key)),
}

/**
 * Refuse unless every key in `keys` names a built-in row of `kind` (catalog
 * templates design 10.6, plan PR N1b). The built-in rows are code, not
 * database rows, so a write that points at one by its key (an item link, an
 * own link, a household version) checks it here, not with a foreign key.
 *
 * | A key is | Result |
 * |---|---|
 * | a built-in key of `kind`, retired or not | passes |
 * | anything else, a key of another kind too | `BAD_USER_INPUT`, `extensions.reason` `REFERENCE_KEY_UNKNOWN` |
 *
 * A retired key passes: a retired row stays in the data, and the rows that
 * point to it still read (design 10.2.1). It is not a role check: the
 * mutation checks the role first. Called by the writers of plan PR N1c-1
 * (resolvers/reference.resolver.ts).
 */
export function requireReferenceKeys(kind: ReferenceKind, keys: readonly string[]): void {
  const known = BUILT_IN_KEYS[kind]
  const unknown = keys.filter((key) => !known.has(key))
  if (unknown.length === 0) return
  throw new GraphQLError(`No built-in ${kind} has the key ${JSON.stringify(unknown[0])}`, {
    extensions: { code: 'BAD_USER_INPUT', reason: 'REFERENCE_KEY_UNKNOWN' },
  })
}
