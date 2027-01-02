# Sub-locations (bags inside bags): design

Status: **in review** (written 2026-12-25). Owner answers to N1 to N15 recorded on 2026-12-25
(section 10). No question is open.
Built so far (web): W1a, W1b, W2, W3 merged; W4 (a Parent location field for a new pack
location, section 6; no third choice, owner review of #764) in review. A location a pack makes turns its warnings on (N9) since W4.

Plan: [`2026-12-25-sub-locations-plan.md`](2026-12-25-sub-locations-plan.md) (approved 2026-12-25).

Decisions this design builds on (all answered by the owner on 2026-12-11, not asked again):

- [Emergency supplies addendum](../../global/catalog-templates/2026-12-10-emergency-supplies-addendum.md),
  section 8 (Q42 to Q47, Q51, Q52 to Q61, Q63 to Q66) and section 4.5 (the three warning
  switches and the `!`, called "the warning icon" here: `TriangleAlert` since the owner's
  change of 2026-12-30, first a plain `!` mark, N14).
- [Brainstorming log](../../global/catalog-templates/2026-12-10-brainstorming-catalog-templates.md),
  *Sixth round* to *Ninth round*.

In this design, "Qnn" is an owner answer from those two files. "N1" to "N15" are the new
questions in section 10.

---

## 1. Goal

A location can sit inside another location. A mini bag sits inside a go bag, and the go bag
sits inside House or Car. Each bag has its own stock, dates, targets, log and notes, but no
members of its own. Moving a bag moves everything inside it.

**Words used in this design**

| Word | Meaning |
|---|---|
| top location | a location with no parent. Only a top location has members (`LocationMember` rows) |
| sub-location (bag) | a location with a parent |
| tree | a top location and every sub-location under it |
| level | how far a sub-location is under its top location. The top is level 0, its children level 1 |
| total view | a parent seen with "Include sub-locations" (Q44) |
| own view | a parent seen with "{name} only" (Q44, label: see N8) |
| TW words | 據點 is location, 子據點 is sub-location (N8) |

### 1.1 User stories

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | each mini bag in my go bag to have its own stock, dates and targets | see what is in a bag without opening it |
| household owner or manager | to see which mini bag is in which backpack, and which backpack is in House or Car | find a bag, and move a backpack with its bags in one step |
| location organizer | bags that take their people from the top location | not manage access for every small bag |
| location organizer | a warning icon beside a bag's name when something in it expires, is low, or was not checked for a long time | check the go bag only when it needs it |
| household member | to choose, for each parent, whether its lists include the bags inside | see House's daily stock without the go bag food, or see the go bag's total |
| household manager | an emergency pack to put a go bag inside House | keep the go bag with the house it belongs to |
| app coder (also an AI agent) | every access check to keep going through `authz.ts` | add trees without a new way to leak a location |

### 1.2 Examples

| Tree | Why |
|---|---|
| House › Go bag (Dad) › Power, First aid, Food | the owner's modular go bag (8.1) |
| Car › Go bag (Mom) | the same kind of bag, moved from House to Car (Q45) |
| House › Garage › Camping box | rooms and boxes, not only bags |
| Home stockpile (top) | a pack's stockpile as its own top location, as today |

### 1.3 Out of scope (later, as the owner said)

- A "by bag" view on the parent (Q57). The person opens the bag instead.
- "Move to another location" for item stock (Q39).
- Category icons (Q51). They belong to tags and the template data, not to locations.
- One sub-location per category bag in a go bag pack (8.4 says "could"; see N13).

---

## 2. Data model

### 2.1 Cloud (Prisma)

Changes to existing models only. **No new model**, so `emptyHouseholdWhere`,
`deleteHouseholdData` and the `/e2e/cleanup` SQL need no new entry (the plan still checks
them, see 2.5).

```prisma
model Location {
  // … existing fields …
  // Null = a top location. Set only by the location tree writers (2.3).
  parentId       String?
  // The top location of this row's tree. Equals `id` on a top location.
  // A copy of what the parent chain says, kept so a role check is ONE read.
  topLocationId  String
  // Section 4.5 warning switches (Q35, Q64, Q65). Set by an organizer.
  warnExpiring   Boolean  @default(false)
  warnNotChecked Boolean  @default(false)
  notCheckedDays Int      @default(180)   // 1 to 365 (Q65)
  warnLowStock   Boolean  @default(false)

  parent       Location?  @relation("LocationParent", fields: [parentId], references: [id], onDelete: NoAction)
  children     Location[] @relation("LocationParent")
  top          Location   @relation("LocationTop", fields: [topLocationId], references: [id], onDelete: NoAction)
  treeLocations Location[] @relation("LocationTop")

  @@index([parentId])
  @@index([topLocationId])
}

model Household {
  // … existing fields …
  // Q43: levels allowed under a top location. 1 to 8, default 4.
  maxLocationDepth Int @default(4)
}

model LocationPreference {
  // … existing fields …
  // Q44 / Q54: true = "Include sub-locations", false = "{name} only".
  // Null = the default (N5).
  includeSubLocations         Boolean?
  // Q56: with "Include sub-locations", show the bags' warnings too. Null = default (N5).
  includeSubLocationWarnings  Boolean?
}
```

**Why `topLocationId` is stored, not computed.**

| Option | Result |
|---|---|
| A. Store `topLocationId` on every row (chosen) | a role check stays one indexed read (`locationMember` joined through `top`). A move rewrites the column for the moved rows only (at most a few dozen rows) |
| B. Walk `parentId` on each check (a recursive SQL query) | rejected: every stock, cart and log read pays for it, and Prisma has no recursive query, so it would be raw SQL inside `authz.ts` |

The risk of option A is a wrong copy. Section 2.3 says how it stays right.

**Why `onDelete: NoAction`.** A parent with children must not be deleted by accident
(Q59 says the children move up by default). `NoAction` makes Postgres check the foreign
key at the END of the statement, so `deleteHouseholdData`, `deleteAllLocations` and the
household cascade, which delete every location of the household in one statement, still
work. A single `delete` of a parent fails unless the resolver moved or deleted the children
first. The plan proves both cases in cloud E2E (no unit test runs real SQL).

**Migration.** Add the columns, fill `topLocationId = id` on every row, then make it
`NOT NULL`. Every existing location becomes a top location with all switches off. The
migration is valid on a database built only from committed history.

**Creating a row.** A top location needs its own id in `topLocationId`. The writer makes the
id first (the same way the web makes ids for the bulk imports), or creates and then
updates inside one transaction. The plan picks one.

### 2.2 Local (Dexie)

- The next free Dexie version (v28 today; T4 may take one first) adds a `parentId` index to
  the `locations` store. The `Location` type in `packages/types` gains `parentId?: string`
  and the four warning fields.
- Local mode does not store `topLocationId`: it has no role checks, and the tree is small
  enough to build in memory (`lib/locationTree.ts`, shared by both modes).
- The upgrade function writes nothing: a missing `parentId` means a top location, and a
  missing switch means off. `on('populate')` needs no change.
- The household depth setting (Q43) and the view preferences (Q44, Q56) are stored the way
  local mode stores its other preferences today (the plan reads `lib/viewPreference.ts`
  first).
- Local `ItemStock` rows do not write `lastCheckedAt` today. The "Not checked" switch needs
  it, so local mode starts writing it with the cloud rules (M1: a count sets it, a
  conversion does not). See N10.

### 2.3 Tree rules (both modes)

| Rule | Detail |
|---|---|
| depth (Q43) | level(new parent) + 1 + height(the moved subtree) ≤ `maxLocationDepth`. A single location has height 0. Refusal: `BAD_USER_INPUT`, reason `LOCATION_TREE_TOO_DEEP` |
| no cycles | the new parent may not be the location itself or any location under it. Refusal: `BAD_USER_INPUT`, reason `LOCATION_CYCLE`. The check walks up from the new parent (at most 9 steps) |
| one household | parent and child are in the same household (`requireLocationInHousehold` for both) |
| the depth setting (Q43) | `setMaxLocationDepth(depth)`: owner or manager, 1 to 8, never below the deepest tree. Refusal names that tree: `LOCATION_TREE_TOO_DEEP` with `extensions.locationName` and `extensions.depth`, shown as "Go bag is 3 levels deep" |
| one writer | only `lib/locationTree.ts` (server) and the Dexie tree operations write `parentId` and `topLocationId`. Create, move, delete-with-children and import all call it |
| serialised | every tree write takes `lockHouseholdOrForbid` FIRST (2.4). Two moves at the same time cannot build a cycle, because the second one reads the tree after the first one committed |
| a check that the copy is right | a server test helper `assertTreeConsistent` runs after every tree test: `topLocationId` equals the top of the `parentId` chain on every row |

### 2.4 Moves, promotion and delete

| Action | What happens | Owner answer |
|---|---|---|
| move inside one tree | `parentId` changes; `topLocationId` stays. No access change | Q46 |
| move to another tree | `parentId` and `topLocationId` change for the moved row and every row under it. Access now comes from the new top | Q45 |
| sub-location becomes a top location (promotion) | `parentId = null`, `topLocationId = id` for it and its subtree. The dialog lists the people it had through its old top, all kept by default, and the person may change them. The server writes their `LocationMember` rows in the same transaction | Q47 |
| top location goes inside another (demotion) | its own `LocationMember` rows are deleted (a sub-location has no members); the dialog lists them under "Lose access" (N4) | Q45, Q47 |
| delete a location with sub-locations | the confirm lists the sub-locations. Default: move them up one level. Or delete them too | Q59 |
| delete a top location, children move up | the children become top locations. They get the deleted top's members with the same roles, so nobody gains or loses access (N3) | new |
| carts | a cart stays with its location in every move | Q52 |
| active location | stays active while the person still has access; else the existing fallback picks another and says so once | Q53 |
| local default "My Home" (`isDefault`) | stays a top location. It may hold sub-locations, but cannot be moved inside another (N11). It still cannot be deleted | new |

**The move mutation guards the dialog.** Like `checkout`, the client sends back what the
dialog showed: `moveLocation(id, parentId, expectedGain: [ID!], expectedLoss: [ID!],
members: [LocationMemberInput!])`. If the people who gain or lose access changed after the
dialog opened, the server refuses with `BAD_USER_INPUT`, reason `LOCATION_MOVE_CHANGED`,
and writes nothing. `members` is used only for a promotion. It never adds a "last save
wins" save.

### 2.5 Things that point to `Location`

| Model | Effect |
|---|---|
| `ItemStock`, `InventoryLog`, `Cart`, `CartItem`, `LocationNote` | unchanged. They stay with their location (8.2) and move with it |
| `LocationMember` | only on top locations (3.2) |
| `LocationPreference` | per location, sub-locations included (sort order, last visit, Q44, Q56) |
| `HouseholdActivity` | stores names, not ids, as today |
| `emptyHouseholdWhere`, `deleteHouseholdData`, `/e2e/cleanup` | no new model. The plan checks that the bulk deletes still pass with the self foreign keys (`purge-coverage.test.ts` and cloud E2E) |

---

## 3. Roles and permissions (cloud)

### 3.1 The rule

**A sub-location has no members of its own. Every role on a sub-location is the role on its
top location.** A household owner or manager with no role at the top location has no role
on its bags either, as today.

### 3.2 How the helpers change

Every change is inside `apps/server/src/lib/authz.ts`. No resolver compares a location id
or a user id itself.

| Helper | Change |
|---|---|
| `countedLocationRole(userId)` | unchanged; it is still the H18 filter |
| `requireLocationRole(ctx, locationId, role)` | reads the member row of `locationId`'s TOP location (one read through `Location.top`). The same `FORBIDDEN` for every refusal |
| `locationRoleOf(ctx, locationId, db)` | the same, with `db` (pass `tx` inside a transaction) |
| `requireLocationOrganizerOrManager` | unchanged; it calls `locationRoleOf` |
| `locationIdsWithRole(ctx, role?, { householdId }?)` | returns every location of every tree where the caller holds the role at the top. One query on `Location` (`top.members some …`), not a second membership query |
| `locationRolesByLocation(ctx, householdId)` | the map gets an entry for every sub-location, with the top's role. `Location.myRole` reads it, so a bag shows its inherited role |
| `countedOrganizerIds`, `locationIdsWithOrganizer` | read at the top, so `hasOrganizer` on a bag is the top's |
| `writableLocationIds`, `cartVerdict` | follow `locationIdsWithRole`, so a cart id of a bag passes for a participant of the top |
| new `requireTopLocation(ctx, locationId, db)` | refuses a sub-location with `BAD_USER_INPUT`, reason `SUB_LOCATION_HAS_NO_MEMBERS`. `setLocationRole`, `removeLocationRole`, `leaveLocation` and the invite writers (each id in `HouseholdInvite.locationRoles`) call it, under the household lock. An invite made before a demotion that names a now-sub-location gives no role there when used |

A guard test lists every `locationMember.` read outside `authz.ts` (for example the
`locationPeople` resolver and `hasLocationRole` on household members). Each one either
moves into a helper or reads the top on purpose. A new direct read fails the test.

### 3.3 Who may do what

| Action | Who | Source |
|---|---|---|
| see a bag, its stock, carts, log, notes | the same people as its top location | Q58, Q60 |
| create a sub-location | `organizer` of the top location (local: anyone) | N1 |
| rename, describe, set the warning switches of a bag | `organizer` of the top location (local: anyone) | Q64; rename rule of today |
| move inside one tree | `organizer` of the top location | N1 |
| move to another tree, demote a top location | `organizer` at both top locations | Q45 |
| promote a sub-location to a top location | `organizer` of its current top | Q47, N1 |
| delete a sub-location | household `manager` or `owner` (today's delete rule), or `organizer` of the top | N2 |
| change the depth setting | household `owner` or `manager` | Q43 |
| the view preferences (Q44, Q56) | each person for themselves, any role | Q44 |

`canChangeLocationRole` (`packages/types/src/locationRoles.ts`) gains no new case: a bag
has no roles to change. The web hides the role controls on a bag's page and shows the top
location's people read only (design guide *Patterns › Permissions*, "Read only, never
hidden").

### 3.4 Lock order (decision T16)

- `moveLocation`, `createLocation` with a parent, a delete with children and
  `setMaxLocationDepth` take `lockHouseholdOrForbid` FIRST in their transaction. Then they
  read the caller's roles and the tree through `tx`.
- None of them writes a `User` row, so none takes `lockUser`.
- A move to another tree changes access, so it is a role write: it follows the same rule as
  `setLocationRole`.
- `forgetRolesAroundEach` already clears the role caches around every `Mutation` field, so
  a move needs nothing extra there.

---

## 4. What people see

Every screen follows the design guide (`apps/design/src/content/docs/`). New rules go INTO
the design guide in the PR that builds them (4.9); code notes link to it.

### 4.1 Location names

| Place | Shows |
|---|---|
| everywhere a location is named in a sentence | the location's own name ("Power"), as stored, never `capitalize` |
| where the same name may appear twice, or the tree is not visible (switcher search results, the item Stock tab pager, the Move dialog, the activity log) | the path: "House › Go bag › Power" |
| copy rule | never "here" or "this location"; name the location (*Voice & Tone › Copy Guidelines*, `locales.test.ts`) |

### 4.2 The location switcher (sidebar `LocationSwitcher` and the mobile one)

- A foldable, indented tree, folded by default (Q42). A row with children has a fold
  button with an `aria-expanded` state.
- The branch that holds the active location is open, so the active row is always visible.
  Other open or folded states are remembered on the device.
- Sort by (name, last updated, last visited, custom) sorts the rows of each parent; a child
  never leaves its parent.
- A search shows every matching row with its indent and its path, like the tag rows of the
  entity switcher (*Patterns › Entity Switcher*, "tag rows").
- A sub-location can be the active location: Pantry, Shopping and Cooking work in it as in
  any location (Q54).
- The warning icon (4.7) shows at the end of a row.

### 4.3 "Include sub-locations" / "{name} only" (Q44, Q54, Q56)

> **Changed 2027-01-02 (owner request, and owner review of #775 round 2):** the menu
> with two radio items became ONE toggle button in row 2, "Include sub-locations"
> (`SubLocationToggle`, `aria-pressed`, inverted while on; on = the old "Include
> sub-locations", off = the old "{name} only"). There is no menu. The second switch, "Show warnings from sub-locations", is gone. With
> "Include sub-locations" on, each sub-location's warnings follow that sub-location's
> own warning switches (section 4.7), also when the parent has no warning; a line's
> colour and expiry always use every place. Reason: the owner found two switches for one
> idea confusing, and the panel looked broken when the parent had no warning. The server
> still stores `includeSubLocationWarnings`; the web no longer reads or sends it. An old
> local value is ignored. The rules people see: design guide *Patterns › List Toolbars*,
> *Sub-locations in the list*, and *Patterns › Notes*, *The warning panel*. The text
> below is the design as first approved.

- One choice per person per parent. It shows only on a location that has sub-locations.
- Where: the settings menu of the Pantry, Shopping and Cooking toolbars (the right-most
  control, *Patterns › List Toolbars*). The same choice applies to all three pages.
- With "Include sub-locations", a second switch: "Show warnings from sub-locations" (Q56).
- Saved per person: `LocationPreference` (cloud), the local preference store (local).
- Default: N5.
- Labels: "This location only" breaks the copy rule, so the label names the location (N8).

| Choice | Bag items in Pantry, Shopping, Cooking | Bag warnings (lines and the parent's warning icon) |
|---|---|---|
| {name} only | hidden; counts are the parent's own | hidden |
| Include sub-locations | shown, counted in the totals; each line names its bag | shown only when "Show warnings from sub-locations" is on (Q56, Q66) |

### 4.4 Pantry, Shopping, Cooking and carts on the total view

| Place | Behaviour | Source |
|---|---|---|
| Pantry line | one line per item, with the total of all places in the tree, and the bag names. Opening the line shows the amount in each place | Q44 |
| status of a line | the worst status of its places: "all bags OK" only when every place is OK. Targets stay on each place | Q44 |
| +/− and quantity edits | the existing quick update dialog (`components/item/QuickUpdateDialog/`) shows one row per place: the location's own stock first, then each sub-location below it, each with its own amount. A change in a row goes to that place only. When the item is in one place only, the line edits that place as today | N6 (owner, 2026-12-25) |
| "not stocked at {name}" groups, filters, search | "stocked" means stocked anywhere in the tree | filter pipeline |
| Shopping list | the needs of every place in the tree, each line naming its bag | Q54 |
| cart | the parent's cart (one per location and vendor), as today | Q52 |
| checkout | each line's stock goes to the place with the item's target. When more than one place has a target, the checkout dialog asks which one | Q55 |
| Cooking | uses what the tree holds. When an item is in several places, the dialog takes it from the parent's own stock first, then from the place whose date comes first; the person may pick another (N6) | new |
| item Stock tab | unchanged: it pages over every location, bags included, with the path as the page name | — |
| Settings › a location › Items | the location's own items only | — |
| "Remove all items" (Danger zone) | the location's own items only, never its bags' items | — |

On the own view and inside a bag, everything works as it does today.

### 4.5 Notes

- A bag's notes stay with the bag and move with it. Everyone who sees the top location
  sees them (Q58).
- On the total view, the notes panel shows the parent's own notes only. A bag's notes show
  when the person opens the bag (N7).
- Cart notes belong to the cart, so a checkout on the total view uses the parent's cart
  note, as today.

### 4.6 Settings › Locations and the location page

| Place | Change | Source |
|---|---|---|
| Settings › Locations list | the same foldable tree as the switcher. Drag reorders only among the rows of one parent. Moving INTO another location is never a drag | Q42 |
| the depth setting | on Settings › Locations, for an owner or manager: "Levels inside a location", 1 to 8. Others see it read only. A refused value says which tree is deeper | Q43 |
| the location page, quick actions | **Move to…** (Q46) and **Add a location inside {name}** (N1). Two taps: Move to… opens the picker, a pick moves at once when no access changes | Q46 |
| Move to… picker | the tree, with "No parent (top level)" first. The location itself and its subtree are not offered. A target that is too deep, or where the person is not an organizer, is shown disabled with the reason (*Patterns › Permissions*) | Q42, Q43, Q45 |
| move confirm | only when access changes: "Gain access" and "Lose access" lists of people. Promotion: the people list with role pickers, all kept by default | Q45, Q47 |
| a bag's page, People | read only: "People come from {top location}", the top's people, and a link to the top's page. No Add person, no Leave | 3.1 |
| delete confirm | lists the sub-locations, with "Move them up to {parent}" (default) or "Delete them too" | Q59 |
| the warning switches | three switches and the "Not checked" days (default 180, 1 to 365), for an organizer; read only for others | Q35, Q64, Q65 |
| location page switcher (entity switcher) | the tree, in the order of Settings › Locations | *Patterns › Entity Switcher* |

### 4.7 The three warning switches and the warning icon (section 4.5 of the addendum)

| Switch | An item stocked at the location counts when | Source |
|---|---|---|
| Expiring | the item's existing expiry warning is on (`expirationThreshold` days before `dueDate`) | Q35 |
| Not checked | `isStockStale(lastCheckedAt, notCheckedDays, now)` is true | Q65 |
| Low stock | `getStockStatus(quantity, refillThreshold)` is `error` (below the refill level; exactly at it is not counted) | Q35 refined |

- The switches are set once per location by an organizer (Q64). Everyone who sees the
  location sees the warning icon.
- The warning icon shows beside the location name in: the location switcher, Settings › Locations,
  and the location page title. It uses a warning design token, never a custom colour.
- The icon (N14): **`TriangleAlert`**, the item card's warning icon, 16 px, beside the
  location name, in the warning colour token. Its accessible name gives the counts, for
  example "Needs attention: 2 expiring, 1 low". **Changed by the owner on 2026-12-30**
  (review of #763): N14 first said a plain `!` mark, not `TriangleAlert`. The spec is in the
  design guide, *Components › Icons*, *The warning icon*.
- **The list behind the icon (owner, 2026-12-30, review of #763).** The Pantry pages show
  the location's warnings in the notes panel, after *About {location}*, with no new top bar
  button. The location page has the icon as a top bar button, left of Save, that opens a
  warning panel like the notes panel. Both list one section per warning that is on, each
  item a link to its item page, an item in a sub-location with that location's name.
  Design guide: *Patterns › Notes*, *Warnings in the notes panel* and *The warning panel*.
- The location page title no longer has the icon after its name: the top bar button
  replaced it (same review).
- **Top bar icon buttons get a warning dot (owner, 2026-12-30, review of #763 round 3).**
  The compact location switcher button and the Pantry notes button show a small solid
  circle in the warning colour at their corner, not the icon. Pressing a button with the
  dot shows the warning in more detail: the switcher list (the row with the icon) or the
  notes panel (its warnings section). Their names end in "needs attention". The icon
  stays beside names and rows. Design guide: *Components › Icons*, *The warning dot*.
  Round 4 (same day): the dot's centre sits on the button's top-right corner, half
  outside the button, so it never covers the button's text or icon. Round 5: a new note
  and a warning share one dot, split in half (left "new", right warning); the notes
  button is an outline button, inverted only when a note shows. Round 8 replaced rounds 5 to 7:
  the notes button and the warning button are inverted only while their panel is open,
  and the note icon is `StickyNote` with no note, `Sticker` with one or more.
- On a parent: its own items always count. Bag items count only with "Include
  sub-locations" AND "Show warnings from sub-locations" (Q56, Q66). With "{name} only" they
  never count.
- Accessibility: the warning icon has a name that gives the counts, for example
  "Needs attention: 2 expiring, 1 not checked". The same text is its tooltip (N15).
- The entity switcher rule "names only, no icons" gets one exception for the location warning icon
  (N14).

**Where the counts come from.** Cloud: a new query `locationWarnings` returns, for every
location the caller can see, its OWN counts per switch. The web adds the bag counts per the
person's choice, because it already knows the tree and the preferences. The counts are not
personal, so one answer serves every person. Local: the same counts, computed from Dexie.

### 4.8 Who sees what (cloud)

| Role | Sees |
|---|---|
| household `member` with a role at the top | the tree, read and write as their role allows |
| household `owner` / `manager` with no role at the top | the tree rows in Settings › Locations as "No access", as today (owner decision O24-A) |
| location `viewer` | the tree, the switches read only, Move to… hidden |

### 4.9 Design guide updates (made by the web PRs)

| Page | Update |
|---|---|
| *Patterns › Entity Switcher* | location rows as a tree; **must record the exception** to "names only, no counts and no icons": the `!` mark, for locations only (N14) |
| *Patterns › List Toolbars* | the "Include sub-locations" choice in the settings menu |
| *Patterns › Permissions* | a bag's people are read only; the disabled Move targets |
| *Components › Dialog* | the move confirm with "Gain access" / "Lose access" |
| *Voice & Tone › Copy Guidelines* | the path form "House › Go bag › Power" and when to use it |

---

## 5. Live updates, backups, MCP and the activity log

### 5.1 Live updates (cloud)

| Mutation | Publishes | Why |
|---|---|---|
| `createLocation` with a parent, `moveLocation`, delete with children | `LOCATION` (household level) | the tree and access changed; `LOCATION` refetches every active query |
| `updateLocation` with the warning switches | `LOCATION` | the warning icon changes for everyone |
| `setMaxLocationDepth` | `LOCATION` | a household setting about locations |
| `setLocationViewPreference` (Q44, Q56) | nothing (`publishesNothing`: personal, like `reorderLocations` since H7b) | only the caller's view changes |
| stock, cart, log and note writes in a bag | unchanged: one event per (kind, bag) | — |

- Delivery: `shouldDeliver` calls `requireLocationRole`, which now reads the top. So a
  bag's `STOCK` event reaches everyone at the top location. The web runner refetches the
  active stock queries for any `STOCK` event, so a parent's total view updates too (Q60).
- `QUERIES_BY_KIND` (kept by hand): add `LocationWarnings` under `STOCK`, `CATALOG`
  (refill level and expiry threshold are item settings) and `LOCATION`, and a row in the
  comment table.
- `live-publish.guard.test.ts`: every new mutation goes in `publishes` or
  `publishesNothing`.

### 5.2 Backups (export and import)

- Export: each location carries `parentId` and the four switch fields. The household
  carries `maxLocationDepth`. View preferences are personal and are not in a backup.
- Import of an old file (no `parentId`): every location is a top location, as today.
- Import of a tree: parents are written before children. A parent must be in the same file
  or already in the household. Cycles are refused. A tree deeper than the setting is
  refused with a message that names the tree (N12).
- Cloud import: the location input gains optional `parentId` and switch fields. A
  sub-location in an import gets no member rows; a top location gets the importer as
  organizer, as today. Every import still starts with `requireCatalogRole(ctx, 'manager')`.
- Backups keep everything the household made (owner rule 2026-12-13): the tree and the
  switches are household data.

### 5.3 MCP read tools

- `list_locations`: add `parentId` and `path` to each location. The document in
  `lib/mcp/documents.ts` selects `parentId`; the tool builds the path.
- Other tools stay per location: each bag is a location, so `get_shopping_needs` and
  `get_carts` work on a bag as they do today. A tree-wide argument is later, if agents need
  it.
- `SERVER_INSTRUCTIONS`: one line, "A location may sit inside another (a bag inside a
  house). Each location's stock is its own; a parent's numbers do not include its
  sub-locations." Location names are already listed there as text people wrote.
- No write tool changes.

### 5.4 The activity log

- A new action `LOCATION_MOVED`, written by `recordActivity(tx, entry)` as the LAST step of
  the move transaction. `details`: `{ locationName, fromName, toName, gained, lost }`
  (names and counts; `toName: null` for a promotion). A move changes who may see stock, so
  owners and managers should see it, like a role change.
- A delete with children keeps `LOCATIONS_DELETED`, with the count of every location
  deleted.
- Creating a sub-location and switching a warning are not logged (creating a location is
  not logged today).
- A new enum value reaches deployed bundles: the plan checks how the web shows an action it
  does not know before the server sends one (risk R5).

---

## 6. The link to T4 (emergency packs)

T4 ships first, with two choices in its "where" step: a new location, or the active
location. Sub-locations add the third choice the owner already approved (Q30):

| Choice | What the pack does |
|---|---|
| A new location (default for a go bag) | `createLocation(name)`, then `addFromTemplate({ stockAt })`, as T4 does |
| **Inside {location}** (new) | the person picks a parent from the tree, then `createLocation(name, description, parentId)`, then `addFromTemplate({ stockAt })` at the new bag |
| The active location (home stockpile) | `addFromTemplate({ stockAt: activeId })`, as T4 does |

- The third choice shows only when the server knows `parentId` (after release R1, section
  7) and the person may create a sub-location somewhere (organizer of a top location;
  local: always).
- The picker is the Move to… picker (4.6), with the same disabled rows and reasons.
- One run makes one location or one sub-location (Q31). A go bag with one sub-location per
  category bag is N13.
- A location made by a pack turns its warning switches on (N9).
- This is a small web PR after the sub-location web PRs. It changes the T4 "where" step
  only.

---

## 7. Release order and the client API level

**The server goes first** (the root rule: new fields and OPTIONAL arguments only, then the
web after Railway shows the server as active).

| Release | Contents | Why this order |
|---|---|---|
| R1, server only | the migration (2.1); tree-aware `authz.ts`; new fields `Location.parentId`, `Location.topLocationId`, the switch fields, `Household.maxLocationDepth`, the preference fields; optional arguments: `createLocation(parentId)`, `deleteLocation(withSubLocations)`, `itemStocks(includeSubLocations)`, `CheckoutItemInput.locationId`, the per-line location in `ConsumeRecipesInput`, the switch fields in `UpdateLocationInput`, `parentId` in the import inputs; new mutations `moveLocation`, `setMaxLocationDepth`, `setLocationViewPreference`; new query `locationWarnings`; `LOCATION_MOVED`; MCP `list_locations` | no web can build a tree before the role checks read the top. With no tree in the database, every check gives the same answer as today |
| R2, web | the tree UI, Move to…, the depth setting, the bag People view, Dexie v28, local tree operations | needs R1 live |
| R3, web | the total view (Q44), checkout and cooking targets, the warning switches and the warning icon, local `lastCheckedAt`, "Mark as checked" (N10), the T4 third choice | needs R2; may join R2 if both are ready |

**`CLIENT_API_LEVEL`: no bump.** Nothing is removed or changed; every argument and input
field is new and optional.

**Old bundles after trees exist** (a PWA may stay open for days):

| Old bundle does | Result | Acceptable because |
|---|---|---|
| reads `locations` | bags show as flat locations; stock, carts and notes work | nothing breaks; the next reload shows the tree |
| reorders | sends a flat list; the server keeps each row's number and sorts within each parent | the person's own order only |
| deletes a parent | `withSubLocations` is absent, so the children move up (the safe default) | no stock is lost |
| opens a bag's people page and adds a person | `SUB_LOCATION_HAS_NO_MEMBERS`; the old page shows its general error | rare; no wrong access is written |

If the owner wants old bundles gone before people build trees, R3 can raise
`MIN_CLIENT_API_LEVEL` in a later release, after the hourly `client-api-level` lines show
the old levels are gone. This design does not need it.

---

## 8. Risks

| # | Risk | What the plan does |
|---|---|---|
| R1 | a role check that still reads `locationMember` by the bag's own id refuses everyone at a bag, or (worse) a query that lists locations misses the top filter and leaks a tree | every check stays in `authz.ts`; the guard test of 3.2; RBAC tests with a fixture that has a bag under a top where the caller has NO role, and a bag under another household's top |
| R2 | `topLocationId` drifts from the `parentId` chain | one writer (`lib/locationTree.ts`); `assertTreeConsistent` after every tree test; cloud E2E reads the rows back after a move |
| R3 | the self foreign keys block a bulk delete (`deleteHouseholdData`, `deleteAllLocations`, `/e2e/cleanup`, a household cascade) | `NoAction`, not `Restrict`; cloud E2E deletes a household with a 3-level tree |
| R4 | two people move locations at the same time and build a cycle | the household lock first; the cycle check reads through `tx` |
| R5 | an old bundle meets the new `LOCATION_MOVED` action in the activity log | the plan checks the web's fallback for an unknown action before R1 |
| R6 | a write on the total view goes to the wrong place | N6: the quick update dialog has one row per place, and every write names one location |
| R7 | the warning icon costs a big read on every page | one `locationWarnings` query per household, own counts only; local reads Dexie once |
| R8 | "Not checked" shows the warning icon on every new pack at once, because new stock rows have no `lastCheckedAt` | N9 and N10: a "Mark as checked" action, and the person sees why in the `!` name |
| R9 | the active location moves to a tree the person cannot see | reuse today's fallback (Q53); a test moves the active bag to a top where the person has no role |
| R10 | a person with no role at the new top still has the bag open in a tab | the next event or refetch is refused; the page shows today's "no access" fallback |

---

## 9. Rough split into PRs and releases

The plan comes after the owner approves this design. One feature PR at a time (owner rule
2026-12-13).

| PR | Contents | Release |
|---|---|---|
| S1 server: tree and access | migration; `lib/locationTree.ts`; tree-aware `authz.ts`; `requireTopLocation`; `createLocation(parentId)`, `moveLocation`, delete with children, `setMaxLocationDepth`; `LOCATION_MOVED`; live publish; import `parentId`; MCP `list_locations` | R1 |
| S2 server: views and warnings | `includeSubLocations` reads; checkout and cooking target locations; `setLocationViewPreference`; switch fields; `locationWarnings`; server `markStockChecked` reuse | R1 |
| W1 web: the tree | Dexie v28 and local tree operations; GraphQL documents; the tree in the switcher and Settings › Locations; Move to…, promotion and delete dialogs; Add a location inside; the depth setting; a bag's People view; design guide pages | R2 |
| W2 web: the total view | the Q44 / Q56 choices; Pantry, Shopping, Cooking and checkout on the total view | R3 |
| W3 web: warnings | the switches; the warning icon; local `lastCheckedAt`; "Mark as checked" | R3 |
| W4 web: T4 third choice | "Inside {location}" in the pack's "where" step | R3 |

S1 and S2 may be one PR if small enough. W2 and W3 do not touch the same files much, but the
one-PR-at-a-time rule still holds.

---

## 10. New questions for the owner

Only questions the owner answers of 2026-12-11 did not decide. The owner answered them on
2026-12-25 (PR #711): all as recommended except N6 and N8 (changed). N14 was decided the same day: a plain `!` mark.

| # | Question | Recommendation | Owner answer (2026-12-25) |
|---|---|---|---|
| N1 | Who may create a sub-location, move a location inside one tree, or promote a sub-location? (Q45 covers only moves between trees) | **An `organizer` of the top location** (local: anyone). It is the same person who renames the location and sets its warnings | As recommended |
| N2 | Who may delete a sub-location? Today only a household `owner` or `manager` deletes a location | **Owner or manager, and also an `organizer` of the top location.** An organizer who may add a bag should be able to remove it. Deleting a TOP location stays owner or manager only | As recommended |
| N3 | When a top location is deleted and its sub-locations move up, they become top locations. Who are their members? | **The deleted top's members, with the same roles.** Nobody gains or loses access. The confirm says so | As recommended |
| N4 | When a top location goes inside another (demotion), what happens to its own member rows? | **They are deleted.** The confirm lists those people under "Lose access" (unless they hold a role at the new top). A later promotion offers the new top's people, not the old rows | As recommended |
| N5 | Default of the Q44 choice and the Q56 switch, before a person picks | **"Include sub-locations", with warnings from sub-locations on.** A parent of bags (a go bag) would look empty with "{name} only", and its warnings are the reason for the feature. People with no sub-locations never see the choice | As recommended |
| N6 | On the total view, an item may be in several places. Which place does a write change: Pantry +/−, cooking, a quantity edit? | **Pantry: the merged line's amount is read only; the person opens the line and changes one place.** In one place only, the line edits that place. **Cooking: the parent's own stock first, then the place whose date comes first; the person may pick another place** | **Changed:** the Pantry total is not read only. The quick update dialog shows one row per place (the location's own stock, then each sub-location), each with its own amount; a change goes to that place. Cooking: as recommended |
| N7 | On the total view, does the notes panel show the bags' notes too? | **No: the parent's own notes only.** A bag's notes show when the person opens the bag (the same as Q57: open the bag for its details) | As recommended |
| N8 | Labels. "This location only" breaks the copy rule (never "this location"). What are the words? | **EN: "Include sub-locations" / "{name} only"; "Add a location inside {name}"; "Move to…". TW: 「包含子據點」/「只看 {name}」; 「在 {name} 裡新增據點」; 「移到…」.** The UI word is "sub-location" (TW 子據點), not "bag", because a sub-location may be a room or a box | **Changed:** TW uses 據點 for location, so a sub-location is 子據點. Labels: 「包含子據點」/「只看 {name}」; 「在 {name} 裡新增據點」; 「移到…」. EN as recommended ("sub-location", not "bag") |
| N9 | Defaults of the three warning switches | **Off for every existing and every new location. A location made by an emergency pack turns all three on** (and keeps "Not checked" at 180 days) | As recommended |
| N10 | "Not checked" needs `lastCheckedAt`. Local mode never writes it, and the web has no "checked, nothing changed" action, so a new bag shows the warning icon until each number is saved again | **Add both in this feature:** local mode writes `lastCheckedAt` with the cloud rules, and a bag's Pantry gets **Mark as checked** (selected items, or all), using the existing `markStockChecked` in cloud. `participant` or higher | As recommended |
| N11 | May the local default "My Home" (`isDefault`) go inside another location? | **No.** It stays a top location (it is the fallback when the active location is gone). It may hold sub-locations | As recommended |
| N12 | A backup's tree is deeper than the household's depth setting. What does the import do? | **Refuse the import, with a message that names the tree and its depth,** so the person raises the setting and tries again. Nothing is moved silently | As recommended |
| N13 | Should a go bag pack create one sub-location per category bag (power, first aid, …), as 8.4 says it "could"? | **Not in the first version.** One run makes one location or sub-location (Q31). The person runs the pack again, or adds bags by hand. Revisit after the owner uses it | As recommended |
| N14 | The design guide says the entity switcher shows "names only, no counts and no icons". The owner wants the warning icon in the location switcher | **Allow the warning icon as the one exception, for locations only,** because it is a status the person acts on, not decoration. Update *Patterns › Entity Switcher* | **Decided:** a plain `!` mark (not `TriangleAlert`), in the warning colour token, with an accessible name that gives the counts. It is the one exception to the entity switcher's "no icons" rule, for locations only; the design guide page records it when it is built. **Changed by the owner on 2026-12-30** (review of #763): the icon is `TriangleAlert`, the same warning icon as the item card, still in the warning colour token with the counts as its name |
| N15 | What happens when a person taps the warning icon? | **Nothing new in the first version:** its name and tooltip give the counts ("2 expiring, 1 not checked"). A tap on the row opens the location as before. A filtered "needs a look" list is a later idea | As recommended |

---

## 11. What the addendum got wrong or left out

| The addendum says, or does not say | What is true | What this design does |
|---|---|---|
| Q44 label "this location only" | the copy rule forbids "this location" (`locales.test.ts`) | "{name} only" (N8) |
| 4.5: "`ItemStock.lastCheckedAt` exists in `packages/types` but no page shows or sets it" | cloud writes it since the MCP work (`upsertItemStock`, `checkout`, `consumeRecipes`; rule M1). Local mode does not write it at all | local starts writing it; "Mark as checked" (N10) |
| 4.5: "the household list" shows the `!` | there is no "household list" of locations other than Settings › Locations and the switchers | the warning icon shows in the switchers, Settings › Locations and the location page title |
| section 8 says nothing about the entity switcher rule "no icons" | the design guide forbids icons there | N14 |
| Q43: "4 levels under a top location" | not said whether the top counts | the top is level 0; 4 means four levels of bags under it |
| Q59: children "move up one level" | when the deleted location is a top location, the children become top locations and need members | N3 |
| Q47: promotion and demotion | demotion leaves member rows that a sub-location may not have | N4 |
| Q44, Q55: writes on the total view | only checkout was decided; Pantry edits and cooking were not | N6 (decided 2026-12-25) |
| Q58: who sees a bag's notes | not said whether the parent's total view shows them | N7 |
| Q64: who sets the switches | for a sub-location, "an organizer there" means an organizer of its top location (a bag has no members) | 3.3 |
| Q42: drag reorders | the cloud reorder sends every row of the household (H5 task F.2), and old bundles send a flat list | the server sorts within each parent and accepts a flat list (section 7) |
