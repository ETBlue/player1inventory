### Vendor Management

Vendor CRUD at `/settings/household/vendors`. Vendors are separate entities (not tags) used for filtering items in shopping mode.

**Vendor type** (`packages/types/src/index.ts`): `id`, `name` (the mirror), `names`, `description?`, `links?` (since catalog templates plan PR L2), `createdAt`

**Operations** (`src/db/operations.ts`): `getVendors`, `createVendor`, `updateVendor(id, updates: Partial<Omit<Vendor, 'id'>>)`, `deleteVendor`, `getItemCountByVendor`

**Cart lifecycle side effect:** `createVendor` also creates a permanent shopping cart with `id = vendor.id`. `deleteVendor` also deletes that cart and all its cart items. This enforces the 1:1 vendor↔cart invariant. In cloud mode, the same logic runs in the server's `vendor.resolver.ts`.

**Hooks** (`src/hooks/useVendors.ts`): `useVendors`, `useCreateVendor`, `useUpdateVendor` (takes `{ id, updates }`), `useDeleteVendor`, `useItemCountByVendor` — all dual-mode (local: TanStack Query + Dexie; cloud: Apollo GraphQL)

**Routes**: `src/routes/settings/household/vendors/index.tsx` — vendor list. Its New button opens `NewVendorDialog`, which goes to the detail page after save

**Components**:
- `src/components/vendor/VendorCard/index.tsx` — displays one vendor with a delete button; vendor name links to the detail page. Accepts `itemCount` and `onDelete` (the actual delete operation; return its promise, so `DeleteButton` can show a failed delete); wraps `DeleteButton` internally with an `itemCount`-based dialog description
- `src/components/vendor/VendorInfoForm/index.tsx` — presentational form component (name input + Save) used by the Info tab. With `saveSlot` (the Info tab) its Save goes to the top bar; without it the full-width Save stays at the end of the form. Since issue #540 it compares with its own saved baseline, moved on a save, not with the `vendor` prop: the page stays after Save, and until the list is read again the prop still holds the old name

**Item counts**: Vendor list displays item count for each vendor (e.g. "Costco · 12 items") using `useVendorItemCounts()` hook.

**Settings link**: the household sidebar (`src/components/app-shell/Sidebar/HouseholdSidebar.tsx`) and the mobile `/settings` accordion (`src/routes/settings/index.tsx`), both with the `Store` icon

**Assignment UI**: `src/routes/items/$id/vendors.tsx` — Vendors tab of the item page (its own tab since 2026-11-24; it was under a Relation tab before). Click-to-toggle badges, immediate save via `useUpdateItem`. "New Vendor" button inline with badges opens `AddNameDialog` to create and immediately assign a vendor. No Save button (same as tags tab).

**Vendor detail page**: `src/routes/settings/household/vendors/$id.tsx` — Tabbed layout (Info + Items; tabs in row 2 since 2026-12-07; see `routes/settings/CLAUDE.md`, *The tabs in row 2*). Info tab: edit vendor name; Save is in the top bar (since 2026-12-07, issue #540; see `routes/settings/CLAUDE.md`, *Save in the top bar on the detail pages*). Items tab: combined search+create input with a searchable checklist of all items showing their current vendor assignments; a tick changes only a draft, and the top bar Save writes every tick in one write (`useSetVendorItems`, since location items tab plan PR W3). "Select all shown" ticks the shown rows. Rows keep their group (assigned / not) from the saved list until Save. Typing a name that matches no items reveals a `+ Create "<name>"` row — clicking it or pressing Enter creates the item inline (no dialog) and immediately assigns it to this vendor; pressing Escape clears the input.

The Items tab is a **global** assignment surface: rows carry `showStock={false}`, order is assigned-then-unassigned with no active/inactive split, and create-from-search opens Add Item (`NewItemDialog`) with a `context` (`catalogOnly: true` and this page's own part), so the new item is stocked in no location and a template can fill it (search Create design, 2026-12-04). See `settings/CLAUDE.md` for the three rules.

**Dirty state**: `src/hooks/useVendorLayout.tsx` — same pattern as `useItemLayout`. Navigation guard on parent layout covers the Info tab and the Items tab's draft. Leaving it with edits opens `UnsavedChangesDialog` (Cancel · Discard · Save); see `routes/settings/CLAUDE.md`, *The unsaved-changes dialog on the detail pages*.

**Navigation:**

Back button and post-action navigation use `useAppNavigation()`: the one Back rule of `lib/backTarget.ts` (page levels; see `apps/web/src/hooks/CLAUDE.md`). The layout's Back falls back to the vendor list. After a save the page stays (since 2026-12-07, issue #540; before, Save went Back). After a delete it goes Back by the same rule (fallback `/`).

### What a household member sees (cloud, households H5 task F.5)

A household `member` may read the catalog but not change it. The server checks every write (`requireCatalogRole`); the page only hides what would fail. All of it reads `usePermissions()` (`src/hooks/usePermissions.ts`). Local mode is unchanged.

- **List page:** no New Vendor and no delete. A `ReadOnlyNote` above a non-empty list says "Only a household owner or manager can add or change these." (`settings.catalogReadOnly`). An empty list says the same instead of "Create your first vendor to get started!".
- **Info tab:** the name is `readOnly`, no Save, no Delete, and the note "Only a household owner or manager can change this." (`settings.catalogReadOnlyItem`).
- **Items tab:** the checkboxes are disabled, with no Save and no "Select all shown". They still show which items carry the vendor.

- **While the role is not known** (`usePermissions().roleKnown` is `false`: `GetHousehold` is loading, or it failed with nothing cached), the write controls are hidden too, but no note shows. The note would be untrue for an owner.
- **The Info form waits for the role before it mounts** (`isLoading`). Its name field has `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount, so a form mounted read-only while the role loads would never take the focus for an owner. If the role cannot be read, the form shows read only, with no note. `'whenIdle'` focuses only when nothing else on the page has the focus, so a late form never closes the open title switcher (bug doc `docs/global/bugs/2026-12-28-bug-neon-locations-timeout.md`).
- **Search on the Items tab:** a member gets no `+ Create`, and a line under the search row says why: `items.createReadOnly` ("Only a household owner or manager can create a new item."). Same trigger as the button: a search with no exact match.
- **Tests:** `routes/settings/household/catalogReadOnly.test.tsx` (list), `catalogDetailReadOnly.test.tsx` and `catalogInfoRoleArrives.test.tsx` (Info tab), `catalogItemsReadOnly.test.tsx` (Items tab). Each role test has a member and a manager who differ only in the household role.

**Names in two languages** (catalog names PR 5): the vendor name field is a `LocalizedNameField` with an **Other languages** fold, and a create stores the typed name under the app language. See `routes/settings/CLAUDE.md`, *The name field on the detail pages*.

**Links** (catalog templates plan PR L2, design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 5.1): the vendor
Info tab has a **Links** field (`LinksField`, `components/shared/LinksField`) under the
description. Each link has a kind, chosen in a dropdown in the link's first row:
**Website** (官網), **Online shop** (線上購物), **Store list** (門市據點). Plan PR L2 made it a
group of three buttons; plan PR L2b (2026-12-11, owner request) made it a dropdown, because a
stray tap changed the kind unseen (design guide *Patterns › Forms*, the exception under *A
choice of 2 or 3 options*). The link's second row is the address and an "Open … in a new
tab" icon link. A new row starts as Website. A kind this app does
not know (a newer app added it) is listed under **Other links**: it opens, it can be
removed, and a save keeps it. `VendorInfoForm` keeps the list and its saved baseline like
the name, sends `links` in `onSave` only when the list changed, and turns Save off while a
row has an error. The cloud update sends `links` through `linksVar` (`lib/linkInput.ts`);
`GetVendors`, `CreateVendor` and `UpdateVendor` select `links { url kind title }`. Since
plan PR L2d the dropdown also has **Custom**, which shows a title input in row 1. A Custom
vendor link keeps its stored kind (the server needs one; a new row's is Website), so
nothing new is stored; picking a kind again removes the title. The rows are labelled
"Title" and "URL". A household member sees each address as a real link that opens in a new
tab (cloud E2E: `settings/vendors.spec.ts`, *user who is a household member sees vendor
links as real links*). See `components/CLAUDE.md`, `LinksField`. Read only for a
household member. The Vendors list does not show links. Tests: `VendorInfoForm.test.tsx`
(*links*), `vendors/$id.links.test.tsx`, `hooks/useVendors.test.ts`; E2E
`settings/vendors.spec.ts` (*user can save one vendor link of each kind*, local and cloud).

In cloud, a line above the Links field says how many AI link suggestions wait for this
vendor (`VendorLinkSuggestionsNote`, through `VendorInfoForm`'s `aboveLinks`), with a link to
Settings › Suggested links for this vendor. The form itself never adds a suggested link
(`routes-settings-pages.md`, *The Suggested links page*).

**Notes tab** (since 2026-12-12, notes descriptions plan PR A): a third tab, **Notes**
(`vendors/$id/notes.tsx`), shows the note about this vendor (`vendor:<id>`) at every location
the person has a role at, editable where they are a participant or organizer. See
`routes/settings/CLAUDE.md`, *The Notes tab*.

**Description** (notes plan PR 6): the vendor Info tab has a Description field under the
name, saved by the top bar Save, read only for a household member; the list shows it as a
muted line. See `routes/settings/CLAUDE.md`, *Descriptions*.
