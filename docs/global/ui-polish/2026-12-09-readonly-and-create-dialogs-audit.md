# Audit: read only, never hidden; a create dialog is a quick action

Date: 2026-12-09. Owner request after PR #569 (descriptions UI). Branch
`docs/ux-rules-readonly-dialogs`. The two rules are in the design guide:
*Patterns › Permissions and read-only* (rule 1) and *Patterns › Forms* (rule 2).

The audit counts the notes UI of the open PR #570 too.

## The two rules

**Rule 1 — Read only, never hidden.** The app is for close friends and family in one
trust circle. A person who may not edit something can still SEE it, read only. Do not
hide data from a person only because they cannot edit it.

- Scoping is not this rule. A person with no role at a location does not read that
  location's stock, carts, notes or people. The server decides who can read what. This
  audit changes no server rule.
- A button that only starts a change (Add, Delete, Invite) may still be hidden. The rule
  is about data.

**The empty value (one way, everywhere):**

| Where the value shows | Empty value |
|---|---|
| a read-only FORM (a detail page, a dialog with fields) | the field shows, empty. A read-only field has no placeholder and no counter, so an empty box says "nothing here" |
| outside a form (a note, a list line, a card text) | left out. No "No description" text |

Why: every read-only form already shows its empty fields (an item with no package unit,
a vendor with no description for a member). Notes (#570) and list lines
(`DescriptionLine`) already leave an empty value out. So only two places had to move.

**Rule 2 — A create dialog is a quick action.** It asks only for what is needed to
create the row, usually the name. Descriptions and other secondary fields are not in a
create dialog. The person adds them later on the row's page.

## Rule 1: places that check a role

Legend: ✅ follows the rule. ❌ hides data, fixed in this branch (all four ❌ rows are fixed). ⏸ hides data, but a fix
needs a server change or an owner decision: not changed, proposed below.

| Place | File | Who | Current behaviour | Follows? | Fix or reason |
|---|---|---|---|---|---|
| Location page, name | `routes/settings/household/locations/$id.tsx` | participant, viewer, an owner or manager with no role there | the name only in the heading; no Name field | ❌ | the Name field shows read only (`LocationNameField readOnly`) |
| Location page, description | same | same | the read-only Description shows only when it has text | ❌ | a read-only form shows every field: the empty field shows too |
| General › household name card | `components/settings/HouseholdNameCard/` | manager, member | the name as plain text; the description only when it has text | ❌ | a read-only Name field and the Description field, empty too |
| Members › "No location roles" | `components/household/MemberList/`, `routes/settings/household/members.tsx` | member | the mark is hidden (`showLocationRoleMarks={canManageMembers}`); the server sends `hasLocationRole` to every role | ❌ | the text shows to everyone; the **Give a location role** link only to an owner or manager. Was owner decision O28-A ("a member sees no mark"); rule 1 replaces it |
| Settings › Tags › a tag type (name, colour, full description) | `routes/settings/household/tags/index.tsx`, `components/tag/EditTagTypeDialog/` | member | no way to open the tag type; the description shows as one cut-off line | ❌ | a **View** button opens the same dialog read only, with Close |
| Settings › Activity (page and link) | `routes/settings/household/activity.tsx`, `routes/settings/index.tsx`, `HouseholdSidebar.tsx` | member | no link; the page says no access | ⏸ | the server's `householdActivity` asks `manager`. Needs a server change and an owner yes |
| Members › Open invites | `routes/settings/household/members.tsx` | member | the section is hidden | ⏸ | `householdInvites` asks `manager` (owner decision O13-A). An invite link is a key to join, so the owner should decide |
| Members › e-mail of each person | server `householdMembers` | member | no e-mail | ⏸ | the server leaves it out for a member (O13-A). Personal data: owner decision |
| Members › "Waiting for {name} to accept" | `MemberList` | manager, member | not shown | ⏸ | the server sends `Household.pendingTransfer` to the owner only |
| Settings › Locations, a location where a member has no role | `components/location/LocationList/` | member with no role there | the row is text, not a link; the description is one cut-off line | ⏸ | the location page reads `locationPeople`, which the server refuses here (scoping). Showing the name and description needs a page that works without the people list. Proposed follow-up |
| Access tokens | `components/settings/AccessTokensCard/` | everyone | each person sees only their own tokens | ✅ | a token is one person's key, not household data |
| Item › Info tab | `routes/items/$id/index.tsx`, `ItemForm` | member | every field read only, the note says why | ✅ | |
| Item › Stock tab | `routes/items/$id/stock.tsx` | viewer | numbers read only, steppers off | ✅ | |
| Item › Tags, Vendors, Recipes tabs | `routes/items/$id/{tags,vendors,recipes}.tsx` | member | badges shown, `aria-disabled` | ✅ | |
| Vendor, recipe, shelf, tag › Info tab | `VendorInfoForm`, `RecipeInfoForm`, `shelves/$shelfId/index.tsx`, `TagInfoForm` | member | fields read only, the empty description too | ✅ | |
| Vendor, recipe, shelf, tag › Items tab | `routes/settings/household/*/$id/items.tsx` | member | the list shows, checkboxes off | ✅ | |
| Shelf › Filters tab | `shelves/$shelfId/filters.tsx` | member | filters read only | ✅ | |
| Settings lists (Tags, Vendors, Recipes, Shelves, Locations) | `routes/settings/household/*/index.tsx` | member | every row shows; Add, Delete, drag hidden; `ReadOnlyNote` | ✅ | only change buttons are hidden |
| Pantry, shelf, vendor, recipe views | `components/pantry/*` | viewer | rows and numbers show; Add, quick edit, Select hidden | ✅ | the item page shows the same numbers read only |
| Cart page | `routes/shopping/$vendorId.tsx` | viewer | checkboxes and amounts shown disabled | ✅ | |
| Cooking | `routes/cooking.tsx` | viewer | checkboxes disabled; Done hidden | ✅ | |
| Quick edit dialog, Stock settings | `QuickUpdateDialog` | member | the settings read only | ✅ | |
| Notes panel (#570) | `components/notes/*` | viewer | notes with text show read only; no notes button when no note | ✅ | outside a form: an empty value is left out |
| Location page, people list | `LocationPeopleList` | participant, viewer | every person and role shows; no role menu, no Remove | ✅ | |
| Members › each person's role | `MemberList` | manager, member | the role as text | ✅ | |
| Danger zones | `HouseholdDangerZone`, `LocationDangerZone` | not the owner / organizer | hidden | ✅ | buttons only, no data |
| `LocationSwitcher` | `components/shared/LocationSwitcher/` | viewer | every location, with "View only" | ✅ | |
| Add Item dialog sections | `NewItemDialog` | member | the create sections are hidden | ✅ | they only create; the member can still pick an existing item |

## Rule 2: create dialogs and forms

| Dialog | File | Asks for | Description? | Follows? | Fix or reason |
|---|---|---|---|---|---|
| Add Location | `routes/settings/household/locations/index.tsx` (`AddNameDialog`) | name | no | ✅ | |
| New Vendor | `components/vendor/NewVendorDialog/` | name | no | ✅ | |
| New Recipe | `components/recipe/NewRecipeDialog/` | name | no | ✅ | |
| New Tag Type (Settings › Tags) | `TagTypeInfoForm`, create mode | name, colour | no (edit mode only) | ⚠️ | the colour has a default, so it is not needed. Reported, not changed: the colour is how a tag looks from the first moment |
| Add Tag (Settings › Tags) | `TagInfoForm fold={false}` | name, type (preset, read only), parent | no (`showDescription` off) | ⚠️ | the parent is optional. Reported, not changed: it places the tag in the tree |
| New Tag / New Tag Type / New Vendor (item tabs) | `AddNameDialog` | name | no | ✅ | |
| Add Shelf | `components/shelf/AddShelfDialog/` | name, type, and for a filter shelf the filters | no | ⚠️ | reported, not changed: a filter shelf with no filter shows nothing, so the filters are part of creating it |
| Add Item | `components/item/NewItemDialog/` | name, Stock Settings, Tags | no | ⚠️ | reported, not changed: the sections were an owner decision (template fill form, F.9) and are filled by a template pick |
| Invite someone | `components/household/InviteDialog/` | household role, location roles | — | ✅ | all are needed for the invite |
| Add person (location) | `components/location/AddLocationPersonDialog/` | person, role | — | ✅ | |
| New access token | `components/settings/AccessTokensCard/NewAccessTokenDialog.tsx` | name, expiry, household | — | ✅ | the expiry and household are part of the token |
| Create household (switcher) | `components/household/CreateHouseholdDialog/` | name (optional) | no | ✅ | |
| Create household (no household screen) | `components/household/NoHouseholdScreen/` | name (optional) | no | ✅ | |

No create dialog asks for a description. Nothing was changed for rule 2.

## What was fixed (this branch)

| Fix | Commit message | Tests | Mutation that went red |
|---|---|---|---|
| Location page: name and description read only | `fix(locations): show the name and description read only …` | `locations/$id.cloud.test.tsx` (4 changed or new), `$id.stories.test.tsx`, `LocationNameField.stories.test.tsx` | the read-only name branch removed (5 red); description back to "only when it has text" (2 red) |
| Household name card read only | `fix(settings): show the household name and description read only …` | `HouseholdNameCard.test.tsx`, `.stories.test.tsx`, `index.cloud.test.tsx` | name back to plain text (7 red); description only with text (2 red) |
| Members: "No location roles" for everyone | `fix(members): show No location roles to every household role` | `MemberList.test.tsx`, `.stories.test.tsx`, `members.cloud.test.tsx` | the mark gated on the link right again (3 red); the link for everyone (2 red) |
| Tag type View for a member | `feat(tags): a household member can open a tag type read only` | `catalogReadOnly.test.tsx` (member and manager), `EditTagTypeDialog.stories.test.tsx` | no View (1 red); name not read only (2 red); Save shown when read only (2 red) |

A survived mutation: the location page's `showFields` (no field on the no-access screen)
can be removed with every test green. In the tests the location is never in the list on
that screen, so no field shows either way. It is kept as a safe default.

## Proposed follow-ups (need the owner)

1. Activity for a member: the server would need `householdActivity` to ask `member`.
2. Open invites for a member: read only (no Copy link?) — an invite link lets anyone
   join, so the owner decides.
3. E-mail of each person for a member.
4. "Waiting for {name} to accept" for a manager and member: the server sends
   `pendingTransfer` to the owner only.
5. A location page for a member with no role there: the name and description, read only,
   without the people list.
