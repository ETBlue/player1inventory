# Households and authorization: as built

> Moved verbatim from the root `CLAUDE.md` on 2026-12-06, to make that file shorter. The
> rules stay in the root `CLAUDE.md` in short form. This file keeps the full text: history,
> measurements, per-phase tables and examples. Counts and dates below were true when written.
> Measure again before you quote them. Words like "above" and "below" point inside the old
> root `CLAUDE.md`; most of those sections are now in this file or in its sibling files listed
> in the root `CLAUDE.md`.

## Authorization (cloud)

**All of H3a, H3b, H3c-1, H3c-2, H4, H5a, H5b, H5c, H6a, H6b, H7a and H7b are deployed to
production** (2026-11-23, release #403, merge `16929909`). Where a paragraph below says
"merged into `develop` … not deployed", it describes the state before that release.

> See `docs/global/permissions/2026-10-04-households-design.md` (which replaces the role table of `docs/global/permissions/2026-08-29-design-location-rbac.md`). Rights come from roles, not from having created the row. **Households are built in H3a** (merged into `develop` in #375, not deployed; deploy steps in `docs/global/backend/2026-11-11-deploy-runbook-households-h3a.md`). **Shared carts are built in H3b** (merged into `develop` in #377, not deployed; deploy steps in `docs/global/backend/2026-11-15-deploy-runbook-households-h3b.md`): a cart belongs to its location, every cart read and write is scoped by location role, `Cart.userId` is dropped, and `CartItem.userId` means only "added by". **Import and export are built in H4** (merged into `develop` in #382, merge `bf87e839`, not deployed; deploy steps in `docs/global/backend/2026-11-17-deploy-runbook-households-h4.md`). H4 needs the **server before the web**, the opposite of H3a; that runbook says how the two rules fit in one release. Each person still has exactly one household until H5b (invites), so nothing is shared yet in production.
>
> **Roles in the web, read-only views and empty households are built in H5a** (merged into `develop` in #384, merge `4307d30a`, 2026-11-18; not deployed; plan `docs/global/permissions/2026-11-17-households-plan-h5.md`; deploy notes in section 8 of the H4 runbook). **The households release deploys the SERVER first, then the web** (owner decision 2026-11-17, option 4; runbook section 8.3). For that, the server kept a one-release shim, removed since 2026-11-25: see *The old-bundle shim is removed* below. What H5a adds:
>
> | Part | What |
> |---|---|
> | `Location.myRole` | the caller's counted location role there, or `null`. `GetLocations` and the three location mutations select it, so the web knows every location role (task F.1) |
> | `Location.hasOrganizer` | `false` when no organizer of the location is still in the household (task F.1) |
> | `householdLocations` | the settings list: every location of the household for an owner or manager (`myRole: null` = "No access"), the switcher's list for a member (tasks F.1, F.3) |
> | `vendorCart` for a `viewer` | an unsaved empty cart instead of `FORBIDDEN`; it creates the cart only for `participant` (task F.2) |
> | `reorderLocations` | refuses a list that is not the household's full set (`BAD_USER_INPUT`, task F.2). **Since H7b task M.3 this row is out of date:** it writes the CALLER's own order, takes any household role, checks the caller's own settings list, and publishes nothing. See the H7b block below |
> | `deleteLocation` | the LAST location can be deleted. `LAST_LOCATION` is gone (decision H13 lifted, task F.7). `lockHousehold` is still taken first |
> | `createVendor(locationId:)` | optional. With no location the vendor is written with no cart. `""` is not "no location": it is refused like any unknown id |
> | web: `usePermissions()` | one hook for "may I edit the catalog" and "may I edit this location" (`apps/web/src/hooks/CLAUDE.md`). It hides controls only; the server checks every write |
> | web: read-only views | a household `member` sees the catalog read-only; a location `viewer` sees that location's stock, carts and cooking read-only; the switcher shows **View only** (`apps/web/src/routes/CLAUDE.md`, *Read-only views by role*) |
> | web: no locations | `NoLocationsGate` shows "You have no locations in this household yet" on Pantry, Shopping, a cart, Cooking and the item Stock and log tabs. A cloud write that needs a location throws `NoCloudLocationError` before anything is sent (`useRequiredCloudLocationId`) |
> | E2E: a browser per user | `newUserContext(browser, userId)` (`e2e/helpers/userContext.ts`) makes a context that acts as `userId`; see *E2E* below and `e2e/CLAUDE.md` |
>
> | Role ladder | Names, weakest first | Governs |
> |---|---|---|
> | `HouseholdRole` (Prisma enum) | `member`, `manager`, `owner` | the catalog, the household and its locations list |
> | `LocationRole` (Prisma enum) | `viewer`, `participant`, `organizer` | one location's stock, carts and logs |
>
> All checks go through `apps/server/src/lib/authz.ts`:
>
> | Helper | What it does |
> |---|---|
> | `requireHousehold(ctx)` | the caller's household id. Also first sign-in: it calls `ensureHousehold` (`lib/household.ts`), which makes the household and its first location, "Home", once, guarded by the `User.householdSetupAt` claim. Since H5b task G.2 a person in several households gets one fixed answer (decision T14): `User.activeHouseholdId` while they are still a member there, else the oldest membership by `joinedAt`, then `householdId`. One `user.findUnique` on the common path. **Since H7a task L.1 it also compares** that id with `ctx.shownHouseholdId` (the `x-household-id` header, the household the tab shows) and throws `HOUSEHOLD_CHANGED` when they differ (owner decision O21). No header: no compare. `requireHousehold(ctx, { ignoreShown: true })` skips the compare; only the `household` query uses it |
> | `requireHouseholdRole(ctx, householdId, role, db?)` | refuses with `FORBIDDEN` unless the caller's household role is `role` or stronger. Inside an interactive transaction pass its `tx` as `db` (since H5b task G.5), so the read uses the transaction's connection |
> | `requireCatalogRole(ctx, role)` | both of the above; returns the household id. Catalog reads ask `member`, writes `manager` |
> | `requireLocationRole(ctx, locationId, role)` | refuses unless the caller has `role` or stronger on that location. A location role counts only while the matching `HouseholdMember` row exists (decision H18) |
> | `locationIdsWithRole(ctx, role?, { householdId }?)` | every location the caller has a counted role on, optionally only in one household (since H4 task E.1). Use it for a read across locations; never write a new membership query. The five reads behind an export (`locations`, `inventoryLogs`, `allCarts`, `allCartItems`, `allItemStocks`) pass `{ householdId: await requireHousehold(ctx) }` since H4 task E.5, so they give one household only. Since H5 task F.2 so do `cartItemCountByItem` (with no `locationId`) and `itemStocksForItem`; the copy-on-add of `addItemToLocation` and `checkout` passes the TARGET location's household (`householdOfLocation`), not the caller's |
> | `locationRolesByLocation(ctx, householdId)` | the caller's counted role on each location of ONE household, as a `Map`. Read once per household per request (`ctx.requestCache.locationRoles`). `Location.myRole` reads it (since H5 task F.1) |
> | `locationIdsWithOrganizer(ctx, householdId)` | the locations of one household with an organizer who is still in it (decision H18 applied to the ORGANIZER, through `countedOrganizerIn`) and whose account is not deleted (`User.deletedAt` is null; households H6b task K.2, decision T61). Cached the same way. `Location.hasOrganizer` reads it (since H5 task F.1) |
> | `forgetLocationRoles(ctx)` | clears both role caches above. **No resolver calls it.** `forgetRolesAroundEach` (`lib/mutationRoleCache.ts`) wraps the whole `Mutation` map in `resolvers/index.ts` and calls it before and after EVERY root mutation field, also when the field throws. The root fields of one mutation share the cache, so without it `a: createLocation … b: createLocation …` gives `b` `myRole: null`. A new writer of a `LocationMember` or `HouseholdMember` row (H5b's join, remove, leave) needs nothing extra. `lib/mutationRoleCache.test.ts` calls every `Mutation` field of the executable schema with no user and fails if one leaves a cache filled. That proves only that at least one forget runs for each field (every field is wrapped): with no user a field throws before it reads anything, so the forget before OR the one after is enough. The before half, the after half and the throw case are pinned by their own unit tests of `forgetRolesAroundEach` in the same file. (Between the review of H5 task F.1 and the review of F.2, five resolvers called it by hand and a SOURCE-TEXT guard, `role-cache.guard.test.ts`, checked them. The guard missed a write through a helper, a call that was only a comment, and more, so it was replaced.) Since H5b task G.2 it also forgets `householdId` (decision T15): a join, leave, removal or create changes the caller's household, so a later root field must read it again. So a household pinned on `requestCache` holds for a query but NOT for a `Mutation` field; a test that needs one person to act in one of two households sets `User.activeHouseholdId` instead (`world.setActiveHousehold` in `src/test/householdWorld.ts`) |
> | `roleAtLeast(role, min)` | `true` when a location role is `min` or stronger. For a resolver that asks a low role and does more for a higher one: `vendorCart` asks `viewer` and creates a missing cart only for `participant` (since H5 task F.2) |
> | `requireLocationInHousehold(ctx, locationId, householdId)` | the location is in that household (one scoped read, `FORBIDDEN` otherwise). Since H4 task E.1. A person in two households holds roles in both, so `requireLocationRole` alone cannot say which household a location is in |
> | `requireLocationItems(ctx, locationId, itemIds)` | every item is in the location's household. Call it AFTER `requireLocationRole` |
> | `requireLocationsInOneHousehold(ctx, locationIds, role)` | the role on EVERY location, and all in ONE household; returns its id. A role refusal is `FORBIDDEN` and wins; two households is `BAD_USER_INPUT`, reason `OTHER_HOUSEHOLD`. One round trip. Since move stock M1 (`moveStock`) |
> | `requireCatalogIds(ctx, householdId, model, ids)` | every id a write attaches is in the household (#273) |
> | `requireLocationOrganizerOrManager(ctx, locationId, householdId, db?)` | location `organizer`, or household `manager` / `owner` who ALSO has a counted role on the location; `FORBIDDEN` otherwise, the same error for every refusal (cart description plan PR 1, decision Q5). A household role alone does not count. It does not check that the location is in `householdId`: run `requireLocationInHousehold` first. Pass `tx` as `db` inside a transaction |
> | `requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)` | see the next paragraphs. The fourth argument is the household the write goes INTO, since H4 task E.1 |
>
> **Invites, join, members and the no-household screen are built in H5b** (merged into
> `develop` as #385, merge `938fa2aa`, 2026-11-18; not deployed; plan
> `docs/global/permissions/2026-11-18-households-plan-h5b.md`; deploy notes in section 9 of
> the H4 runbook). One migration, `20261118000000_add_household_invites` (table
> `HouseholdInvite`, column `User.activeHouseholdId`), deploys with the server. Since H5b a
> person CAN be in two households. What H5b adds:
>
> | Part | What |
> |---|---|
> | which household (decision T14) | `requireHousehold` picks `User.activeHouseholdId` while the person is still a member there, else the oldest membership. See `requireHousehold` in the table above |
> | one lock order (decision T16) | the `User` row (`lockUser`) before any household row (`lockHouseholds`, sorted by id). See *Joining a household* below |
> | 3 queries | `householdInvites` (owner and manager; a manager sees `member` invites only, O15-A). The `token` is on the `HouseholdInvite` type only, so only this query and the `createInvite` answer carry it, `invitePreview(token)` (`requireAuth` only, never throws for a token: `status` is `VALID`, `ALREADY_MEMBER` or `INVALID`, and `INVALID` carries no name), `householdMembers` (any household role; no e-mail until 2026-12-09, then `HouseholdPerson.email` for every role, PR #580) |
> | 7 mutations | `createInvite` and `revokeInvite` (`resolvers/invite.resolver.ts`, task G.3), `joinHousehold` (G.4), `setHouseholdRole`, `removeMember`, `leaveHousehold`, `createHousehold` (`resolvers/household.resolver.ts`, G.5). All seven publish household-level `LOCATION` after the commit (decision T19), so the live guard holds **69** fields. `revokeInvite` answers `false`, not an error, for every invite this caller may not revoke (unknown, another household's, used, revoked, or a `manager` invite for a manager) |
> | refusals (decision T18) | `BAD_USER_INPUT` with `extensions.reason`: `INVITE_INVALID` (one answer for unknown, expired, used and revoked), `ALREADY_MEMBER`, `ALREADY_IN_HOUSEHOLD`. Role refusals stay `FORBIDDEN`. A person in no household gets `NO_HOUSEHOLD` (a `GraphQLError` code). (Not households: since 2026-11-26 a recipe write that attaches a non-consumable item, and `consumeRecipes` with one, give `BAD_USER_INPUT` with reason `NOT_CONSUMABLE`; see `apps/server/src/lib/consumable.ts`) |
> | web: the household guard | `HouseholdChangeGuard` (`apps/web/src/apollo/householdGuard.ts`, decision T23) clears the Apollo cache and reloads when the server answers another household id. It cannot see a move into NO household; `NoHouseholdGate` clears the cache then. See `apps/web/src/routes/CLAUDE.md`, *Join Page* and *No household* |
> | web: pages | `/join/$token`, `/sign-in?redirect=` and `/sign-up?redirect=` (`safeRedirectPath`; `/sign-up` since 2026-11-23, `docs/global/bugs/2026-11-23-bug-join-redirect-lost-on-sign-up.md`), `/settings/household/members` (cloud only), the no-household screen (`apps/web/src/routes/settings/CLAUDE.md`, `apps/web/src/components/CLAUDE.md`) |
> | E2E | `household-invites.spec.ts`, 8 cloud tests; see *E2E* below and `e2e/CLAUDE.md` |
>
> **Joining a household (households H5b task G.4).** `joinHousehold(token)` in
> `resolvers/invite.resolver.ts` is one transaction, and it never calls `requireHousehold`
> (decision T22). Two rules from it hold for every later writer:
>
> | Rule | Why |
> |---|---|
> | **One lock order: `lockUser` (the `User` row) first, then household rows, sorted by id (`lockHouseholds`).** Only `joinHousehold` and `createHousehold` take `lockUser`. Never write a `User` row after a household lock unless `lockUser` is already held. **One write breaks this and cannot be avoided: deleting a household also writes every `User` row that names it**, because `User.activeHouseholdId` is `onDelete: SetNull` and a person who left or was removed still names it. So `joinHousehold` retries its whole transaction ONCE on Prisma's `P2034` (`retryOnceOnConflict` in `resolvers/invite.resolver.ts`) | locks taken in opposite orders give a Postgres deadlock (`40P01`), which Prisma reports as `P2034`. The helpers are in `lib/household.ts` |
> | **`joinHousehold` locks every household it may delete**, in the same sorted call as the household it joins | without it, a person joining the joiner's empty own household at the same moment could commit between the "is it empty" check and the delete, and lose their new membership with it |
> | **`joinHousehold` sets the first sign-in claim** (`User.householdSetupAt`) when it is still null | a person can join before any request made them a household. Without the claim, after a later leave or removal `ensureHousehold` would make them a new household instead of answering `NO_HOUSEHOLD` |
> | **`emptyHouseholdWhere` names two cart keys since the cart description PR 1** | the cart clause is `carts: { every: { items: { none }, description: null, links: { equals: [] } } }`. A cart description and cart links are text a person wrote. The "no vendor" cart has neither, but an import can bring a cart row of a vendor the household does not hold. `householdFake` models both keys (`description`, and `links` with `equals`). The `Json` `equals: []` filter was checked by a manual query on the local E2E database (design R2), not by a lasting test |
> | **A new model that belongs to a household or a location must be added to `emptyHouseholdWhere`** (`lib/invite.ts`) | the join deletes the joiner's own household when that `where` matches (decision T21). A household holding only data of a model the `where` does not name would be deleted |
>
> The fakes model that `where`: `householdFake` throws on any key of it that it does not
> model, and reads the other models' rows from `householdWorld`'s `contents` store
> (`world.contents.rows`). A test that `extend`s the world with its own `item` or `cart`
> model must ALSO put rows in `contents`, or the "is it empty" check will not see them.
>
> **Members, roles, leaving and creating (households H5b task G.5).** In
> `resolvers/household.resolver.ts`, tested in `household-members.resolver.test.ts`:
>
> | Field | Who | What it does |
> |---|---|---|
> | `householdMembers` | any household role (owner decision O13-A) | every person whose account is not deleted (since households H6b task K.2, decision T61; the Add person list is built from it): `userId`, `displayName`, `role`, `joinedAt`, `isMe`, and since households H5c task H.2 `hasLocationRole` (`true` when the person has a counted role on at least one location of this household; one read for the whole list, decision T40). Owner first, then by `joinedAt`, then by `userId`. `HouseholdPerson` had NO e-mail field until 2026-12-09; since then `email` (nullable) is a field resolver, read only when a query asks for it, for every household role (PR #580). The name read still selects `{ id, displayName }` only. `setHouseholdRole` returns a `HouseholdPerson` too, so it reads `hasLocationRole` the same way, after the commit |
> | `setHouseholdRole(userId, role)` | owner | `member` ↔ `manager`. `role: owner` and the owner's own row are `BAD_USER_INPUT`; a person not in the household is `FORBIDDEN`. The same role again changes no member row and publishes nothing (the lock's `UPDATE` still moves `Household.updatedAt`). Location roles and open invites stay (a demote is not a removal; owner decision O20) |
> | `removeMember(userId)` | owner: anyone but themself (`BAD_USER_INPUT`); manager: only a `member` | deletes the person's `LocationMember` rows on THIS household's locations, revokes every open invite of THIS household they made (owner decision O20, which replaced O18-A; decision T30), then deletes their member row (decision T11). All in one transaction |
> | `leaveHousehold` | manager or member; the owner gets `BAD_USER_INPUT` | the same deletes and the same invite revoke, for the household the caller acts in |
> | `createHousehold(name)` | a person in NO household (owner decision O16-A); else `BAD_USER_INPUT`, `extensions.reason` `ALREADY_IN_HOUSEHOLD` | `lockUser`, the first sign-in claim, the membership count, then `createHouseholdFor` (`lib/household.ts`, shared with first sign-in), then `activeHouseholdId`. It never calls `requireHousehold` (decision T22) |
>
> The first three take the household lock first (`lockHouseholdOrForbid` in `lib/household.ts`,
> which uses `lockHouseholds`;
> a household deleted since `requireHousehold` found it gives `FORBIDDEN`, not Prisma's
> `P2025`) and NEVER write a `User` row (decision T16), so
> the person's `activeHouseholdId` may still name the household they left. `ensureHousehold`
> ignores it, because it requires a current membership. They read the caller's role with
> `requireHouseholdRole(ctx, householdId, role, tx)`: the optional fourth argument makes the
> read use the transaction's own connection, not a second one from the pool. The test file
> gives the global `prisma` mock its own copy of each model object over the same stores, so a
> spy on `prisma.householdMember` sees only reads outside a transaction (a read that forgot
> `tx`), and a spy on `world.client.householdMember` only reads through `tx`. All four
> publish household-level `LOCATION` after the commit. **A removed or leaving person's open
> tabs do not hear it**: `shouldDeliver` checks membership, and they are no longer members
> (tested; the H5a known gap is still open). Their next request shows the right screen.
>
> **The location people page is built in H5c** (merged into `develop` as #391, merge
> `7dbaeca9`, 2026-11-20; branched from `develop` at `712f76f6`; not deployed; plan
> `docs/global/permissions/2026-11-19-households-plan-h5c.md`; deploy notes in section 10 of
> the H4 runbook). No migration. The new web bundle selects a new query and a new field, so
> the **server deploys before the web**. What H5c adds:
>
> | Part | What |
> |---|---|
> | the rule (decision T33) | ONE pure function, `canChangeLocationRole({ householdRole, callerRole, from, to })` in `packages/types/src/locationRoles.ts`. A household owner or manager may make any change, to anyone, themselves too. A location organizer may give, change and remove `participant` and `viewer` only, never `organizer`, and never their own organizer row. The TARGET's household role does not count (owner decision O30-A). The server check and the web's buttons both call it. The location ladder (`LOCATION_ROLE_RANK`, `locationRoleAtLeast`) lives in the same file, and `lib/authz.ts` and `apps/web/src/lib/locationRole.ts` use it instead of their own copies (task H.1) |
> | `locationRoleOf(ctx, locationId, db?)` | `lib/authz.ts`, task H.1. The caller's counted role on a location, or `null`. Unlike `requireLocationRole` it does not refuse: "no role" is a valid input to the rule. It does not check WHICH household the location is in, so a caller that must stay in one household checks that first |
> | 1 query | `locationPeople(locationId)` (`resolvers/location.resolver.ts`, task H.2): every person with a COUNTED role on the location (decision H18 applied to each row; since households H6b task K.2 also not a deleted account), organizers first, then by name, then by id; `userId`, `displayName`, `role`, `isMe`, no e-mail. Who may read it (owner decision O24-A): anyone with a role there, and every household owner and manager, also on a No access location. They get names and roles only, never the location's stock, carts or logs. Anyone else, another household's location and an unknown id all get the same `FORBIDDEN` |
> | 1 field | `HouseholdPerson.hasLocationRole` (task H.2), for the "No location roles" mark on the Members page (owner decision O28-A). See the `householdMembers` row above |
> | 3 mutations | `setLocationRole(locationId, userId, role)`, `removeLocationRole(locationId, userId)`, `leaveLocation(locationId)` (`resolvers/location.resolver.ts`, task H.3). Each takes the household lock FIRST (`lockHouseholdOrForbid`, moved from `household.resolver.ts` to `lib/household.ts` in task H.1), then reads the location, the caller's roles and the target's membership through `tx` (decision T34). Only a location of the household the caller acts in (decision T35). Each publishes ONE household-level `LOCATION` after the commit, and only when something changed (decision T36), so the live guard holds **72** fields |
> | "nothing to do" (decision T38) | `setLocationRole` with the role the person already has: no write, no event, the row comes back. `removeLocationRole` with no role row: `false`, but only to a caller who may read the location's people (O24-A); anyone else gets `FORBIDDEN`, so the answer cannot tell them who has a role. `leaveLocation` with no role: `false` |
> | what a remove deletes (decision T42) | ONE `LocationMember` row. Carts, cart rows, stock and logs stay. Any role may leave, the only organizer too (owner decision O25-A); the location then shows **No organizer** |
> | the race with `removeMember` | both writes take the household lock, so a role given at the same moment as a removal waits, then finds the person is not a member and refuses. Proved by call order in `location-people.resolver.test.ts` only: the Prisma fake has no row lock |
> | web | the page `/settings/household/locations/$id` (cloud only; local mode redirects to the list), the name links on Settings › Locations, the Members page mark, the hooks in `hooks/useLocationPeople.ts`, `usePermissions().canOpenLocationPage` and `.canChangeRole`, and a toast when a tab loses its active location (owner decision O27-A). See `apps/web/src/routes/settings/household/locations/CLAUDE.md`, `apps/web/src/hooks/CLAUDE.md` and `apps/web/src/routes/CLAUDE.md` |
> | E2E | `location-people.spec.ts`, 9 cloud tests, up to two browsers; see `e2e/CLAUDE.md` |
>
> **`refetchAfterWrite` now waits for each read on its own** (`apps/web/src/apollo/refetchAfterWrite.ts`,
> fixed in task H.4). It waited for `client.refetchQueries()`, which is a `Promise.all`, so it
> stopped waiting at the FIRST read that failed. After a participant leaves a location the
> `LocationPeople` read is always `FORBIDDEN`, so `leave()` resolved and `isPending` went
> false about 100 ms before `GetLocations` landed. It now waits for every read, and still
> never rejects. This is a shared helper, so it changes the 7 older write hooks too, but only
> when one read fails while another is still open. Tested in
> `apps/web/src/apollo/refetchAfterWrite.test.ts`.
>
> **The activity log, the purges and the danger zones are built in H6a** (on
> `feature/households-h6a`, from `develop` at `7dbaeca9`; merged into `develop` (2026-11-20, #392, merge `c0f096ed`), not deployed; plan
> `docs/global/permissions/2026-11-20-households-plan-h6.md`, tasks J.1 to J.9; deploy notes
> in section 11 of the H4 runbook). **One additive migration**,
> `20261120000000_add_household_activity`: one enum (`ActivityAction`, 19 values, H6b's six
> included) and one table (`HouseholdActivity`). It deploys with the server, and the
> **server deploys before the web**. Owner decisions O32 to O39: all A. What H6a adds:
>
> | Part | What |
> |---|---|
> | the table (decision T46) | `HouseholdActivity`: `id`, `householdId` (the ONLY foreign key, `ON DELETE CASCADE`), `actorId`, `action`, `targetUserId?`, `locationId?`, `details` (JSONB), `createdAt`. `actorId`, `targetUserId` and `locationId` have NO foreign key on purpose: a log row must outlive the person and the location it names, and a key to `User` would block `/e2e/cleanup`. A location's name is stored in `details` when the row is written. Index `(householdId, createdAt DESC, id)`. No retention limit (T48). It is NOT in `emptyHouseholdWhere` (T49): a household holding only log rows is still "empty" for a join |
> | `recordActivity(tx, entry)` (decision T47) | `apps/server/src/lib/activity.ts`, the ONLY writer. It takes the transaction client, never the global `prisma`, and every logged write calls it as the LAST step of its own transaction. So a log row for a change that rolled back cannot exist. `createInvite` and `revokeInvite` became interactive transactions for this |
> | what is logged (decision T51, task J.2) | the 3 location role writes, `setHouseholdRole`, `createInvite`, `revokeInvite`, `joinHousehold`, `leaveHousehold`, `removeMember`, `clearAllData`, the 2 new purges and `recordImport`. NOT logged: `createLocation`'s organizer row for its creator, `createHousehold`, renames, item and stock writes (those are in `InventoryLog`). `deleteHousehold` writes no row: the cascade deletes the log with the household |
> | 1 query (decisions T53, T54, task J.3) | `householdActivity(before: ID, first: Int)` (`resolvers/activity.resolver.ts`, `schema/activity.graphql`). Owner or manager of the caller's household; anyone else `FORBIDDEN`. Since 2026-12-09 every household role (`requireHouseholdRole(…, 'member')`, PR #580). A `member` reads only the entries with no `locationId` and the entries of locations where they hold a counted role (`locationIdsWithRole(ctx, 'viewer', { householdId })`), filtered in the query's `where` before `take`, so pages stay full and the cursor works (owner answer, review of #580). An owner or a manager reads every entry. Newest first by `(createdAt, id)`. `first` defaults to 50, at most 200; 0 or less is `BAD_USER_INPUT`, and so is an unknown or another household's `before`. Each `HouseholdActivityEntry` has typed fields (`actorName`, `actorIsMe`, `actorDeleted`, `targetName`, `targetIsMe`, `targetDeleted`, `locationName`, `fromRole`, `toRole`, `householdRole`, `count`, `importCounts`); the web builds one translated sentence from them. A deleted account shows its stored name with "(deleted account)" after it (O35-A) |
> | 4 mutations (decision T55, owner decisions O33, O34, O38, tasks J.2 and J.4) | `deleteAllLocations` (owner; every location of the household goes, with its stock, carts, logs and role rows; the catalog stays; no new "Home", O34-A). `removeAllLocationItems(locationId)` (organizer of that location, in the household the caller acts in; deletes its `ItemStock` rows and the `CartItem` rows of its carts; keeps the `Cart` rows with `lastPurchasedAt`, the logs and the roles). `deleteHousehold` (owner; the household and all its data, O38-A). `recordImport(counts: ImportCountsInput!)` (owner or manager; one `IMPORT` row per import, O33-A; the web calls it once at the end of `importCloudData`. Since notes PR 3 it takes an optional `locationNotes` count: a `null` or missing count is not checked and not stored, and `ActivityImportCounts.locationNotes` reads null for a row without it). The two purges answer `false`, with no log row and no event, when there was nothing to delete |
> | one ordered delete (decision T64) | `deleteHouseholdData(tx, householdId)` in `lib/household.ts`: the fourteen `deleteMany` of a household's data, `tag` before `tagType` (`Tag.type` is `NoAction`). `clearAllData` and `deleteHousehold` both call it. `verify-migration.ts` keeps a copy |
> | the lock order (decision T52) | `clearAllData`, `renameHousehold`, `deleteAllLocations`, `deleteHousehold` and `deleteLocation` take `lockHouseholdOrForbid` FIRST in their transaction, and read the caller's role AFTER it, through `tx`. So a household deleted since `requireHousehold` gives `FORBIDDEN`, not Prisma's raw `P2025` (the H5b known gap), and a role taken away at the same moment is seen. `removeAllLocationItems` takes the same lock and reads the location and the role through `tx` (`locationRoleOf(ctx, id, tx)`) |
> | `deleteHousehold` and the `User` rows | it clears every `User.activeHouseholdId` that names the household BEFORE it takes the household lock, so the order "User rows, then households" (decision T16) still holds, and it retries once on `P2034`. It also checks the owner role EARLY, with the global client, before the transaction, so a manager or member never writes another person's `User` row. The check after the lock is still the one that counts |
> | live events (decision T57) | `deleteAllLocations` publishes household-level `LOCATION`. `removeAllLocationItems` publishes `STOCK` and `CART` at that location, each only when it changed rows. `recordImport` and `deleteHousehold` publish nothing (in `publishesNothing`; after a household delete nobody is a member, so an event would reach nobody). The web's `HouseholdActivity` query refetches on `LOCATION`, `CATALOG`, `STOCK` and `CART` |
> | web (tasks J.5 to J.7) | the page `/settings/household/activity` (cloud only, owner and manager; every household role since 2026-12-09, PR #580, a member only the entries of the household and of their own locations; `ActivityList`), an **Activity** item in the household sidebar and the mobile accordion, a danger zone on the household page (`HouseholdDangerZone`: **Clear household**, **Delete all locations**, **Delete household**, owner only) and one on the location people page (`LocationDangerZone`: **Remove all items**, organizer only). Every purge asks for the household or location name, typed exactly (the web only, T56; `DeleteButton`'s new typed-name mode). Hooks: `useHouseholdActivity`, `usePurges.ts`; `usePermissions().canReadActivity`, `.canPurgeHousehold`, `.canRemoveAllItems(locationId)`. See `apps/web/src/hooks/CLAUDE.md`, `apps/web/src/components/CLAUDE.md` and `apps/web/src/routes/settings/CLAUDE.md` |
> | E2E (task J.8) | `household-activity-purges.spec.ts` (7 cloud tests, up to two browsers), 2 more tests in `purge-two-households.spec.ts` (the new purges with two households, on real SQL), and an activity row read back in `cleanup-endpoint.spec.ts`. See `e2e/CLAUDE.md` |
>
> **Counts after H6a**, measured 2026-11-20 on `feature/households-h6a`. Count them again
> rather than quote them:
>
> | Count | Value | Command |
> |---|---|---|
> | live guard fields | **76**: 74 in `publishes`, 2 in `publishesNothing` (`recordImport`, `deleteHousehold`) | `awk '/^const publishes: /,/^}/' apps/server/src/resolvers/live-publish.guard.test.ts \| grep -cE '^  [a-zA-Z]+: \{'` gives the `publishes` part only (74 then). See the H6b table below for both commands |
> | models `/e2e/cleanup` deletes | **20** | `grep -cE '^ +DELETE FROM "' apps/server/src/lib/e2eCleanupSql.ts` (since E2E speed plan task S.2; the old `grep -o 'prisma\.[a-zA-Z]*\.deleteMany' apps/server/src/lib/e2eCleanup.ts` command now prints 0) |
> | `await requireCatalogRole(ctx, 'manager')` in `import.resolver.ts` | **23**: the 22 bulk import mutations and `recordImport` | `grep -c "await requireCatalogRole(ctx, 'manager')" apps/server/src/resolvers/import.resolver.ts` |
> | `.graphql` schema files | **14** (`activity.graphql` is new) | `ls apps/server/src/schema/*.graphql \| wc -l` |
>
> **Transfer, the hand-over and deleted accounts are built in H6b** (on
> `feature/households-h6b`, from `develop` after H6a #392; **merged into `develop` (2026-11-21, #393, merge `9701ddff`), not deployed**; plan
> `docs/global/permissions/2026-11-20-households-plan-h6.md`, tasks K.0 to K.9; deploy notes
> in section 12 of the H4 runbook). **One additive migration**,
> `20261120100000_add_ownership_offers`: one enum (`OfferKind`: `transfer`, `handover`) and
> one table (`OwnershipOffer`). It deploys with the server, and the **server deploys before
> the web**. Owner decisions O40 to O48. What H6b adds:
>
> | Part | What |
> |---|---|
> | the table (decision T58, task K.1) | `OwnershipOffer`: `id`, `householdId` (`ON DELETE CASCADE`), `toUserId` (a foreign key to `User`, `ON DELETE CASCADE`, so `/e2e/cleanup` can delete a `User` row), `fromUserId` (NO foreign key: the offer outlives the person who made it), `kind`, `createdAt`, `dismissedAt`. Unique `(householdId, toUserId)`: one offer per person per household. NOT in `emptyHouseholdWhere` (T49). `Household.ownerGoneAt` is older (H3a); H6b is the first code that writes it |
> | `schema/ownership.graphql` (task K.3) | type `OwnershipOffer` (`householdName`, `toName`, `fromName`; names only, no e-mail), `Household.hasOwner` and `Household.pendingTransfer` (owner only, else `null`; every household role since 2026-12-09, PR #580, and only the owner may cancel), the query `myOwnershipOffers` (offers TO the caller in EVERY household they are in, dismissed ones too) |
> | 5 mutations (`resolvers/ownership.resolver.ts`, T59) | `offerOwnership(userId)` (owner; replaces any other open transfer offer), `cancelOwnershipOffer` (owner; `false` when none), `acceptOwnershipOffer(id)` (only the offer's `toUserId`; demotes the old owner to `manager` FIRST, then promotes, then sets `Household.ownerId` and clears `ownerGoneAt`, then deletes every offer of the household), `declineOwnershipOffer(id)`, `dismissOwnershipOffer(id)` (the banner's "Not now": sets `dismissedAt`, the offer stays). Each write takes `lockHouseholdOrForbid` first and reads the role and the offer through `tx`. Accept, decline and dismiss read the offer once BEFORE the lock, only to learn which household to lock; an offer gone at that read is `FORBIDDEN` (the same as an unknown id), an offer gone between that read and the lock is `OFFER_GONE` (accept) or `false`. The first four publish household-level `LOCATION`; `dismissOwnershipOffer` is in `publishesNothing` |
> | `lib/handover.ts` (tasks K.3, K.4, K.4b) | `removeFromHousehold` (moved from `household.resolver.ts`; also deletes offers TO the person), `startHandover` (the design's table, live accounts only), `restartHandoverIfNeeded` (T62: when the last hand-over offer goes and nobody owns the household, the next people get offers), `handOverDeletedAccount` |
> | the hand-over on `user.deleted` (T60, task K.4) | `handleClerkEvent` (`lib/clerkWebhook.ts`): ONE transaction, retried once on `P2034`. First the `User` upsert (the `lockUser` of T16; `deletedAt` is set only when still null, so a repeated event keeps the first date), then `handOverDeletedAccount`: `lockHouseholds` on every household of the person, sorted. When no OTHER live person is left in a household (any role), `deleteHouseholdData` and the household delete. Else a manager or member is removed (`ACCOUNT_DELETED`), and an owner's roles go, their open invites are revoked (owner decision O43, task K.4b), `ownerId: null`, `ownerGoneAt: now`, every offer of the household goes, and `startHandover` writes `handover` offers and `HANDOVER_STARTED`. After the commit, one household-level `LOCATION` per household that still exists, with no `sourceClientId`. A second delivery finds no membership and does nothing |
> | a deleted account does not count (T61, task K.2) | `user: { deletedAt: null }` in `countedOrganizerIn` (`lib/authz.ts`, so `Location.hasOrganizer`), in `peopleOfLocation` (`locationPeople`) and in `householdMembers` (and so in the web's Add person list). `roleOfPerson` is NOT filtered on purpose: a role write must see the row that is really there |
> | the last person leaves (owner decision O37-A, task K.3) | `leaveHousehold` deletes the household with `deleteHouseholdData` when no OTHER live person is left. The rule is "no other live person", not "no owner". It retries once on `P2034` |
> | owner texts (task K.3) | the owner's leave: "Transfer ownership first."; `setHouseholdRole(role: owner)`: "Use Transfer ownership." (both `BAD_USER_INPUT`) |
> | web (tasks K.0, K.5 to K.7b) | `OwnershipOfferBanner` in `__root.tsx` (cloud only; Accept and Decline for a transfer, Accept and **Not now** for a hand-over), the Members page (**Transfer ownership** with a confirm, "Waiting for {name} to accept" with **Cancel**, "This household has no owner." with **Become the owner**, the O37-A warning on the last person's Leave, and Leave off until the server has answered the list, O48). Hooks in `hooks/useOwnershipOffers.ts`; `usePermissions().canTransferOwnership`. "Clear & import" in cloud asks for the typed household name (O40, task K.0). See `apps/web/src/components/CLAUDE.md`, `apps/web/src/hooks/CLAUDE.md` and `apps/web/src/routes/settings/CLAUDE.md` |
> | E2E (task K.8) | `household-ownership.spec.ts`, 9 cloud tests, up to two browsers: transfer, decline, the hand-over, a deleted organizer, the deleted only person (the first real-SQL run of `deleteHouseholdData` through the webhook), two accepts at once, the O37-A leave, and two axe scans. `cleanup-endpoint.spec.ts` now seeds a real offer. See `e2e/CLAUDE.md` |
>
> **Counts after H6b**, measured 2026-11-20 on `feature/households-h6b` at `5cd82bf4`.
> Count them again rather than quote them:
>
> | Count | Value | Command |
> |---|---|---|
> | live guard fields in `publishes` | **78** (74 after H6a; the four offer writes) | `awk '/^const publishes: /,/^}/' apps/server/src/resolvers/live-publish.guard.test.ts \| grep -cE '^  [a-zA-Z]+: \{'` |
> | live guard fields in `publishesNothing` | **3**: `recordImport`, `deleteHousehold`, `dismissOwnershipOffer` | `awk '/^const publishesNothing: /,/^}/' apps/server/src/resolvers/live-publish.guard.test.ts \| grep -cE '^  [a-zA-Z]+:'` |
> | models `/e2e/cleanup` deletes | **21** (`OwnershipOffer` is new) | `grep -cE '^ +DELETE FROM "' apps/server/src/lib/e2eCleanupSql.ts` (since E2E speed plan task S.2; the old `grep -o 'prisma\.[a-zA-Z]*\.deleteMany' apps/server/src/lib/e2eCleanup.ts` command now prints 0) |
> | `.graphql` schema files | **15** (`ownership.graphql` is new) | `ls apps/server/src/schema/*.graphql \| wc -l` |
> | migration folders | **20** (this said 21 until 2026-11-23: the old command, `ls apps/server/prisma/migrations \| grep -c _`, also counts the file `migration_lock.toml`) | `ls -d apps/server/prisma/migrations/*/ \| wc -l` |
> | server bundle | **254.0 KiB**, 15 `.graphql` files copied | the `esbuild:` line of `pnpm build` |
> | tests | web **3729 / 364 files**, server **2689 / 85**, `scripts/spec` **70** | `pnpm test` |
> | cloud spec files | **38 of 42** in `e2e/tests/` | the two commands under *Proving a Test Works* |
>
> **The H6a table's live guard row was wrong about its own command.** The `awk` command
> counts the `publishes` list only; it gave 74 at H6a, not 76. The H6a total of 76 was right,
> but only with the `publishesNothing` count added. That is why there are two rows above.
>
> **Household switch, Create new, the stale-tab fix and the copy choice are built in H7a**
> (on `feature/households-h7a`, from `develop` at `9701ddff`; **merged into `develop` (2026-11-22, #394, merge `bf71f485`), not deployed**;
> plan `docs/global/permissions/2026-11-21-households-plan-h7.md`, tasks L.1 to L.7; deploy
> notes in section 13 of the H4 runbook). **No migration.** The new web bundle selects a new
> query and sends a new argument, so the **server deploys before the web**. Owner decisions
> O49 to O57 (O54-B, O57-B, the others A). What H7a adds:
>
> | Part | What |
> |---|---|
> | the shown household (decisions T66, T67, task L.1) | the web sends `x-household-id`, the household THIS PAGE shows (`getShownHouseholdId()` in `apollo/householdGuard.ts`, read once per page load; not `last-household-id` read again, which another tab may have changed). The server reads it with `householdIdFrom` (`src/context.ts`: 1 to 64 characters; a comma or whitespace counts as missing) into `ctx.shownHouseholdId`. `requireHousehold` throws `GraphQLError` code `HOUSEHOLD_CHANGED` when it names another household (exported as `householdChanged()` from `lib/authz.ts`). No call site changed: every catalog read and write, the import mutations and `clearAllData` get the check through `requireHousehold`. No header (`makeGql` in E2E, an old bundle): no compare |
> | 1 query (T69, task L.2) | `myHouseholds: [HouseholdChoice!]!`: `id`, `name`, `role` (the caller's), `isActive`, oldest membership first. Any signed-in person; a person in no household gets `[]`, and no household is made. It does NOT call `requireHousehold` (that runs first sign-in). Its own type, not `Household`, so the Apollo cache does not mix up `role` |
> | 1 mutation (T68) | `setActiveHousehold(householdId)`: `lockUser`, the membership read through `tx` (`FORBIDDEN` when not a member, the same as an unknown id), then `User.activeHouseholdId`. Per person, not per device (O50-A). Does not call `requireHousehold`, so a stale tab can switch. In `publishesNothing`, not logged |
> | 1 argument (T70) | `createHousehold(name, alsoWhenMember: Boolean = false)`. With `true` the membership count is skipped, so a person in a household can make another one. **Switch to… › Create new** sends it; the no-household screen does not, so its guard against two tabs stays |
> | web: the recovery (T72, task L.3) | `householdChangedLink` in `apollo/client.ts` (both the Clerk and the E2E client) calls `recoverFromHouseholdChange()` once per page load: it asks `GetHousehold` (`no-cache`), stores the message in `sessionStorage`, and calls `switchToHousehold`; with `NO_HOUSEHOLD` it calls `forgetHousehold()`. The failed write is NOT sent again. `switchToHousehold` and `forgetHousehold` set the same flag before they clear the cache, so the refetches a clear starts do not start a second recovery. After the reload `HouseholdChangedNotice` (in `__root.tsx`) shows once: "You are now in {household}. This page still showed {oldHousehold}, so it was reloaded. If you were saving a change, it was not saved." (O51-A, wording O56-A) |
> | web: the switch (task L.4) | `HouseholdSwitcher` (**Switch to…**, item 9 of the household sidebar and of the mobile accordion, cloud only) and `CreateHouseholdDialog`. Hooks `useMyHouseholds`, `useSwitchHousehold`, `useCreateAnotherHousehold` (`hooks/useMyHouseholds.ts`). The switch reuses H5b's `switchToHousehold`: it clears the Apollo cache in memory and in `Player1InventoryCloudCache`, removes `active-location-id:cloud`, and loads a page again. Since 2026-11-23 that page is the same settings page (a row page below a section: its list page; anywhere else `/`), and the tab's page history is emptied (`pageAfterSwitch` in `hooks/useMyHouseholds.ts`); before, it was always `/` |
> | web: the copy choice (T73, task L.5) | both copy questions list every household where `canCopyInto(role, strategy)` allows the copy, plus **A new household** (O22-A). A household joined on this device is listed too when the role allows it (O57-B); `migration-skip-households` still stops only the AUTOMATIC question after sign-in (O12-A). Another household: the page moves there first, and the copy runs after the reload (`sessionStorage['copy-into-household']`). No household argument on the import mutations (T71) |
> | E2E (task L.6) | `household-switch.spec.ts`, 6 cloud tests: switch with a cart in the old household, Create new, the stale tab (O21) on real SQL, the copy into a managed household, and two axe scans. See `e2e/CLAUDE.md` |
>
> **Counts after H7a**, measured 2026-11-21 on `feature/households-h7a`. Count them again
> rather than quote them (the commands are in the H6b table above):
>
> | Count | Value |
> |---|---|
> | live guard fields in `publishes` | **78** (unchanged) |
> | live guard fields in `publishesNothing` | **4**: `recordImport`, `deleteHousehold`, `dismissOwnershipOffer`, `setActiveHousehold` |
> | models `/e2e/cleanup` deletes | **21** (unchanged) |
> | `.graphql` schema files | **15** (unchanged; the new fields are in `household.graphql`) |
> | migration folders | **20** (unchanged; `git log --oneline 9701ddff..HEAD -- apps/server/prisma/` is empty. This said 21 until 2026-11-23; see the H6b table) |
> | server bundle | **260.2 KiB**, 15 `.graphql` files copied |
> | tests | web **3840 / 373 files**, server **2767 / 87**, `scripts/spec` **70** |
> | cloud spec files | **39 of 43** in `e2e/tests/`; the `cloud` project collects **210** tests |
>
> **Personal location order and the four sorts are built in H7b** (on
> `feature/households-h7b`, from `develop` at `bf71f485`; **merged into `develop` (2026-11-22, #395, merge `41bbbe1a`), not deployed**; plan
> `docs/global/permissions/2026-11-21-households-plan-h7.md`, tasks M.1 to M.6; deploy notes
> in section 14 of the H4 runbook). **One additive migration with one backfill**,
> `20261122000000_add_location_preferences`. It deploys with the server, and the **server
> deploys before the web**. Owner decisions O52-A, O53-A, O54-B, O55-A and O58-A. What H7b
> adds:
>
> | Part | What |
> |---|---|
> | the migration (decisions T74, T75, T79, task M.1) | one enum `LocationSort` (`name`, `lastUpdated`, `lastVisited`, `custom`); `User.locationSort` (nullable: `null` means the default, O52-A); `Location.dataUpdatedAt` (nullable, filled ONCE with the newest `ItemStock.updatedAt` of the location; a location with no stock row keeps `NULL`); the table `LocationPreference` (`userId`, `locationId`, `customOrder?`, `lastVisitedAt?`, `updatedAt`; primary key `(userId, locationId)`; both foreign keys `ON DELETE CASCADE`; an index on `locationId`). NOT in `emptyHouseholdWhere`: a preference is not data a person loses. The backfill on a nullable column is a named exception in `apps/server/prisma/CLAUDE.md` |
> | `dataUpdatedAt` (T79, task M.2) | `publishChange` sets it to now on every location it publishes `STOCK`, `CART` or `LOG` to, in ONE `location.updateMany`, in `finally`, after the events, in its own guard (it never throws). `LOCATION` and `CATALOG` do not set it. Since 2026-12-30 the empty carts of `bootstrapCarts` and `createVendor` do not set it either (`{ marksDataUpdated: false }`; [bug](../../features/locations/2026-12-30-bug-last-updated-order.md)). Prisma's `updateMany` also moves `Location.updatedAt` (`@updatedAt`). It is written after the commit, so a crash between the two loses one timestamp |
> | the personal order (T76, T77, task M.3) | no copy of `Location.order`. `inPersonalOrder` (`location.resolver.ts`) sorts by the caller's `customOrder`, then the rows with none by the shared `order`, then by `id`, and sets `order` to the row's place, 0 to n−1. `locations` and `householdLocations` use it. The caller's preference rows are read ONCE per request (`locationPreferencesOf` in `lib/locationPreferences.ts`, `RequestCache.locationPreferences`, cleared by `forgetLocationRoles`). The shared `Location.order` is still written by `createLocation` (max + 1) and by imports, and `firstLocationIdOf` (the old-bundle `isDefault` shim) read it until the shim was removed (2026-11-25) |
> | `reorderLocations` (T78) | writes the CALLER's own order: one `LocationPreference` upsert per id, in one transaction. Any household role (it was `manager`). A repeated id is `BAD_USER_INPUT`; an id outside the caller's own settings list (`householdLocations` for an owner or manager, `locations` for a member) is `FORBIDDEN`, the same answer as an unknown id; a list that is not the full set is `BAD_USER_INPUT`. It moved from `publishes` to `publishesNothing`: only this person sees the change |
> | 2 fields (T82) | `Location.dataUpdatedAt` (ISO, shared) and `Location.lastVisitedAt` (ISO, the caller's own) |
> | 1 query, 2 mutations (T74, T80) | `myLocationSort` (`custom` when the column is `null`, `DEFAULT_LOCATION_SORT`); `setLocationSort(sort)`; `markLocationVisited(locationId)` (`viewer` on a location of the household the caller acts in; writes `lastVisitedAt`, or nothing and answers `false` under 60 seconds, `VISIT_INTERVAL_MS`). All three publish nothing |
> | web (T81, task M.4) | `sortLocations` (`lib/locationSort.ts`): names by `compareNames` (`lib/nameCollator.ts`, since catalog names task D.1: Zhuyin order in TW, `sensitivity: 'base'`, numbers by value; it was `localeCompare` in the app language until then), dates newest first with `null` last, ties by name then id. `useLocationSort()`: cloud reads `myLocationSort` and writes `setLocationSort`; local mode offers **Name** and **Custom** only, saved in `localStorage['location-sort']` (O54-B). **Sort by** (`LocationSortSelect`) on Settings › Locations; drag handles for every household role (`usePermissions().canReorderLocations`), only with **Custom**; the switcher uses the same sort (O53-A). `ActiveLocationProvider` sends `markLocationVisited` once per change of the active location, cloud only (O55-A). In cloud both lists set `order` from the row's place in the list the server sent. See `apps/web/src/routes/settings/household/locations/CLAUDE.md` and `apps/web/src/hooks/CLAUDE.md` |
> | not live (O58-A) | "Last updated" does not move while a page is open: the location lists refetch only on `LOCATION`. They show new dates when they mount again |
> | export | a cloud export writes the caller's own order as each location's `order`, because `GetLocations` answers it |
> | E2E (task M.5) | `location-sort.spec.ts`, 7 cloud tests (own order with two people, last updated, last visited, by name, the same sort in a second browser, two axe scans), and 1 local test in `settings/locations.spec.ts`. `cleanup-endpoint.spec.ts` seeds a preference row. See `e2e/CLAUDE.md` |
>
> **Counts after H7b**, measured 2026-11-22 on `feature/households-h7b` at `14f9501c`. Count
> them again rather than quote them (the commands are in the H6b table above):
>
> | Count | Value |
> |---|---|
> | live guard fields in `publishes` | **77** (78 after H7a; `reorderLocations` moved out) |
> | live guard fields in `publishesNothing` | **7**: `recordImport`, `deleteHousehold`, `dismissOwnershipOffer`, `setActiveHousehold`, `markLocationVisited`, `reorderLocations`, `setLocationSort` |
> | models `/e2e/cleanup` deletes | **22** (`LocationPreference` is new) |
> | `.graphql` schema files | **15** (unchanged; the new fields are in `location.graphql`) |
> | migration folders | **21** (`add_location_preferences` is new. This said 22 until 2026-11-23; see the H6b table) |
> | server bundle | **266.6 KiB**, 15 `.graphql` files copied |
> | tests | web **3899 / 378 files**, server **2834 / 89**, `scripts/spec` **70** |
> | cloud spec files | **40 of 44** in `e2e/tests/`; `--list` collects **218** in `cloud`, **190** in `local`, **73** in `pwa` |
>
> **`bulkUpdateItems` asks `member`, not `manager`, for a call with ONLY location fields** (bulk edit items, owner answer O4; `apps/server/src/resolvers/itemBulk.resolver.ts`). Any catalog field (`settings`, `perItem`, `stockConversions`, `recipeUpdates`) asks `manager`; the `stock` location always asks `participant`. The location fields are the five `stock` keys: `targetQuantity`, `refillThreshold`, `isActive`, and since bulk edit polish PR A `packedQuantity` and `unpackedQuantity`. Design: `docs/features/items/2026-12-05-bulk-edit-items-design.md`, section 6, and `docs/features/items/2026-12-05-bulk-edit-polish-design.md`, section 4.
>
> **`removeItemFromLocation` needs `organizer`, not `participant`** (owner decision 2026-11-11, `f4d993db`). It deletes every log of the item at that location, including other members' logs.
>
> **`ItemStock` carries no `userId` column at all**, by design from before households. It is scoped *through* its location: `requireLocationRole` for one location, `locationIdsWithRole` for several. Do not add a `userId` column there.
>
> History: until H3a this section said households were "decided, not yet built", that cloud models were "scoped by a flat `userId`", and that `requireLocationRole` was "the one function body RBAC will fill in". All three were true then and are not now. `Location` and the six catalog models have no `userId` column since the `drop_user_scope` migration (H3a task 3.14).
>
> **Never write `row.userId === ctx.userId` or `row.householdId === …` as an authorization check.** It denies a legitimate `member` editing a shared location's data, which is the point of the feature. Every check goes through a helper in `lib/authz.ts`. A `where` filter on a read is fine. Local mode is single-user IndexedDB and is out of scope: no role check belongs in `apps/web/src/db/`.
>
> **There is a second seam: `requireOwnRowOrUnclaimed` in `apps/server/src/lib/authz.ts`.** Added 2026-10-28 (issue #327). It decides ownership for the **nine models an import writes by the id in the file**. `requireLocationRole` alone cannot decide these, because an import must tell a free id from a taken one. (This said "the nine models that belong to no location" until H4 task E.1. That was wrong: `Cart`, `CartItem`, through its cart, and `InventoryLog` all have a location.) The nine: `Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `InventoryLog`, `Cart`, `CartItem`, `Shelf`. One row id gets one of three answers — the caller's own row returns `'own'`, somebody else's row **throws** `FORBIDDEN`, an id no row holds returns `'unclaimed'`. The "somebody else's" case throws instead of returning, so a call site cannot ignore it. No call site compares a `userId`.
>
> **Its body is what changes when the scope changes**, and no call site moves. That is why the model is passed as a string literal (`OwnedModel`) rather than a delegate. It was `where: { id, userId }` for all nine until H3a.
>
> **Since households H3a task 3.7 the body has two scopes.** For the six catalog models (`Item`, `Tag`, `TagType`, `Vendor`, `Recipe`, `Shelf` — the `CatalogModel` type) "own" means **in the caller's household** (`where: { id, householdId: await requireHousehold(ctx) }`), so a row another member of the household made is `'own'`. `InventoryLog` used `where: { id, userId }` until H4. The helper checks no household ROLE; the catalog resolvers check it first, and since H4 task E.3 so do the 22 import mutations (see *The import role gate* below). No call site moved, including the 22 import mutations.
>
> **Since households H4 task E.1 the scope is the TARGET household, passed as a fourth argument** (decisions T4–T6 in `docs/global/permissions/2026-11-16-households-plan-h4.md`). The six tag / vendor call sites pass the id `requireCatalogRole` returned, and since task E.3 so do the 22 import mutations (`requireCatalogRole(ctx, 'manager')`). (Between E.1 and E.3 the import helper passed `requireHousehold(ctx)`.) With `writable` = the target household's locations where the caller is `participant` or higher: catalog rows `{ id, householdId: target }`; `InventoryLog` `{ id, locationId: { in: writable } }`; `CartItem` `{ id, cart: { locationId: { in: writable } } }`. `InventoryLog.userId` means "written by" and is never a scope. **`Cart` is checked in a fixed order (issue #361):** an id with no colon is `BAD_USER_INPUT`; a prefix not in `writable` is `FORBIDDEN` BEFORE the cart table is read; only then the unscoped "is it taken" read; and "own" means the stored cart is at the location its id names (`{ id, locationId: prefix }`). So a bare cart id, or a cart id naming a deleted location, no longer falls back to the caller's first location: the batch is refused. Since task E.3 the fallback itself (the import fallback location of decision H12) is deleted, for logs too.
>
> **Since households H3b task B.7, `Cart` and `CartItem` are scoped by location role, not by account.** A cart is `'own'` when the caller is `participant` or higher on its location; a cart item is `'own'` when its CART is. A row at a location where the caller is only `viewer`, has no role, or that belongs to another household throws `FORBIDDEN`. An unused id is `'unclaimed'`. `CartItem.userId` means "added by" and is never a scope, so a row another member added to a shared cart is `'own'`. Inside `requireOwnRowOrUnclaimed` the participant list is `locationIdsWithRole(ctx, 'participant', { householdId })`, the TARGET household's locations only, since H4 task E.1 (it was `locationIdsWithRole(ctx, 'participant')`, every household, until then). So a cart or cart item of the caller's OTHER household is refused too. With no role argument `locationIdsWithRole` still returns every location with any role.
>
> **The two cart item imports follow decision P3 of the H3b plan** (`docs/global/permissions/2026-11-14-households-plan-h3b.md`). Rows of one `(cartId, itemId)` pair are summed first. Every write is ONE `upsert` on `cartId_itemId`, never a write by the payload's id, so no path raises `P2002`. `bulkCreateCartItems` (`skip` and `clear`) skips a pair whose ids include one already in the cloud, and otherwise ADDS (`increment`). `bulkUpsertCartItems` (`replace`) SETS the pair's amount. Neither moves a row: a payload that names an existing id under another pair writes that pair and leaves the stored row where it is. A new row takes the lowest unused id of its pair. Since H3b task B.8 the web sends EVERY cart item to `bulkUpsertCartItems` on `replace`, so a new id whose pair already has a row SETS it (before B.8 it went to `bulkCreateCartItems` and ADDED). On `skip` the web drops a whole pair when any of its ids is already in the cloud, the same rule the server applies (`partitionPayload` in `apps/web/src/lib/importData.ts`). Local mode follows the same rules (`importLocalCartItems`, and Dexie versions 19 and 20; see `apps/web/src/db/CLAUDE.md`).
>
> **The catalog (task 3.7).** Every catalog resolver starts with `requireCatalogRole(ctx, role)` (`lib/authz.ts`), which returns the caller's household id: reads ask for `member`, writes for `manager` (design, *Household roles*). The one exception is marking a recipe as cooked (`updateRecipeLastCookedAt`, and the `lastCookedAt` write in `consumeRecipes`), which needs only `member`, because it is a cooking right. Every id a write ATTACHES — an item's `tagIds` / `vendorIds`, a recipe's item ids, a shelf's `itemIds` and `filterConfig` ids, a tag's `typeId` / `parentId`, `applyShelfFilterPicks`' picks — goes through `requireCatalogIds(ctx, householdId, model, ids)` (issue #273): another household's id is `FORBIDDEN`, an id no row holds is `BAD_USER_INPUT`, except on the shelf arrays (`{ missing: 'allow' }`), which are not foreign keys and may name a deleted item. The three `itemCountBy*` queries filter the junction row by `item: { householdId }`. So does `itemCountsByTag` (every tag's count in one `groupBy`, since 2026-12-05; it also filters by `tag: { householdId }`, and leaves out a tag with no item; design `docs/features/tags/2026-12-05-item-counts-by-tag-design.md`). Tested with three people in `apps/server/src/resolvers/catalog-household.resolver.test.ts`.
>
> **One thing it does NOT share with `requireLocationRole`: a free id is distinguishable from a stranger's id.** `requireLocationRole` refuses "not found" and "not yours" with the same error on purpose. `requireOwnRowOrUnclaimed` cannot: an import has to create new rows, so an unclaimed id must return `'unclaimed'` and let the write proceed. What protects the ids: an id made by the server (`cuid()`) or by local mode (`crypto.randomUUID()`) cannot be guessed, and the refusal names neither the model nor the owner. That is NOT true for `Cart.id`, which is derived from a location id and a vendor id, nor for an id a hand-edited file chooses. For carts the protection is the location check that runs before the cart table is read (since H4 task E.1). Do not copy `requireLocationRole`'s stated reason onto this helper — the first version of its comment and of the design doc both did, and both were wrong.
>
> **The import role gate (households H4 task E.3).** Every one of the 22 bulk import mutations starts with `requireCatalogRole(ctx, 'manager')`, right after `requireAuth` and before the empty-batch return. So only a household owner or manager may import, and a `member` is refused with `FORBIDDEN` before any other read, even a member who organizes a location (decision O7). `clearAllData`, which the `clear` strategy runs first, asks `owner`. The id `requireCatalogRole` returns is the TARGET household, and every check in the mutation gets it: the row-id guard, `resolveLogLocations`, `resolveCartLocations`, `requireOwnLocationIdsOrUnclaimed`, `requireOwnItemStockRefs` and `resolveCartItemParents`. So a location, a stored row and an item must all be in that one household (issue #381, gap 1). `createVendor` also checks its location with `requireLocationInHousehold` (gap 2). Nothing goes to a fallback location any more:
>
> | Import row | Answer |
> |---|---|
> | a log with no `locationId` | `BAD_USER_INPUT`, `extensions.reason` `IMPORT_NEEDS_LOCATION`, nothing in the batch written |
> | a cart id with no `:` | `BAD_USER_INPUT`, before any read |
> | a log, stock row or cart at a location that does not exist, where the caller is below `participant`, or of another household | `FORBIDDEN`, nothing written |
> | a location id `'local'` or containing `:` | `BAD_USER_INPUT`, before any read |
> | an existing location of another household | `FORBIDDEN` (it was skipped, or renamed by `bulkUpsertLocations`, when the caller held a role there) |
>
> Tested in `apps/server/src/resolvers/import-role-gate.resolver.test.ts`, with one person in two households and the target chosen by that person's `User.activeHouseholdId` (since H5b task G.2; a pin on `ctx.requestCache.householdId` is forgotten before every `Mutation` field, decision T15). **The target household IS the household the person acts in, and that is a rule, not a gap** (since H7a, decision T71). There is no household argument on the import mutations: to copy into another household the web moves the person first (`setActiveHousehold`, then `switchToHousehold`), and the copy runs after the reload. If the household changes in the middle of an import (another tab switches), every later batch is refused with `HOUSEHOLD_CHANGED` (the `x-household-id` check in `requireHousehold`). What the tests prove is that the location and the item must be in the SAME household as the target. (Until H7a this said "A test cannot yet tell the target household from the caller's household". Both are still `requireHousehold(ctx)`, on purpose.)
>
> **The `importCheck` query (households H4 task E.2, decision T1).** A refused import used to be refused per batch of 50, so the batches sent before it stayed written and "Nothing was imported" was not true. Now the web asks first. `importCheck(ids: ImportCheckInput!, forClear: Boolean): ImportCheck!` (`apps/server/src/resolvers/importCheck.resolver.ts`) is read-only. It starts with `requireCatalogRole(ctx, forClear ? 'owner' : 'manager')`, takes the file's ids per model plus `locationRefs` and `itemRefs` (the location and item ids that rows POINT at), at most **1000** ids per call (the web sends chunks and joins the answers, `checkImportIds` in `apps/web/src/lib/importData.ts`). It answers `anotherHousehold`, `blockedLocationIds` (below `participant`), `renameBlockedLocationIds`, `missingLocationIds`, `missingItemIds` and `blockedRows`. When `anotherHousehold` is true the web stops before `clearAllData` and before the first batch, so nothing is written. Otherwise the web leaves out the blocked and missing rows and names the skipped locations after the import (decision O5). **It is a convenience, not a guard** (decision T2): a client can skip it, and the 22 mutations still check every row. It compares households in SQL, inside the resolver; no call site compares a `householdId`. Like the cart guard, it reads a cart id only when its prefix is a location the caller may write (or one the file creates). The web also uses it to list the locations "Import into which location?" offers (`fetchImportTargetLocations`). It did this because the web did not know location roles in H4. Since H5 task F.1 `GetLocations` carries `myRole`, but the dialog still asks `importCheck`: its answer also leaves out a location deleted since the list was read. **A new web bundle against an older server cannot import at all**, because the query fails GraphQL validation; that is why H4 deploys the server first (decision T9).
>
> **22 bulk import mutations in `apps/server/src/resolvers/import.resolver.ts` are guarded.** Counted 2026-10-28, and the same on 2026-11-04 after households H3a task 3.9, on 2026-11-15 after households H3b tasks B.7 and B.10, and on 2026-11-17 after households H4: **18** through `requireOwnRowOrUnclaimed` (reached by the per-batch `requireOwnRowIdsOrUnclaimed` in that file), **2** through `requireOwnLocationIdsOrUnclaimed`, **2** through `requireOwnItemStockRefs`. Several task briefs said 18, which is only the first group. Count them rather than quoting this:
>
> ```bash
> grep -c 'requireOwnRowIdsOrUnclaimed(ctx' apps/server/src/resolvers/import.resolver.ts      # 18
> grep -c 'requireOwnLocationIdsOrUnclaimed(ctx' apps/server/src/resolvers/import.resolver.ts # 2
> grep -c 'requireOwnItemStockRefs(ctx' apps/server/src/resolvers/import.resolver.ts          # 2
> grep -c "await requireCatalogRole(ctx, 'manager')" apps/server/src/resolvers/import.resolver.ts  # 24 since notes PR 3 (23 since H6a: the 22 above, plus recordImport)
> grep -c 'resolveLogLocations(ctx' apps/server/src/resolvers/import.resolver.ts               # 3 since notes PR 3: the 2 log mutations and importLocationNotes
> ```
>
> **24 since notes plan PR 3 (2026-12-08).** Two more bulk import mutations,
> `bulkCreateLocationNotes` and `bulkUpsertLocationNotes`
> (`docs/global/notes/2026-12-08-notes-plan.md`, task 3.2). Both run ONE helper,
> `importLocationNotes`, so the `requireCatalogRole` count above grows by one (23 → 24), not
> two. `import-role-gate.resolver.test.ts` lists all 24. A note has no id of its own that the
> file chooses (the key is `(locationId, targetKey)`), so it needs no row-id guard. Its
> checks, in order: the role gate; every `updatedAt` is a time and every text is at most
> 1000 code points (else `BAD_USER_INPUT` for the batch); `resolveLogLocations` (`participant`
> at every location, in the target household, else `FORBIDDEN` for the batch); then per row,
> SKIPPED when `parseNoteTarget` cannot read the key, when the vendor, shelf or recipe id is
> not a row of the target household, or when the cleaned text is empty.
>
> **Six catalog mutations call it directly too — since 2026-11-04.** `updateVendor` and `deleteVendor` in `vendor.resolver.ts`; `updateTagType`, `deleteTagType`, `updateTag` and `deleteTag` in `tag.resolver.ts`. Before that date they wrote with `where: { id }` alone, so any signed-in user who knew another account's id could rename or delete the row. See `docs/global/bugs/2026-11-04-bug-unscoped-catalog-writes.md`. (This said seven until households H3a task 3.7, when `createTag` and `updateTag`'s `typeId` / `parentId` checks moved to `requireCatalogIds`, with the same three answers.) What each does with the three answers:
>
> | Answer | Update mutation | Delete mutation | `typeId` / `parentId` on `createTag` / `updateTag` (`requireCatalogIds`) |
> |---|---|---|---|
> | `'own'` | writes | deletes | accepted |
> | throws `FORBIDDEN` | nothing is written | nothing is deleted — the check runs BEFORE the scoped cart or tag cleanup | nothing is written |
> | `'unclaimed'` | `NOT_FOUND`, same message as before | the old result: `false`, or `true` for `deleteTag` with `deleteChildren` | `BAD_USER_INPUT` |
>
> `deleteTag`'s descendant walk and its orphaning `updateMany` carry a `householdId` **filter** (a `userId` one until H3a task 3.7), because before the fix `createTag` accepted another account's `parentId`, so another household's tag may sit under the caller's. Tested against `ownedRowFake` in `apps/server/src/resolvers/catalog-ownership.resolver.test.ts`.
>
> **Issue #359: both steps are done; the issue stays OPEN until H3a merges and deploys.** Six GraphQL types declared `userId: String!` (`Item`, `TagType`, `Tag`, `Vendor`, `Recipe`, `Shelf`). Step one (2026-10-31, #367) removed every web selection of them. Step two (H3a task 3.14, `2312707a`) removed the six fields from the schema. Check with:
>
> ```bash
> git grep -n userId -- apps/web/src/apollo/operations/          # must return nothing
> git grep -c "userId: String!" -- apps/server/src/schema/        # must return nothing since 2312707a
> ```
>
> Why the two steps were split: dropping a field a deployed bundle still selects fails GraphQL **validation**, so the whole query errors rather than one field going null. The Cloudflare deploy and the server deploy are separate steps, so there is always a window where the two disagree. Removing the selections first closed that window for `userId`. **`Location.isDefault` did NOT get a step one**: `main`'s web bundle still selects it. The H3a runbook first solved that by deploying the web before the server; from 2026-11-17 the server kept the field for one release instead, and it is removed since 2026-11-25 (next paragraph).
>
> **The old-bundle shim is removed** (on branch `chore/remove-old-bundle-shim`, 2026-11-25, into `develop`; not yet released). For the households release (deployed 2026-11-23, release #403) the server kept five `@deprecated` schema fields so that `main`'s web bundle from before households still worked while the server was deployed first (H4 runbook section 8.3): `Location.isDefault` (`true` for the first location of the caller's list, read through `firstLocationIdOf` and the `RequestCache.firstLocationIds` cache), `CheckoutItemInput.itemId` (with `cartItemId` made optional; `checkoutInputShape` and `fromOldCheckoutInput` in `cart.resolver.ts` bought the stored amount), and `ConsumeRecipesItemInput.packedQuantity` / `.unpackedQuantity` / `.quantity` (ignored). `apps/server/src/test/oldBundleCompat.test.ts` guarded it with a copy of `main`'s web documents and of `main`'s server schema (two fixtures under `apps/server/src/test/fixtures/`). All of that is deleted now. `CheckoutItemInput.cartItemId` is `ID!` again. **What this means:** a device still on a bundle from before households gets `GRAPHQL_VALIDATION_FAILED` on every location query, and `BAD_USER_INPUT` on checkout and cooking, until it accepts the service-worker update prompt. Server tests pin the refusals: `cart-checkout.resolver.test.ts` (*checkout input without a cartItemId*) and `recipe-consume.resolver.test.ts` (an old-bundle input with final numbers). **What is lost with the test:** check (3) of `oldBundleCompat.test.ts` compared the whole schema with `main`'s copy using `findBreakingChanges`, so it caught ANY breaking change to a type an old bundle sends (for example `ItemInput` or `TagInput`), not just the five fields. Nothing replaces it. Before you remove or change a GraphQL field or input field, check by hand which deployed web bundle still uses it, and choose the deploy order (see the deploy runbooks in `docs/global/backend/`).
>
> **The `userId` still named in `exportData.ts` and `importData.ts` tests is deliberate.** Those mappers are allow-lists — each names the keys it forwards, so anything else is dropped by omission. The tests feed `userId` in by hand, so they now prove the general rule that an unexpected key never reaches a backup file, not that one real field is stripped. No live Apollo result carries it any more.

> Twelve of those 22 also check the **other** ids a payload attaches its own row to. Nine did since plan task 8 (13 references), and households H3a task 3.9 added three. Not every id is checked against the same thing:
>
> | Id | Mutations | Checked against | An id that does not pass |
> |---|---|---|---|
> | `tagIds`, `vendorIds` | both item mutations | the target household (the caller's household before H4 task E.3; the household the person acts in, since H7a also checked against the tab's `x-household-id`) | that edge is skipped |
> | `typeId` | `bulkCreateTags`; `bulkUpsertTags` since 3.9 | the target household (the caller's household before H4 task E.3; the household the person acts in, since H7a also checked against the tab's `x-household-id`) | the tag is skipped |
> | `parentId` | `bulkUpsertTags` since 3.9 | the target household (the caller's household before H4 task E.3), or a tag of the same payload written first | the tag is skipped |
> | recipe item ids | both recipe mutations | the target household (the caller's household before H4 task E.3; the household the person acts in, since H7a also checked against the tab's `x-household-id`) | that ingredient is skipped |
> | `itemId` | both log mutations | the target household, which is also the log's location's household since H4 task E.3 (the caller's household, not the location's, before) | the log is skipped |
> | `cartId` | both cart item mutations | the cart must be at a location of the TARGET household where the caller is `participant` or higher (the target only since H4 task E.3, any household before; by location role since H3b task B.7; by `Cart.userId` before task B.3) | the row is skipped, a viewer's included (until task B.7 a viewer got `FORBIDDEN` for the whole batch) |
> | `itemId` | both cart item mutations | the target household, which is the cart's household since H4 task E.3 (the household of the CART's location since 3.9) | the row is skipped |
> | `itemIds` and the tag, vendor and recipe ids in `filterConfig` | both shelf mutations, since 3.9 | see below | that id is dropped; the shelf lands |
> | the vendor, shelf or recipe id in `targetKey` | both note mutations, since notes PR 3 | the target household (one scoped read per kind; NOT `requireCatalogIds`, which would refuse another household's id) | the note is skipped |
>
> **The shelf rule is different from the others.** Only an id that is a row of ANOTHER household is dropped. An id no row holds is KEPT, the same as `createShelf`'s `missing: 'allow'`. The reason: on `replace` the web client writes new shelves in its first pass, and rows that conflict with a cloud row by name only in its second pass, so a shelf names rows that do not exist yet. Task 3.9 first dropped those ids too; `03e32094` fixed it. So for shelves a stranger's id and a free id give different answers, which `requireOwnRowOrUnclaimed` also does; the ids are `cuid()` or `crypto.randomUUID()`, unless a hand-edited file chose them.
>
> For every other row above, an id that does not resolve is SKIPPED, not refused: a partial backup legitimately names a parent the user has since deleted, and "not yours" looks the same as "not there". See `docs/features/settings/2026-10-28-design-import-ownership-guard.md`.
>
> **Three things in the import helpers changed in households H3a task 3.9.**
>
> - `requireOwnLocationIdsOrUnclaimed(ctx, locations, role)` now takes the location role to ask for and returns the ids that already exist. (Since H4 task E.3 it also takes the target household, refuses `'local'` and ids with `:`, and refuses an existing location of another household.) `bulkCreateLocations` asks `participant` (it only skips an existing row); `bulkUpsertLocations` asks `organizer` (it renames one, and `updateLocation` asks `organizer` for a rename). Membership is read by `requireLocationRole`, so a location the caller holds no counted role on is refused, never "unclaimed", even in the caller's own household.
> - A created location gets `householdId` and an `organizer` row for the caller, in one transaction (`createImportedLocation`). An update writes and changes no role row. `order` is the payload's own value, not `max + 1`.
> - The cart item imports check the item against the household of the **cart's location** (`resolveCartItemParents`: the cart by `userId`, then `requireLocationRole` on its location, then `householdOfLocation`), not the caller's household. Since H3b task B.7 the cart is found by `locationIdsWithRole(ctx, 'participant')`, and `householdOfLocation` follows. Since H4 task E.3 the cart is found among the TARGET household's writable locations only (`{ householdId }`), so the item is checked against the target and `householdOfLocation` is not read.

> **The `User` row — households H2, built 2026-10-31.** `model User` (`apps/server/prisma/schema.prisma`) is one row per Clerk account: `id` is the Clerk user id, plus `displayName`, an optional `email`, `lastSeenAt` and `deletedAt`. Since H3a it also has `householdSetupAt` (the first sign-in claim, decision H1), and `HouseholdMember` and `LocationMember` point at it. (This said "Nothing relates to it yet" until H3a.) Two paths write it:
>
> | Path | Where | What it does |
> |---|---|---|
> | Clerk webhook | `POST /webhooks/clerk` → `clerkWebhookHandler` in `apps/server/src/lib/clerkWebhook.ts` | checks the Svix signature with `verifyWebhook` and `CLERK_WEBHOOK_SIGNING_SECRET` (unset → 500, bad signature → 400, nothing written). `user.created` / `user.updated` upsert the name and email; `user.deleted` sets `deletedAt` once and keeps the name, then, in the same transaction, runs the household hand-over (`handOverDeletedAccount` in `lib/handover.ts`, households H6b task K.4): the person leaves every household, and a household they owned is handed over to the live people left, or deleted with its data when none is left |
> | request-path safety net | `ensureUserOrLog` in `apps/server/src/lib/userRow.ts`, called from the GraphQL context in `index.ts`, in both the Clerk branch and the E2E branch | creates a missing row (name from Clerk, with fallback values if Clerk fails or takes over 3 s) and sets `lastSeenAt` once per UTC day |
>
> **The webhook route is mounted ABOVE `app.use(express.json(…))`, with `express.raw`.** The signature covers the raw bytes Clerk sent. Below the JSON parser the body is already an object, and the check runs on re-serialized JSON. `apps/server/src/webhookRouteOrder.test.ts` reads `index.ts` as text and fails if the order changes.
>
> **`ensureUser` is built so it cannot hurt a request:**
>
> - **0 queries** for a user this process already saw today. A per-process memory (`seenToday`) holds them for one UTC day. A user not yet seen today costs one `updateManyAndReturn` (since 2026-11-24; it was `updateMany`, and the cost is the same: one `UPDATE ... RETURNING`). A row still on the fallback name costs that query, one Clerk call, and one `updateMany` when Clerk gives a real name. A row seen today by another process costs 2 queries. A missing row costs up to three queries and one Clerk call.
> - **It never fails a request.** `ensureUserOrLog` catches every error and logs only its name and code, never its message, because a Prisma message prints the email.
> - **It never un-deletes, and it renames only a fallback name.** On an existing row it writes `lastSeenAt`, so a `deletedAt` set by `user.deleted` stays set. The one exception (since 2026-11-24, `refreshFallbackName` in `userRow.ts`; `docs/global/bugs/2026-11-24-bug-fallback-display-name-never-fixed.md`): when the touch finds a live row whose `displayName` is still the fallback `"User"`, it asks Clerk again (same 3 s timeout) and writes Clerk's name, plus Clerk's email when none is stored. The write is guarded by `where: { id, displayName: 'User', deletedAt: null }`, so a real name the webhook wrote in the meantime is never overwritten and a deleted row is never renamed. A Clerk failure leaves the row and logs the error name only. It runs at most once per user per UTC day, across all processes, and never in E2E mode. Before this fix a row created while Clerk failed kept "User" for good: only the webhook wrote the name, and Clerk sends `user.created` once.
>
> **Deploying it needs two steps outside the code:** set `CLERK_WEBHOOK_SIGNING_SECRET` on the server, and add the endpoint in the Clerk dashboard with the events `user.created`, `user.updated` and `user.deleted`. Until the secret is set, the webhook answers 500. Until the endpoint is added, Clerk sends nothing. In both cases the safety net still creates every row on the user's next request.

## The Settings Items tab writes (location Items tab plan PR L1, 2026-12-18)

Three new mutations for the "tick, then Save" Items tabs
([plan](../../features/locations/2026-12-18-location-items-tab-plan.md), PR L1). Each takes
`addItemIds` and `removeItemIds`, only the person's own changes, and writes them in ONE
transaction. Every check runs before it.

| Mutation | Role | Activity |
|---|---|---|
| `setLocationItems(locationId, addItemIds, removeItemIds)` | location `participant` when it adds, `organizer` when it removes (owner decision Q2, 2026-12-18). A household role alone gives nothing. `requireLocationItems` for the added ids | `LOCATION_ITEMS_UNSTOCKED`, `details: { locationName, count }`, only when a stock row was deleted, LAST in the transaction |
| `setTagItems(tagId, …)`, `setVendorItems(vendorId, …)` | household `manager`; the tag or vendor and every item through `requireCatalogIds` (a removed id that no row holds is allowed: the item was deleted in another tab) | none |

- **One additive migration:** `20261222000000_add_location_items_unstocked` adds the enum
  value. `LOCATION_ITEMS_REMOVED` stays "Remove all items". An older web bundle shows the new
  action as "{actor} made a change".
- No lock: none of the three writes a role or the owner, the same as `removeItemFromLocation`.
- The lists: `setItemsProblem` and `MAX_SET_ITEMS` (1000 per list) in `@p1i/types`
  (`BAD_USER_INPUT`, reasons `BULK_LIMIT`, `DUPLICATE_ID`).
- The copy-on-add for many items is `ensureStockAtLocationMany`, and the three deletes are
  `removeItemsFromLocation` (both in `lib/itemStockWrite.ts`; `removeItemFromLocation` calls
  the second one too).

## Sub-locations: the tree and its roles (sub-locations plan PR S1, 2026-12-25)

Design: [`../../features/locations/2026-12-25-sub-locations-design.md`](../../features/locations/2026-12-25-sub-locations-design.md).
Plan: [`../../features/locations/2026-12-25-sub-locations-plan.md`](../../features/locations/2026-12-25-sub-locations-plan.md), *PR S1*.

**A role on a sub-location is the role on its top location.** A sub-location has no
`LocationMember` rows.

| Column | Meaning |
|---|---|
| `Location.parentId` | the location it sits inside; null for a top location |
| `Location.topLocationId` | a stored copy of the top of the chain; equals `id` on a top location |
| `Household.maxLocationDepth` | levels under a top location, 1 to 8 (default 4) |

- Both self keys are `ON DELETE NO ACTION`. Postgres checks them at the end of each
  statement, so one statement that deletes a whole tree passes (`deleteHouseholdData`,
  `deleteAllLocations`, `/e2e/cleanup`). A single delete of a parent with a child fails
  with `23503`. Proved in `e2e/tests/location-tree-api.spec.ts` and `verify-migration.ts`.
- **Only `lib/locationTree.ts` writes the tree:** `newLocationData` (the id is made in code,
  so `topLocationId = id` goes in the same INSERT), `moveSubtree`, `deleteWithChildren`,
  `requireMoveAllowed`, `requireDepthFits`, `planImportedTree`. The pure rules are in
  `packages/types/src/locationTree.ts`.
- **The helpers read the top.** `requireLocationRole` and `locationRoleOf` match the member
  row through `location.treeLocations.some.id`. `locationIdsWithRole`,
  `locationRolesByLocation` and `locationIdsWithOrganizer` read the member rows, then one
  `Location` read of the trees (`topLocationId in …`, with the household filter again).
- `requireTopLocation` refuses a role write on a sub-location (`BAD_USER_INPUT`,
  `SUB_LOCATION_HAS_NO_MEMBERS`): `setLocationRole`, `removeLocationRole`, `leaveLocation`,
  `createInvite`. The invite join keeps only top locations (`parentId: null`), so an invite
  made before a demotion gives no row on the now-sub-location. `requireLocationInTree`
  (`LOCATION_NOT_IN_TREE`) checks the checkout and cooking targets (PR S2, below).
- **The guard test** `resolvers/locationMember.guard.test.ts` lists every `locationMember.`
  call outside `lib/authz.ts`, as a write on a top location or a read of a top on purpose.

| Mutation | Role | Lock | Activity | Publish |
|---|---|---|---|---|
| `createLocation(parentId)` | `organizer` of the parent's top; no member row for a sub-location | yes, with a parent | none | `LOCATION` |
| `moveLocation(id, parentId, expectedGain, expectedLoss, members)` | `organizer` of the current top, and of the new top when the tree changes | yes | `LOCATION_MOVED` `{ locationName, fromName, toName, gained, lost }` | `LOCATION`, not for a no-op |
| `deleteLocation(id, withSubLocations)` | household `manager` or `owner` for any location; an `organizer` of the top for a sub-location | yes | `LOCATIONS_DELETED` with the count when more than one row went | `LOCATION` |
| `setMaxLocationDepth(depth)` | household `manager` | yes | none | `LOCATION`, not for the same value |

- `moveLocation` refuses with `LOCATION_MOVE_CHANGED` when the people who gain or lose access
  are not the ones the dialog showed. A demotion deletes the moved top's member rows (N4). A
  promotion writes `members`, or the old top's people when `members` is left out.
- The people it compares are the people `locationPeople` lists: one filter,
  `countedPersonWhere` (`location.resolver.ts`): still a household member, and the account
  is not deleted. Before 2026-12-26 the move counted a deleted account with a role row, so
  every move of that tree answered `LOCATION_MOVE_CHANGED`
  ([bug doc](../../features/locations/2026-12-26-bug-move-counts-deleted-accounts.md)).
- Delete "move up": children of a deleted sub-location go to its parent. Children of a
  deleted top location become top locations, each with the deleted top's people (N3).
- Refusals: `LOCATION_CYCLE`, `LOCATION_TREE_TOO_DEEP` (with `locationName` and `depth` from
  `setMaxLocationDepth` and imports), `LOCATION_DEPTH_RANGE`, `NOT_CHECKED_DAYS_RANGE`.
- Import: `LocationInput.parentId` and the four switches. Parents are written before
  children; a parent outside the file must be in the household, and the importer needs
  `organizer` on it. A sub-location gets no member row. An upsert never moves a stored row.
- Migration `20261227000000_add_location_tree` (additive) also adds the four warning
  switches and the two sub-location preferences. They are stored only; S2 uses them.

## Sub-locations: views, targets and warnings (sub-locations plan PR S2, 2026-12-25)

Plan: [`../../features/locations/2026-12-25-sub-locations-plan.md`](../../features/locations/2026-12-25-sub-locations-plan.md), *PR S2*.
No migration: S1 added every column. GraphQL changes are additions only;
`CLIENT_API_LEVEL` stays 2. No web document selects or sends the new fields yet.

| Field | Role | Rule |
|---|---|---|
| `itemStocks(locationId, includeSubLocations)` | `viewer` of the location (its top's role) | `true`: the rows of the location and every sub-location below it (`subtreeIds`), each with its own `locationId`. Absent, null or false: the old answer. The tree read (one query since 2026-12-28) goes out together with the role check, so both forms wait for 2 queries in a row (`docs/global/bugs/2026-12-28-bug-item-stocks-tree-round-trips.md`) |
| `CheckoutItemInput.locationId` | `participant` of the cart's location | a line's stock and log row go to that place. It must be in the cart location's tree (`requireLocationInTree` through `tx`, before any write), else `BAD_USER_INPUT`, `LOCATION_NOT_IN_TREE`. Absent: the cart's location |
| `ConsumeRecipesItemInput.locationId` | `participant` of the cook's location | the same rule for one cooked item. The row lock, the stock write and the log row name that place. One item may come from two places in one cook; rows lock in (item, place) order |
| `setLocationViewPreference(locationId, includeSubLocations, includeSubLocationWarnings)` | any role (`viewer`), location in the caller's household | writes only the caller's own `LocationPreference` row. An argument left out keeps the value; null resets it |
| `Location.includeSubLocations`, `Location.includeSubLocationWarnings` | — | the caller's own choice, `true` when no choice is saved (owner answer N5). Read with the one per-request read of the caller's rows (`locationPreferencesOf`) |
| `UpdateLocationInput.warnExpiring`, `warnNotChecked`, `notCheckedDays`, `warnLowStock` | `organizer` of the location's top (Q64) | absent or null keeps a switch. Days 1 to 365, else `NOT_CHECKED_DAYS_RANGE` (the same reason as the import) |
| `locationWarnings` | any role | one row per location of the caller's household where the caller has a role (`locationIdsWithRole`), with that location's OWN counts. A sub-location's counts are not added to its parent: the web adds them by the person's choice (Q56). Since interchangeable groups PR G2, `low` also counts each group below its refill level at that location (its group row and that location's member stock; one read of the group rows and one of the members) |

- The counting rule is shared code: `locationWarningCounts` and `isExpiringSoon` in
  `packages/types/src/quantity.ts`, and the expiry date rule (`computeExpiryDate`) moved to
  `packages/types/src/expiration.ts`. The item card uses the same `isExpiringSoon`.
- What counts: only rows active at the location (`isStockActive`) whose item is in the
  household. Expiring: a consumable item with an amount above 0 and an expiry date inside
  its threshold. A "days from purchase" item counts from its newest purchase at that
  location (one `inventoryLog.groupBy`, the `lastPurchaseDates` rule). Not checked:
  `isStockStale(lastCheckedAt, notCheckedDays)`. Low: below the refill level (exactly at
  it is not counted); a non-consumable item counts whole packs.
- Live updates: checkout and cooking publish `STOCK` and `LOG` (checkout also `CART`) for
  every location they changed, in one call. `setLocationViewPreference` publishes
  nothing; `updateLocation` publishes `LOCATION` as before.
- Tests: `itemStock-tree`, `cart-checkout-tree`, `recipe-consume-tree`, `location-views`
  and `location-warnings` resolver tests, `lib/locationWarnings.test.ts`, and on real SQL
  tests 6 to 8 of `e2e/tests/location-tree-api.spec.ts`.

## Transaction time limits (2026-12-26)

Branch `fix/server-fewer-transaction-round-trips`. Production pays 150 to 250 ms per query
(Railway and Neon in different regions). An interactive transaction fails with `P2028`
after 5 s by default, and the person sees "Internal error".

- `lib/transactionLimits.ts` holds `LONG_TRANSACTION` (20 s to run, 10 s to get a
  connection). First make a transaction do fewer queries; the limit is the safety net.
- `clearAllData` makes about 32 queries whatever the household size (the lock, the role,
  `deleteHouseholdData`, the new "Home", the activity row). It now passes
  `LONG_TRANSACTION`. `deleteHousehold` and `leaveHousehold` already passed 15 s.
- Known gaps (they already have 20 to 30 s limits; each row's write carries its own data and
  the rows are locked in order, so batching needs raw SQL): `checkout` (about 4 queries per
  cart line), `consumeRecipes` (about 4 per item), `bulkUpdateItems` (one update per item).
- Not changed (medium, fixed or small): `deleteLocation`, `moveLocation`,
  `reorderLocations` (one upsert per location), `applyUnitSwitch`, `applyShelfFilterPicks`.
  They keep Prisma's default limit. `joinHousehold` already passed 15 s.

## Bulk import round trips (2026-12-26)

Branch `fix/server-bulk-create-items-round-trips`. "Add from template" sends up to 50 rows
a call through the bulk imports. On Neon the go bag pack stalled: `bulkCreateItems` made
about six queries per item, and its guard one more per id. The imports are not
transactions, so no time limit applies; the page gave up instead.

- **The import guard reads a whole batch at once.** `requireOwnRowsOrUnclaimed`
  (`lib/authz.ts`) is `requireOwnRowOrUnclaimed` for many ids: one unscoped `findMany`
  ("which ids are taken"), then one scoped `findMany` of the taken ids. Same three answers
  as the one-id form. `Cart`, `CartItem` and `InventoryLog` keep the one-id form in a loop.
  `requireOwnRowIdsOrUnclaimed` in `import.resolver.ts` calls it, so every catalog import
  gains.
- `bulkCreateItems`: 9 queries for any batch size (2 role reads, the guard, one read of
  the tags, one of the vendors, `createMany` for items, tag links and vendor links, one
  closing read). It was about 2 + 7 per item. A tag or vendor of another household is
  still SKIPPED, not refused. The items are one statement now: all of them are written or
  none.
- `bulkCreateItemStocks` and `requireOwnItemStockRefs`: one read of the items, one of the
  stock ids, one of the pairs, one `createMany`, one read of the new rows. The location
  checks stay one per distinct location.
- Test: `import-round-trips.resolver.test.ts` runs 1 row and 20 rows and compares the
  logged queries (`countingClient`, `test/countQueries.ts`).
- Known gaps: `bulkUpsertItems`, `bulkUpsertItemStocks` and the other upserts still write
  one row at a time (restoring a backup, not "Add from template"). "Add from template"
  still sends one `updateVendor` per store that gets template links.
- **`bulkCreateRecipes` (2026-12-27, issue #740).** It made 4 queries per recipe (create,
  read the items, write the item lines, read back). 25 recipes cost 100 round trips, about
  15 s on the Neon test branch, so the E2E seed of `back-scroll-position.spec.ts` ran out of
  its 30 s test budget. Now it makes the same queries for any batch size: the role reads,
  the guard, one read of the named items, one `createMany` for the recipes, one for the item
  lines, one closing read. The recipes are one statement: all of them are written or none.
  Bug doc: `docs/global/bugs/2026-12-27-bug-bulk-recipes-round-trips.md`.


## The location list and first sign-in on a slow database (2026-12-28)

Branch `fix/neon-locations-timeout-switcher-focus`. Bug doc:
`docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md`.

- **`locations` waits for 3 queries in a row** (it was 7). `locationsWithRole(ctx,
  householdId)` (`lib/authz.ts`) reads the counted role rows, then the whole tree rows, and
  keeps the role map on the request, so `Location.myRole` reads nothing new.
  `locationRolesByLocation` makes the same two reads. The preference rows start together
  with the household read.
- **First sign-in:** the parallel first requests of one process share one setup run
  (`setupInFlight` in `lib/household.ts`). The transaction makes 5 queries and uses
  `LONG_TRANSACTION`. The `User` row lock still guards requests in another process.
- Tests: `location-round-trips.resolver.test.ts`, `lib/household.test.ts` › *first
  sign-in on a slow database*.
## Interchangeable groups: roles and the guard (plan PR G1a, 2026-12-27)

Branch `feature/item-groups-g1a-server`. Migration `20261229000000_add_item_groups` adds
four tables: `ItemGroup`, `ItemGroupMember`, `ItemGroupStock`, `RecipeGroupLine`. Design:
`docs/features/items/2026-12-26-interchangeable-groups-design.md`. Code:
`resolvers/itemGroup.resolver.ts`, `lib/itemGroupGuard.ts`, `packages/types/src/itemGroups.ts`.

**Roles.**

| Write | Check |
|---|---|
| `createItemGroup`, `updateItemGroup`, `deleteItemGroup` | `requireCatalogRole(ctx, 'manager')` |
| `addItemGroupMembers`, `removeItemGroupMember`, `updateItemGroupMember`, `reorderItemGroupMembers` | `manager`; the group and every item through `requireCatalogIds` (`CatalogModel` gained `itemGroup`) |
| "move the targets" (`moveTargets`) and "give back" (`giveBackTargets`) | NO location check. They change every location of the household (owner answer GQ1 C). A manager with no location role may do them |
| `setItemGroupStock` (the group's target, refill and "Active at" at ONE location) | `requireLocationRole(ctx, locationId, 'participant')`, the item target rule (GQ3 A). A sub-location uses its top's role. Member items through `requireLocationItems` |
| reads `itemGroups`, `itemGroupDeleteImpact` | `member`. `itemGroupStocks` asks `viewer` at the location, and takes `includeSubLocations` like `itemStocks` |

**The guard (`ITEM_GROUP_CHANGED`).** Every save of a group, a member or a group stock row
sends `baseUpdatedAt`. The write is a conditional `updateMany` / `deleteMany` on
`updatedAt`; zero rows means someone saved first, and nothing is written. For
`setItemGroupStock`, `baseUpdatedAt: null` means "there was no row"; a create that hits the
unique index is also `ITEM_GROUP_CHANGED`. A reorder with any stale base writes nothing.
`deleteItemGroup` has no guard. No write uses `upsert` (the fake refuses it).

**Members.** An item is in at most one group (unique index on `itemId`). An item in another
group is `ITEM_IN_OTHER_GROUP` with `extensions.groupId`, unless the input names that group
in `fromGroupId` with its `fromBaseUpdatedAt` ("Move here"). A unique-index race the read
did not see is also `ITEM_IN_OTHER_GROUP`. A non-consumable item is `NOT_CONSUMABLE`;
`countsAs <= 0` is `COUNTS_AS_NOT_POSITIVE` (also a CHECK in SQL).

**Targets.**

- "Move the targets": at every location where the member's stock row is ACTIVE and has a
  target or a refill above 0, add (target × countsAs) and (refill × countsAs) to the group
  row there (created if missing), then set the member's target and refill to 0.
- "Give back": at every location where the member's row is active with target 0 and the
  group row is active with a target above 0, set the member's target to
  groupTarget / countsAs (and the same for refill), rounded to 0.1 (owner, 2026-12-28). A
  value above 0 never rounds down to 0: it becomes at least 0.1. A group refill of 0 gives
  back 0. An own target above 0 stays. The group row does not change.
- Neither sets `lastCheckedAt` (a target is not a count). `setItemGroupStock` with
  `memberStocks` saves member amounts through `writeStock` in the same transaction: an
  amount sets `lastCheckedAt` and writes one `stockCount` log row, like `upsertItemStock`.

**Household data.** `deleteHouseholdData` deletes the four tables (so `clearAllData` and
the household delete clear groups too). `emptyHouseholdWhere` gained ONE key,
`itemGroups: { none: {} }`: the other three tables hang off a group. The `/e2e/cleanup` SQL
deletes all four (37 counts). Backups and imports of groups come in PR G1b (next section).

**Tests.** The shared fake is `test/itemGroupFake.ts` (unique keys, CHECKs, cascades, a
forward-only clock). Resolver tests use `test/itemGroupWorld.ts` and
`test/itemGroupFixtures.ts`. Real SQL: `e2e/tests/item-groups-api.spec.ts`.

## Interchangeable groups: recipes, imports, the unit switch (plan PR G1b, 2026-12-28)

Branch `feature/item-groups-g1b-server`. No migration. Code:
`resolvers/recipe.resolver.ts`, `lib/recipeGroupLines.ts`, `resolvers/itemGroupImport.resolver.ts`,
`resolvers/import.resolver.ts`, `resolvers/itemStock.resolver.ts` (`applyUnitSwitch`),
`lib/consumable.ts`.

**Recipe group lines.** `Recipe.groupLines` (new field) and an optional `groupLines` on
`createRecipe` / `updateRecipe`. Absent keeps the stored lines (an old web bundle never sends
it); a list replaces them, in one transaction, `order` = list position. `manager`; group ids
through `requireCatalogIds`, before any write. An amount of 0 or below is `AMOUNT_NOT_POSITIVE`;
a group named twice is `ITEM_GROUP_REPEATED`. The reads of `recipe.resolver.ts` include the
lines (one query for a list); another resolver's recipe reads them only when a client asks.

**The unit switch.** `ApplyUnitSwitchInput.itemGroupMember` (`countsAs`, `baseUpdatedAt`),
optional. The member row is written LAST in the switch's transaction, conditional on
`updatedAt`. A stale row, or an item no longer in a group, rolls back every write of the
switch (`ITEM_GROUP_CHANGED`). The `manager` check the switch already makes covers it (GQ1 C).

**"Not consumable" for a member (Q9, P7).** `updateItem`, `applyUnitSwitch`,
`bulkUpdateItems` and `applyShelfFilterPicks` refuse to turn Consumable off for a group member
(`requireNotInItemGroup`): `NOT_CONSUMABLE` with `extensions.itemIds` and
`extensions.groupIds`, before any write. `bulkUpsertItems` drops the member row instead (an
import never fails on one row). Since PR G2 (owner decision 2026-12-28) its answer names the
group of each removed row in `Item.removedFromItemGroupId` (an optional field, null in every
other answer), so the web can report it. The table is in `lib/consumable.ts`.

**Imports.** Six mutations: `bulkCreate…` / `bulkUpsert…` for `ItemGroups`,
`ItemGroupMembers` and `ItemGroupStocks`. All start with `requireCatalogRole(ctx, 'manager')`.

| Rows | FORBIDDEN (nothing written) | SKIPPED |
|---|---|---|
| groups | an id held by another household's group (`requireOwnRowsOrUnclaimed`, which already took `itemGroup`) | create: a group the household has |
| members | a group id of another household | a group that does not exist; an item that is not the household's or not consumable; an item in ANOTHER group (Q4); a second row for one item; create: an item already in this group |
| group stock rows | a group or a location of another household; a location where the caller is below `participant`; a row id held by a row the caller may not write | a group or a location that does not exist; a second row for one pair; a stored row with the id but another pair; create: a pair that has a row |
| recipe `groupLines` (`bulkCreateRecipes`, `bulkUpsertRecipes`) | — | a group that is not the household's; a second line for one group; an amount of 0 or below. Absent on upsert keeps the stored lines |

- "Counts as" 0 or below, or a negative target, refuses the whole batch.
- Each answer lists only the rows written: the web counts skipped rows as "sent minus
  written". Reads and inserts are a fixed number of queries; a replace writes one row per
  query.
- Groups and members publish `CATALOG`; group stock rows publish `STOCK` at each location
  written. All in `finally`, and only when a row was written.
- `importCheck` takes `itemGroups` (a catalog list); `recordImport` takes an optional
  `itemGroups` count. `clearAllData` already clears the four tables (G1a).
- Imports do not use the `baseUpdatedAt` guard: a backup file has no screen state.

**Tests.** `recipe-group-lines.resolver.test.ts`, `import-item-groups.resolver.test.ts`, the
`applyUnitSwitch`, `item-consumable`, `item-bulk` and `recipe-consumable` resolver tests.
`cleanup-endpoint.spec.ts` seeds a recipe group line, so every one of the 37 counts must be
at least 1. Real SQL: `item-groups-api.spec.ts` (a recipe line, an import, a unit switch).

## Authorization: root `CLAUDE.md` text of 2026-12-14

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. A newer full text (2026-12-15) is at the end of this file.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

> **Full text:** `docs/global/permissions/2026-12-06-households-as-built.md` — what each
> households phase (H3a to H7b) added, every helper in detail, the counts after each phase,
> the import guard tables and the history. Design:
> `docs/global/permissions/2026-10-04-households-design.md`. Deploy runbooks:
> `docs/global/backend/`.

All households phases (H3a, H3b, H3c-1, H3c-2, H4, H5a, H5b, H5c, H6a, H6b, H7a, H7b) are
deployed to production (2026-11-23, release #403, merge `16929909`).

| Role ladder | Names, weakest first | Governs |
|---|---|---|
| `HouseholdRole` (Prisma enum) | `member`, `manager`, `owner` | the catalog, the household and its locations list |
| `LocationRole` (Prisma enum) | `viewer`, `participant`, `organizer` | one location's stock, carts and logs |

**Rules for every server change:**

- **Every authorization check goes through a helper in `apps/server/src/lib/authz.ts`.**
  Never write `row.userId === ctx.userId` or `row.householdId === …` as a check. It denies a
  legitimate `member` of a shared location. A `where` filter on a read is fine. Local mode
  (`apps/web/src/db/`) is single-user and has no role checks.
- The main helpers: `requireHousehold`, `requireHouseholdRole`, `requireCatalogRole`,
  `requireLocationRole`, `locationIdsWithRole`, `locationRoleOf`, `roleAtLeast`,
  `requireLocationInHousehold`, `requireLocationItems`, `requireCatalogIds`,
  `requireOwnRowOrUnclaimed`. What each does: the as-built doc, first table.
- For a read across locations use `locationIdsWithRole(ctx, role?, { householdId }?)`.
  Never write a new membership query.
- A location role counts only while the matching `HouseholdMember` row exists (decision
  H18). A deleted account (`User.deletedAt`) does not count as an organizer and is not
  listed (T61). `roleOfPerson` is not filtered, on purpose.
- `requireHousehold(ctx)` picks `User.activeHouseholdId` while the person is still a member
  there, else the oldest membership (T14). It throws `HOUSEHOLD_CHANGED` when the
  `x-household-id` header names another household. Only the `household` query passes
  `{ ignoreShown: true }`.
- Inside an interactive transaction pass `tx` as the `db` argument
  (`requireHouseholdRole(ctx, id, role, tx)`, `locationRoleOf(ctx, id, tx)`).
- Role caches: `forgetRolesAroundEach` (`lib/mutationRoleCache.ts`) clears them before and
  after EVERY root `Mutation` field. A new writer of a member row needs nothing extra. A
  household pinned on `ctx.requestCache` holds for a query, NOT for a `Mutation` field; a
  test that needs one person in one of two households uses `world.setActiveHousehold`.
- Who may change a location role: ONE pure function, `canChangeLocationRole` in
  `packages/types/src/locationRoles.ts`. The server check and the web buttons both call it.
- Catalog resolvers start with `requireCatalogRole(ctx, role)`: reads ask `member`, writes
  `manager`. Exception: marking a recipe as cooked needs only `member`.
- Every id a catalog write ATTACHES goes through `requireCatalogIds(ctx, householdId, model,
  ids)`: another household's id is `FORBIDDEN`, a missing id is `BAD_USER_INPUT` (shelf
  arrays use `{ missing: 'allow' }`). Its models: the six catalog models, plus the own
  `nutrient` and `effect` rows (catalog templates plan PR N1b).
- A BUILT-IN nutrient, effect or link is code, not a row (`packages/types/src/reference/`).
  A write that names one by its key checks it with `requireReferenceKeys(kind, keys)`
  (`BAD_USER_INPUT`, reason `REFERENCE_KEY_UNKNOWN`; a retired key passes).
- `requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)` decides ownership for the
  thirteen models an import writes by id (`Item`, `Tag`, `TagType`, `Vendor`, `Recipe`,
  `InventoryLog`, `Cart`, `CartItem`, `Shelf`, and since catalog templates plan PR N1b
  `Nutrient`, `Effect`, `NutrientEffect`, `ReferenceOverride`): `'own'`, throws `FORBIDDEN`, or
  `'unclaimed'`. When the scope changes, its body changes and no call site moves. Unlike
  `requireLocationRole`, it CAN tell a free id from a stranger's id; do not copy
  `requireLocationRole`'s reason onto it.
- A `Cart` id is checked in a fixed order: no `:` is `BAD_USER_INPUT`; a prefix the caller
  cannot write is `FORBIDDEN` BEFORE the cart table is read; only then the "is it taken"
  read.
- `ItemStock` has no `userId` column, by design. It is scoped through its location. Do not
  add one. `CartItem.userId` ("added by") and `InventoryLog.userId` ("written by") are never
  a scope.
- `removeItemFromLocation` needs `organizer`. `bulkUpdateItems` asks `member` for a call
  with ONLY location fields (the five `stock` keys); any catalog field asks `manager`; the
  `stock` location always asks `participant`.
- Imports: all 26 bulk import mutations start with `requireCatalogRole(ctx, 'manager')`
  (22, plus the two note imports of notes PR 3, plus `bulkCreateNutrientData` and
  `bulkUpsertNutrientData` of catalog templates plan PR N1c-2);
  `clearAllData` asks `owner`. The target household is the household the person acts in;
  there is no household argument (decision T71). `importCheck` is a convenience, not a
  guard (T2). An attached id that does not resolve is SKIPPED, not refused; a shelf drops
  only ids of ANOTHER household. Guard counts and commands: the as-built doc.

**Lock order (decision T16).** `lockUser` (the `User` row) first, then household rows,
sorted by id (`lockHouseholds`, `lib/household.ts`). Never write a `User` row after a
household lock unless `lockUser` is already held. Deleting a household writes `User` rows
(`activeHouseholdId` is `onDelete: SetNull`), so those writes retry once on Prisma's
`P2034`. Every role or owner write takes `lockHouseholdOrForbid` FIRST in its transaction,
then reads the caller's role through `tx`.

**A new model that belongs to a household or a location must be added to
`emptyHouseholdWhere`** (`lib/invite.ts`). A join deletes the joiner's own household when
that `where` matches, so a household holding only data of an unnamed model would be
deleted. `householdFake` throws on a key it does not model; a test that `extend`s the world
with its own model must also put rows in `world.contents`. (`HouseholdActivity`,
`OwnershipOffer`, `LocationPreference` and `AccessToken` are left out on purpose.
An access token is one person's key, not household data: MCP plan PR 2a.) A text a
person wrote counts as data too: since notes plan PR 1 the `where` asks
`description: null` on the household and on every location, and since notes PR 2
`notes: { none: {} }` on every location (`LocationNote`). `deleteHouseholdData` and the
`/e2e/cleanup` SQL delete `LocationNote` rows too. Since catalog templates plan PR N1b the
`where` also asks `referenceOverrides`, `nutrients`, `effects` and `nutrientEffects` to be
`{ none: {} }` (`ItemNutrient` hangs off items), and both purges delete those four and
`ItemNutrient` (29 cleanup deletes; 30 since catalog templates plan PR M1 added
`NameSuggestion`, which is NOT in the `where`: it always hangs off a catalog row; 31 since
PR M1b added `NameProposalRejection`, NOT in the `where` for the same reason).

**The activity log.** `recordActivity(tx, entry)` (`lib/activity.ts`) is the only writer.
It takes the transaction client, never the global `prisma`, and runs as the LAST step of
the write's own transaction.

**Refusals.** Role refusals are `FORBIDDEN`. Input refusals are `BAD_USER_INPUT` with
`extensions.reason` (for example `INVITE_INVALID`, `ALREADY_MEMBER`, `ALREADY_IN_HOUSEHOLD`,
`IMPORT_NEEDS_LOCATION`, `NOT_CONSUMABLE`). `NO_HOUSEHOLD` and `HOUSEHOLD_CHANGED` are
`GraphQLError` codes.

**Changing the GraphQL schema.** The old-bundle shim and its `findBreakingChanges` test
were deleted on 2026-11-25, and nothing replaces that test. Before you remove or change a
field or an input field, check by hand which deployed web bundle still uses it, and choose
the deploy order. Dropping a field a deployed bundle still selects fails GraphQL
validation for the whole query, so remove the web selections in an earlier release.

**The client API level** (design `docs/global/pwa/2026-12-10-client-version-check-design.md`).
The web sends `CLIENT_API_LEVEL` (`packages/types/src/clientApiLevel.ts`) on every `/graphql`
request (header `x-client-api-level`) and socket (`connectionParams.clientApiLevel`). No
header counts as level 0. The server refuses a level below `MIN_CLIENT_API_LEVEL`
(`apps/server/src/lib/clientApiLevel.ts`, now `0`) with the code `CLIENT_TOO_OLD` (socket:
close code `4426`), BEFORE it validates the query, and the web shows a full-page "Reload"
screen. `/mcp` is not checked.

| `CLIENT_API_LEVEL` | Since | Why |
|---|---|---|
| `1` | the client version check (2026-12-10) | the first level |
| `2` | catalog templates plan PR L3 (2026-12-19) | `Item.wikidataUrl` and the `wikidataUrl` item input fields were removed. Only bundles from before release B (2026-12-11) used them |

`MIN_CLIENT_API_LEVEL` is still `0`. Plan PR L4 raises it to `2`, in a later release, after
the level log shows no level 1. Until then a level 1 tab keeps working.

- **Bump `CLIENT_API_LEVEL` by hand** in a PR that removes or changes a field, argument or
  input field that a deployed web bundle uses.
- **Raise `MIN_CLIENT_API_LEVEL` only in a LATER release** than the one that ships the web
  with the new level. Before you raise it, read the hourly `client-api-level via=… level=…
  requests=… refused=…` log lines (`lib/clientLevelLog.ts`) and check the old levels are gone.
- Cloud E2E runs with the minimum at `2` since plan PR L3 (`E2E_MIN_CLIENT_API_LEVEL` in
  `e2e/playwright.config.ts`, read only in E2E mode), so a request in `e2e/` must send the
  level too (`makeGql` does). It is a number, not `CLIENT_API_LEVEL`: raise it by hand with
  each bump, so a bump undone by mistake fails every cloud spec. An "old level" request in a
  spec must send a level below it.
- The server's `cors()` has no fixed list of allowed headers (`lib/cors.ts`), so a new web
  header passes the preflight of an old server. `cors.preflight.test.ts` checks it.

**The `User` row (households H2).** Two writers: the Clerk webhook (`POST /webhooks/clerk`,
`lib/clerkWebhook.ts`, Svix check with `CLERK_WEBHOOK_SIGNING_SECRET`) and the request-path
safety net `ensureUserOrLog` (`lib/userRow.ts`).

- The webhook route is mounted ABOVE `app.use(express.json(…))`, with `express.raw`.
  `apps/server/src/webhookRouteOrder.test.ts` fails if the order changes.
- `ensureUser` never fails a request, never un-deletes, renames only the fallback name
  `"User"`, and logs only an error's name and code (a Prisma message prints the email).
- Deploying needs the secret on the server AND the endpoint in the Clerk dashboard
  (`user.created`, `user.updated`, `user.deleted`).

**E2E-only routes** (`POST /e2e/household-members`, `GET /e2e/users/:id`) check no
signature and no session. They must stay inside `if (E2E_TEST_MODE)` in `index.ts`;
`webhookRouteOrder.test.ts` checks it.

## Authorization: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter again (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. This is the newest full text; the sections above are older.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.


> **Full text:** `docs/global/permissions/2026-12-06-households-as-built.md` — what each
> households phase (H3a to H7b) added, every helper in detail, the counts after each phase,
> the import guard tables and the history. Design:
> `docs/global/permissions/2026-10-04-households-design.md`. Deploy runbooks:
> `docs/global/backend/`.

| Role ladder | Names, weakest first | Governs |
|---|---|---|
| `HouseholdRole` (Prisma enum) | `member`, `manager`, `owner` | the catalog, the household and its locations list |
| `LocationRole` (Prisma enum) | `viewer`, `participant`, `organizer` | one location's stock, carts and logs |

**Rules for every server change:**

- **Every authorization check goes through a helper in `apps/server/src/lib/authz.ts`.**
  Never write `row.userId === ctx.userId` or `row.householdId === …` as a check. It denies a
  legitimate `member` of a shared location. A `where` filter on a read is fine. Local mode
  (`apps/web/src/db/`) is single-user and has no role checks.
- The main helpers: `requireHousehold`, `requireHouseholdRole`, `requireCatalogRole`,
  `requireLocationRole`, `locationIdsWithRole`, `locationRoleOf`, `roleAtLeast`,
  `requireLocationInHousehold`, `requireLocationItems`, `requireCatalogIds`,
  `requireOwnRowOrUnclaimed`, `requireLocationOrganizerOrManager`.
  What each does: the as-built doc, first table.
- For a read across locations use `locationIdsWithRole(ctx, role?, { householdId }?)`.
  Never write a new membership query.
- A location role counts only while the matching `HouseholdMember` row exists (decision
  H18). A deleted account (`User.deletedAt`) does not count as an organizer and is not
  listed (T61). `roleOfPerson` is not filtered, on purpose.
- `requireHousehold(ctx)` picks `User.activeHouseholdId` while the person is still a member
  there, else the oldest membership (T14). It throws `HOUSEHOLD_CHANGED` when the
  `x-household-id` header names another household. Only the `household` query passes
  `{ ignoreShown: true }`.
- Inside an interactive transaction pass `tx` as the `db` argument
  (`requireHouseholdRole(ctx, id, role, tx)`, `locationRoleOf(ctx, id, tx)`).
- Role caches: `forgetRolesAroundEach` (`lib/mutationRoleCache.ts`) clears them before and
  after EVERY root `Mutation` field. A new writer of a member row needs nothing extra. A
  household pinned on `ctx.requestCache` holds for a query, NOT for a `Mutation` field; a
  test that needs one person in one of two households uses `world.setActiveHousehold`.
- Who may change a location role: ONE pure function, `canChangeLocationRole` in
  `packages/types/src/locationRoles.ts`. The server check and the web buttons both call it.
- Catalog resolvers start with `requireCatalogRole(ctx, role)`: reads ask `member`, writes
  `manager`. Exception: marking a recipe as cooked needs only `member`.
- Every id a catalog write ATTACHES goes through `requireCatalogIds(ctx, householdId, model,
  ids)`: another household's id is `FORBIDDEN`, a missing id is `BAD_USER_INPUT` (shelf
  arrays use `{ missing: 'allow' }`). Its models: the six catalog models, plus the own
  `nutrient` and `effect` rows (catalog templates plan PR N1b).
- A BUILT-IN nutrient, effect or link is code, not a row (`packages/types/src/reference/`).
  A write that names one by its key checks it with `requireReferenceKeys(kind, keys)`
  (`BAD_USER_INPUT`, reason `REFERENCE_KEY_UNKNOWN`; a retired key passes).
- `requireOwnRowOrUnclaimed(ctx, model, id, targetHouseholdId)` decides ownership for every
  model an import writes by id: `'own'`, `'unclaimed'`, or it throws `FORBIDDEN`. A new
  importable model is added there.
- A `Cart` id is checked in a fixed order: no `:` is `BAD_USER_INPUT`; a prefix the caller
  cannot write is `FORBIDDEN` BEFORE the cart table is read; only then the "is it taken"
  read.
- `ItemStock` has no `userId` column, by design. It is scoped through its location. Do not
  add one. `CartItem.userId` ("added by") and `InventoryLog.userId` ("written by") are never
  a scope.
- `removeItemFromLocation` needs `organizer`. `bulkUpdateItems` asks `member` for a call
  with ONLY location fields (the five `stock` keys); any catalog field asks `manager`; the
  `stock` location always asks `participant`.
- Every bulk import mutation starts with `requireCatalogRole(ctx, 'manager')`;
  `clearAllData` asks `owner`. The target is the household the person acts in: there is no
  household argument. `importCheck` is a convenience, not a guard. An attached id that does
  not resolve is SKIPPED, not refused; a shelf drops only ids of ANOTHER household.

**Lock order (decision T16).** `lockUser` (the `User` row) first, then household rows,
sorted by id (`lockHouseholds`, `lib/household.ts`). Never write a `User` row after a
household lock unless `lockUser` is already held. Deleting a household writes `User` rows
(`activeHouseholdId` is `onDelete: SetNull`), so those writes retry once on Prisma's
`P2034`. Every role or owner write takes `lockHouseholdOrForbid` FIRST in its transaction,
then reads the caller's role through `tx`.

**A new model that belongs to a household or a location must be added to three places:**
`emptyHouseholdWhere` (`lib/invite.ts`), `deleteHouseholdData`, and the `/e2e/cleanup` SQL. A
join deletes the joiner's own household when the `where` matches, so a household that holds
only data of an unnamed model would be deleted. A text a person wrote counts as data too.
Some models are left out of the `where` on purpose: the comments there and the as-built doc
say why. `resolvers/purge-coverage.test.ts` checks the purges. `householdFake` throws on a key it does not model;
a test that `extend`s the world with its own model must also put rows in `world.contents`.

**The activity log.** `recordActivity(tx, entry)` (`lib/activity.ts`) is the only writer.
It takes the transaction client, never the global `prisma`, and runs as the LAST step of
the write's own transaction.

**Refusals.** Role refusals are `FORBIDDEN`. Input refusals are `BAD_USER_INPUT` with
`extensions.reason` (for example `INVITE_INVALID`, `ALREADY_MEMBER`, `ALREADY_IN_HOUSEHOLD`,
`IMPORT_NEEDS_LOCATION`, `NOT_CONSUMABLE`). `NO_HOUSEHOLD` and `HOUSEHOLD_CHANGED` are
`GraphQLError` codes.

**Changing the GraphQL schema.** The old-bundle shim and its `findBreakingChanges` test
were deleted on 2026-11-25, and nothing replaces that test. Before you remove or change a
field or an input field, check by hand which deployed web bundle still uses it, and choose
the deploy order. Dropping a field a deployed bundle still selects fails GraphQL
validation for the whole query, so remove the web selections in an earlier release.

**The client API level** (design `docs/global/pwa/2026-12-10-client-version-check-design.md`).
The web sends `CLIENT_API_LEVEL` (`packages/types/src/clientApiLevel.ts`) on every `/graphql`
request (header `x-client-api-level`) and socket (`connectionParams.clientApiLevel`). No
header counts as level 0. The server refuses a level below `MIN_CLIENT_API_LEVEL`
(`apps/server/src/lib/clientApiLevel.ts`, now `0`) with the code `CLIENT_TOO_OLD` (socket:
close code `4426`), BEFORE it validates the query, and the web shows a full-page "Reload"
screen. `/mcp` is not checked.

- **Bump `CLIENT_API_LEVEL` by hand** in a PR that removes or changes a field, argument or
  input field that a deployed web bundle uses.
- **Raise `MIN_CLIENT_API_LEVEL` only in a LATER release** than the one that ships the web
  with the new level. Before you raise it, read the hourly `client-api-level via=… level=…
  requests=… refused=…` log lines (`lib/clientLevelLog.ts`) and check the old levels are gone.
- Cloud E2E runs with the minimum at `1` (`E2E_MIN_CLIENT_API_LEVEL`, read only in E2E mode),
  so a request in `e2e/` must send the level too (`makeGql` does).
- The server's `cors()` has no fixed list of allowed headers (`lib/cors.ts`), so a new web
  header passes the preflight of an old server. `cors.preflight.test.ts` checks it.

**The `User` row.** Two writers: the Clerk webhook (`lib/clerkWebhook.ts`) and the
request-path safety net `ensureUserOrLog` (`lib/userRow.ts`). `ensureUser` never fails a
request, never un-deletes, and logs only an error's name and code (a Prisma message prints
the email). The webhook route is mounted ABOVE `app.use(express.json(…))`
(`webhookRouteOrder.test.ts`).

**E2E-only routes** (`POST /e2e/household-members`, `GET /e2e/users/:id`) check no
signature and no session. They must stay inside `if (E2E_TEST_MODE)` in `index.ts`;
`webhookRouteOrder.test.ts` checks it.
