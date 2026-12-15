# Notes: as built

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. Add new detail about notes here.
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

> **Design:** `docs/global/notes/2026-12-07-notes-design.md`. Plan:
> `docs/global/notes/2026-12-08-notes-plan.md`. Server (release 1, PRs 1–4) deployed 2026-12-09 in release #565; the web (release 2: PR 5 web data, PR 6 description fields and list lines, PR 7 the notes panel, and the follow-ups) deployed 2026-12-10 in release #585 (merge `33ac59c6`). Release 3 (PR 8, drop `Item.note`) deployed 2026-12-10 in release #591 (merge `9d169eda`); the 7-day quiet `item-note-use` log wait was skipped by owner decision 2026-12-10.

A note is a short message for the people at one location: one row of `LocationNote` per
location × target (`location`, `vendor:<id>`, `shelf:<id>`, `recipe:<id>`, and `vendor:none`,
`shelf:none`, `recipe:none` for the "none" groups). Build and read a key ONLY with
`noteTargetKey` / `parseNoteTarget` (`packages/types/src/notes.ts`); the web maps its group
ids with `noteTargetOfGroup` and `noteTargetOfCart`. `locationNotes(locationId)` asks
`viewer`; `setLocationNote` asks `participant`, checks the target with `requireCatalogIds`,
and refuses a stale `baseUpdatedAt` with `BAD_USER_INPUT`, reason `NOTE_CHANGED` (a target
deleted during the write: `NOTE_TARGET_GONE`). `text` is required; `""` clears. Its write
is conditional on `updatedAt` (`updateMany` / `deleteMany` / `create`, never `upsert`), so a
race loses with `NOTE_CHANGED` instead of overwriting. `checkout(clearNoteUpdatedAt:)` clears
the cart note only when its `updatedAt` still matches. `deleteVendor`, `deleteShelf` and
`deleteRecipe` publish `NOTE` where their notes were (read before the delete: the notes go by
cascade). A stored key `parseNoteTarget` cannot read makes `LocationNote.kind` throw, so
imports must check keys first. The imports (notes PR 3): `bulkCreateLocationNotes` (skip a
taken key) and `bulkUpsertLocationNotes` (replace it) ask `manager`, then `participant` at
every location in the target household; a key `parseNoteTarget` cannot read, or a target
that is not a row of the target household, is SKIPPED; the file's `updatedAt` is kept and
the author is the caller. `notesDeletedWith(kind, id)` (gap G7, closed 2026-12-09) counts
the notes a delete of a location, vendor, shelf or recipe would remove, at every location
of the household. It asks household `manager` (the role of each delete), checks the id with
`requireLocationInHousehold` / `requireCatalogIds`, and answers only a number. The delete
confirms ask it when they open (`NotesDeletedToo`, `useNotesDeletedWith`); on any error,
also an old server in the deploy window, they fall back to the notes in the Apollo cache.
The seven import inputs with a description take an optional
`description` (absent keeps on upsert; over 1000 refuses the batch, except for items, D5).
Tests use the shared fake
`apps/server/src/test/locationNoteFake.ts` (in `householdWorld`).

**Web (notes PR 5).** Dexie v24 adds `locationNotes` and moves the item `note` to
`description` (`apps/web/src/db/CLAUDE.md`, *v24*). `useLocationNotes` / `useSetLocationNote`
work in both modes and throw `NoteChangedError` / `TextTooLongError` in both
(`apps/web/src/hooks/CLAUDE.md`, *Descriptions and notes*). The web documents select item
`description`, never item `note`. Backups carry `description` on every row (`null` for none,
so a restore can clear a later one) and a `locationNotes` key; an old file's item `note`
imports as the description, and a row with no `description` key (a file from before
descriptions) keeps the stored one on `replace`. Notes go through the location remap like stock rows.

**Web (notes PR 6).** Every Settings detail page has a **Description** field under the name
(`DescriptionField`, `components/shared/`): the household name card, the location page, the
Info tabs of item, vendor, recipe, shelf and tag, the tag type edit dialog. The page's own
Save sends it in the same mutation, only when it changed; over 1000 characters Save is off.
The Settings lists show it as a muted line (`DescriptionLine`). Pantry, Shopping and Cooking
show descriptions only inside the notes panel (D9 reversed 2026-12-12, notes descriptions
PR B: after the notes, one separator, then each place's description, a vendor's links
too; a description alone does not fill the notes icon). The item form field is `description` (it was `note`). Details:
`apps/web/src/routes/settings/CLAUDE.md`, *Descriptions*.

**Web (notes PR 7).** The notes panel on Pantry, Shopping and Cooking (`components/notes/`,
`hooks/useNotesPanel.tsx`), the card marks, the "new" dot (`lib/noteSeen.ts`), the cart
note in the checkout confirm (Clear the note, unchecked) and `notes.deletedToo` in the
delete confirms. See `apps/web/src/routes/CLAUDE.md`, *Notes on Pantry, Shopping and
Cooking*, and the design guide, *Patterns › Notes*. Since the follow-ups after #570: a panel
opened from the top bar lies OVER the page (the page behind is dimmed and inert), one
opened from a list item (a Cooking recipe card) pushes the content down; the notes button
toggles; note headings name the location. **Never write "here" or "this location" in a text:
name the location** (design guide *Voice & Tone › Copy Guidelines*; guarded in
`apps/web/src/i18n/locales/locales.test.ts`). **Since 2026-12-12 the vendor, recipe and
shelf Settings pages have a Notes tab** (`TargetNotesList`, notes descriptions plan PR A):
that row's note at every location the person has a role at, editable where they are a
participant or organizer (`apps/web/src/routes/settings/CLAUDE.md`, *The Notes tab*).
**An unsaved note draft asks before it is lost** (gap G4, since 2026-12-12): on a Notes tab
and in the panel, `NoteDraftGuard` (`components/notes/`) blocks route changes and the page
close, and closing the panel asks too. Since 2026-12-13 a switch of the active location asks
too (`useLocationSwitchBlocker`, checked in `ActiveLocationProvider`). Gap G1 (one `LocationNotes` request per location on
a Notes tab) is issue #629.
**Never customise a colour: use design
tokens** (`apps/web/src/design-tokens/CLAUDE.md`; guarded in
`apps/web/src/lib/colorTokens.guard.test.ts`).

## Cart description

Added by the cart description plan, PR 1 (server), PR 2 (web data) and PR 3 (web UI, see *The web UI* below). Design:
`docs/global/notes/2026-12-14-cart-description-design.md`. Plan:
`docs/global/notes/2026-12-14-cart-description-plan.md`. A cart (one vendor at one location)
has its own long-lasting `description` (the branch and its address) and `links`. They are
columns of `Cart` (`description TEXT`, `links JSONB NOT NULL DEFAULT '[]'`, migration
`20261220000000_add_cart_description`). The "no vendor" cart has neither.

`setCartDescription(locationId, vendorId, description?, links?)`:

| Step | What | Refusal |
|---|---|---|
| 1 | `requireHousehold`, then `requireLocationInHousehold` | `NO_HOUSEHOLD`, `HOUSEHOLD_CHANGED`, or `FORBIDDEN` for a location of another household |
| 2 | `requireLocationOrganizerOrManager`: location `organizer`, or household `manager` / `owner` WITH some counted role on the location | `FORBIDDEN` (same error for every refusal) |
| 3 | `requireCatalogIds(ctx, householdId, 'vendor', [vendorId])` | another household's vendor `FORBIDDEN`, a missing one `BAD_USER_INPUT` |
| 4 | `descriptionForWrite` and `linksForWrite({ links }, { entity: 'cart' })` | `TEXT_TOO_LONG`, a bad link `BAD_USER_INPUT` |
| 5 | Read the stored row (only now, so a refused caller learns nothing). Nothing to change: return it, write and publish nothing | none |
| 6 | `prisma.cart.upsert`; `update` holds only the keys the call named, so `lastPurchasedAt` and the cart items stay | none |
| 7 | `publishChange(ctx, ['CART'], [{ locationId, householdId }])` after the write | none |

- **When a row is created.** A missing row counts as no description and no links. A call that
  has nothing to store (for example only `description: ""`) writes nothing and does not
  create the row. A call that stores a value creates the row (decision Q2).
- **Live kind** is `CART`. The web needs no new `QUERIES_BY_KIND` entry.
- **Web hooks (plan PR 2), both modes.** `useSetCartDescription` saves, and `useCartsOfVendor`
  reads one vendor's carts at every location (`hooks/useShoppingCart.ts`). The permission is
  `canEditCartDescription(locationId)` (`hooks/usePermissions.ts`), the web copy of step 2. The
  local writer is `setCartDescription` (`db/operations.ts`). It follows the same row rule: a
  save with nothing to store makes no row.
- **The saved cloud cache (plan PR 2).** An older app saved cart rows with neither field. In
  `createCache()` (`apollo/cloudCache.ts`) a missing `description` reads as `null` and missing
  `links` as `[]`. Without this, Apollo gives nothing for `AllCarts` and `VendorCart`, and the
  carts look empty offline. Tests: `apollo/cloudCache.test.ts`.
- **Backups (plan PR 2).** The export writes `description` (`null` for none) and `links`
  (`[]` for none) on every cart row, in both modes. A row with no such key (a file from
  before the feature) keeps the stored value on `replace`, for each key alone; `null` and
  `[]` clear. `skip` keeps the text of a cart that exists. On `replace` the web sends every
  cart to `bulkUpsertShoppingCarts`, because `bulkCreateShoppingCarts` skips a stored cart.
  So a cloud `replace` now also writes the file's `lastPurchasedAt` over the stored date. A row
  with no date keeps the stored one.
  A description over 1000 refuses the file; a broken link is dropped and counted. The
  "no vendor" cart's two fields are ignored. Code: `cartTextOf` (`lib/cartBackup.ts`) and
  `importLocalCarts` (`lib/importData.ts`), tests `lib/importData.carts.test.ts`.
- **Known gap: a second tab during a cloud `clear` or `skip` import** (found by reading the
  code, not tested). A second open tab can run `bootstrapCarts` before the import sends its
  carts. The empty cart it makes then counts as a stored cart, and `bulkCreateShoppingCarts`
  skips it. So the description, links and `lastPurchasedAt` of that cart in the file are lost,
  with no message. `replace` does not have this gap.
- **Checkout does not touch them.** `checkout` updates `lastPurchasedAt` only. Emptying the
  cart or checking out never clears the description or the links.
- **Known gap (design R1, decided in task 1.3).** No foreign key ties `Cart` to `Vendor`, and
  `deleteVendor` is not one transaction (it deletes the carts, then the vendor). A write that
  races it can leave a cart row for a vendor that is gone. The row is never shown. It keeps
  the household "not empty" for a join (the safe side). No lock is taken: a lock in
  `setCartDescription` alone would not close it, and `vendorCart`'s create has the same gap.
- **Imports** (`bulkCreateShoppingCarts`, `bulkUpsertShoppingCarts`): `ShoppingCartInput` has
  optional `description` and `links`. A broken link is dropped, a description over 1000 code
  points refuses the batch, absent keeps on upsert. A `...:no-vendor` cart ignores both.
- **`Cart.links` for an unsaved cart.** `vendorCart` returns
  `{ id, lastPurchasedAt: null, description: null, links: [] }` for a viewer
  (`cart.resolver.ts`, in the `!roleAtLeast(role, 'participant')` branch). The `links: []` is
  not needed for the type to hold: the `Cart.links` field resolver (`storedLinksOf`) answers
  `[]` for a missing value too, so removing it keeps the tests green.
- Tests: `cart-description.resolver.test.ts`, `cart-live-publish.resolver.test.ts`,
  `import-cart-location.resolver.test.ts`, `authz.test.ts`; web:
  `operations.cartDescription.test.ts`, `useCartDescription.test.tsx`,
  `useCartDescription.cloud.test.tsx`, `usePermissions.test.tsx`; cloud E2E in
  `e2e/tests/links-api.spec.ts` and `e2e/tests/settings/import-strategies.spec.ts` (`replace`).

### The web UI (plan PR 3)

Two places show the description. Only one edits it. Design: `2026-12-14-cart-description-design.md`,
6.2, 6.3 and 6.5.

- **The cart panel on Shopping** (`routes/shopping/$vendorId.tsx`). The notes panel shows two
  "About" blocks: the vendor's ("About Costco"), then the cart's ("About Costco at My Home"), for
  the ACTIVE location. `about` takes one block or a list (`aboutBlocks`, `lib/noteAbout.ts`); each
  block has its own React key. The "No vendor" cart has no block. The block does NOT fill the notes
  icon: only a note does (`hasNote`). A viewer sees the button when only the cart has a
  description. The checkout confirm never shows it, and checkout never clears it.
- **The vendor Notes tab** (`TargetNotesList`, vendor target only). The order is the panel's
  (owner, 2026-12-15): the notes of all locations, one `NotesSeparator`, then one cart block
  (`CartDescriptionBlock`) per location. No separator when one of the two groups shows nothing. A
  block has the text and links, headed "About Costco at My Home"
  (the `NoteAbout` look), with **Edit** when the person may edit and the text exists, or **Add a
  description** (heading "About Costco at My Home", the same title as the read-only block) when it does not. A note
  block shows when there is a note, the person may write one, or its read failed; a cart block by
  the same three rules, and only after the note read of its location has answered. A note never waits
  for the carts. A shelf or recipe reads no carts.
- **Who may edit:** `canEditCartDescription(location.id)` (`usePermissions`, the web copy of the
  server rule).
- **When Edit and Add show.** Only when `useCartsOfVendor(...).answer` is `'answered'`. `answer`
  is `'waiting'`, `'answered'` or `'failed'`. `isLoading` is not enough: in cloud mode it is
  `false` as soon as saved cache rows show, and after an app update that cache can read "no
  description" for a cart that has one (`apollo/cloudCache.ts`). A draft that starts over a text the
  person never saw could overwrite it. The rule is ONE shared hook, `useServerAnswered`
  (`hooks/useServerAnswered.ts`), also used by `useLocations`: a `ready` status counts only right
  after `loading` or `refetch`. After a failed first read, another answer that writes one `Cart`
  row makes Apollo report `ready` with the saved rows and no error; that must not count. Local mode
  answers when Dexie answers. After `failed` there is no button. With saved text the block shows
  the text and no message. With no saved text it shows "Could not load the description of Costco at
  My Home." The note still shows in both cases.
- **Two drafts per location.** The draft keys are `note:<location id>` and `cart:<location id>`. Each
  reports to the list's draft guard, so clearing one does not forget the other. The location name
  is listed once in the leave dialog.
- **The leave dialog** (`NoteDraftGuard`, prop `kind`: `notes` or `changes`). Only the vendor route
  passes `kind`. If any unsaved draft is a description the dialog says "Unsaved changes" and "Your
  changes at {{location}} are not saved. If you leave, they are lost." (`unsavedChangesOne` and
  `unsavedChangesMany` for several locations). Drafts that are only notes keep "Unsaved note".
- **The editor** (`CartDescriptionEditor`) only edits a draft. It starts from the values at the
  moment it opens and does not read later props, so a live update cannot reset the text. **Save
  sends only the fields that changed** (the description, the links, or both), so a save of one never
  sends the other. "Changed" compares the stored form: a space at the end or an empty link row is
  no change, a broken link is a change (leaving asks first). Save is off over 1000 characters or
  with a broken link. A link with a title and no address is also a change: Save is off and a line
  says that the address is missing (only this editor; the vendor and item forms drop the row).
  Nothing changed: Save just closes.
- **While a save runs** (form lock, 2026-12-15). The editor is locked: the fields are read only and
  the buttons are off (design guide *Patterns › Forms*, *While a save runs*). A good save always
  closes the editor. Before the lock, the fields stayed editable, and the editor compared the draft
  after the save and stayed open when it had changed. That code is gone.
- **The delete confirm** of a vendor or a location does not name the descriptions (owner,
  2026-12-15): a description is not an entity of its own.
- **The headings.** `cartAboutOf` (`lib/noteAbout.ts`) builds the cart's block for both places. It
  sets `heading` (`notes.cartAboutHeading`), so `NoteAbout` does not put the name into "About
  {name}": TW Mandarin reads "關於在My Home的Costco購物車" (owner, 2026-12-15, round 3; the notes keep "在My Home的Costco購物車便條"). ONE key, `notes.cartAboutHeading`, is the title in the panel, the tab's read-only block, the Add row and the editor (`settings.notes.cartDescription` was removed). `placeName` (`notes.cartAbout`) names only the link list.
- **i18n.** `notes.cartAbout`, `notes.cartAboutHeading`, `addCartDescription`,
  `addCartDescriptionFor` (the name of the Add button), `saveCartDescription` and `cancelCartDescription` (the names of Save and Cancel; the visible word comes first), `editCartDescription`, `cartLoadError`,
  `linkAddressMissing`, and the two `notes.unsavedChanges*` keys, in EN and TW.
- **Known gaps** (design section 9):
  - Two people edit one description: the second save replaces the first, with no warning.
  - In cloud mode, a Notes tab opened offline shows the saved text, but no Edit and no Add. If the
    server answered before the connection was lost, they still show; the save then fails with the
    offline message and the draft stays.
  - An open "Add a description" editor closes without a question when a live update takes away the
    person's right to edit. They could not save any more. "Add a note" does the same.
  - After a failed read with saved text, no line says why Edit is missing.
  - ~~The note editor (`NoteEditor`) loses text typed while its save runs.~~ Closed 2026-12-15 by
    the form lock: nothing can be typed while a save runs.
- Tests: `TargetNotesList.cart.test.tsx`, `TargetNotesList.cart.cloud.test.tsx`,
  `CartDescriptionEditor.test.tsx`, `useNotesPanel.test.tsx`, `routes/shopping/notes.test.tsx`,
  `$vendorId.checkout.test.tsx`; E2E `e2e/tests/cart-description.spec.ts` (`local` and `cloud`).

## Notes: root `CLAUDE.md` text of 2026-12-15

> Copied word for word from the root `CLAUDE.md` on 2026-12-15, when that file was made
> shorter (from 72 KB to about 40 KB). The rules stay in the root `CLAUDE.md` in short
> form, with a link here. Counts and dates were true when written: measure again before
> you quote them. "Above" and "below" may point inside the old root `CLAUDE.md`.


> **Full text:** `docs/global/notes/2026-12-14-notes-as-built.md`. **Read it before you
> change notes or descriptions.** Design: `docs/global/notes/2026-12-07-notes-design.md`.
> Web: `apps/web/src/routes/CLAUDE.md` (*Notes on Pantry, Shopping and Cooking*),
> `apps/web/src/routes/settings/CLAUDE.md` (*Descriptions*, *The Notes tab*).

A note is a short message for the people at one location: one `LocationNote` row per
location × target (location, vendor, shelf, recipe, or a "none" group).

- Build and read a target key ONLY with `noteTargetKey` / `parseNoteTarget`
  (`packages/types/src/notes.ts`). A stored key that cannot be read makes
  `LocationNote.kind` throw, so imports check keys first and skip a bad one.
- `locationNotes` asks `viewer`, `setLocationNote` asks `participant`, `notesDeletedWith`
  asks household `manager`.
- **Never `upsert` a note.** The write is conditional on `updatedAt`, so a race fails with
  `NOTE_CHANGED` and does not overwrite. Checkout clears the cart note by the same rule.
- Deleting a vendor, shelf or recipe publishes `NOTE` where its notes were. Read the places
  before the delete: the notes go by cascade.
- An unsaved note draft asks before it is lost (`NoteDraftGuard`,
  `useLocationSwitchBlocker`).
- Tests: `apps/server/src/test/locationNoteFake.ts` (in `householdWorld`).
- A cart (one vendor at one location) has its own `description` and `links`: the branch and its
  address. `setCartDescription` asks location `organizer`, or household `manager` with a role
  there (`requireLocationOrganizerOrManager`). Checkout never clears them. Detail: the notes
  as-built doc, *Cart description*. Web: Edit and Add wait for `useCartsOfVendor().answer === 'answered'`.
- **Never write "here" or "this location" in a text: name the location** (design guide
  *Voice & Tone › Copy Guidelines*; guarded in `apps/web/src/i18n/locales/locales.test.ts`).
- **Never customise a colour: use design tokens** (`apps/web/src/design-tokens/CLAUDE.md`;
  guarded in `apps/web/src/lib/colorTokens.guard.test.ts`).
