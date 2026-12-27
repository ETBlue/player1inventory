# Descriptions, links, notes, templates, nutrients and effects

> Full reference for part of `apps/web/src/hooks/CLAUDE.md`, which keeps only the rules and
> an index. Moved here word for word on 2026-12-14. **Keep it current:** when you change one of
> these hooks, update its entry here. "Above" and "below" may point to a sibling
> `hooks-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Descriptions and notes

Notes plan PR 5 (design `docs/global/notes/2026-12-07-notes-design.md`, section 10.1; plan
`2026-12-08-notes-plan.md`). PR 5 is the data layer. PR 6 adds the description fields and
list lines (`routes/settings/CLAUDE.md`, *Descriptions*), PR 7 the notes panel (below,
*The notes panel hooks*).

**Descriptions ride on the rows.** `useVendors`, `useRecipes`, `useShelves`, `useTags`,
`useTagTypes`, `useItems`, `useLocations` and `useHousehold` return `description` with each
row. The cloud documents select it next to `names`; the deserializers
(`withWireDescription`, `lib/deserialization.ts`) turn GraphQL's `null` into NO key, so a row
says `description?: string` in both modes. **A `MockedProvider` mock of these documents must
carry `description`**, or Apollo writes it as incomplete; the shared builders in
`src/test/cloudFixtures.ts` carry `description: null`.

**The item description is `description`, never `note`.** Every item document selects
`description`; `toUpdateItemInput` sends `description` (`?? null` when the key is present,
so a cleared field clears) and never `note`. Since notes PR 8 the server has no `Item.note`
field and no `note` item input: a document that selects or sends it fails GraphQL validation.
An old backup FILE's item `note` is still read as the description (`lib/descriptionBackup.ts`).

**Writes.** The update hooks of vendors, tags, tag types, recipes, shelves and locations send
`description` through `descriptionVar` (`lib/descriptionInput.ts`): absent when the update
does not name it (the server keeps the stored text), `null` when it is set to `undefined`
(clears). `useRenameHousehold().mutate(name, { description })` does the same. Local mode
cleans it in `db/operations.ts` (`src/db/CLAUDE.md`, *v24*).

**`useDescriptionDraft(stored)`** (`useDescriptionDraft.ts`, notes PR 6) is the draft of a
catalog Info form's description: `value`, `setValue`, `changed` (add it to the form's
`isDirty`), `tooLong` (turn Save off), `beginSave()` (the `{ description }` patch, only when it
changed, plus a `revert` for a failed save; it moves the baseline to the cleaned text). **It
follows the stored text while the draft is clean** (review of #569): the first load, a live
`CATALOG` event, the network answer after a stale cache row. While the draft is dirty it keeps
the person's text (known gap: they are not told, and their Save wins). Every caller must
`revert()` when its save rejects: `TagTypeInfoForm`'s `onSave` returns a promise since the
review. Used by `VendorInfoForm`, `RecipeInfoForm`, `TagInfoForm`, `TagTypeInfoForm`, the shelf
Info tab and the household card. The location page keeps its own draft, with the same rule
(it follows the stored text while nothing is typed). Tests: `useDescriptionDraft.test.ts`.

**Links** (catalog templates plan PR L2). `useItems`, `useItem`, `useStockedItems` and
`useVendors` return `links` (`Link[]`) on each row in both modes. The cloud documents select
`links { url kind title }` (`title` since plan PR L2c; `apollo/linkSelections.test.ts`
fails on a document without it), never the item's old `wikidataUrl`; the deserializers
(`withWireLinks`, `lib/deserialization.ts`) rebuild each link as `{ url, kind?, title? }`
(`storedLinksOf`), so no `__typename`, no `kind: null` and no `title: null` reach a row. Local rows get it
from the read boundary (`withItemNames`, `withVendorRow`). Writes: `toUpdateItemInput` and
`useUpdateVendor` send `links` through `linksVar` (`lib/linkInput.ts`) only when the update
names a list; `toUpdateItemInput` never sends `wikidataUrl` (plan PR L3 removes the input).
**A `MockedProvider` mock of an item or vendor document must carry `links`** (the shared
builders in `src/test/cloudFixtures.ts` carry `links: []`).

**Notes: `useLocationNotes(locationId)` and `useSetLocationNote()`** (`useLocationNotes.ts`).

| | Cloud | Local |
|---|---|---|
| read | `LocationNotes` (`cache-and-network`; live kind `NOTE` refetches it) | `getLocationNotes`, TanStack key `['locationNotes', id]` |
| answer | a `ReadonlyMap` by `targetKey` of `PlaceNote = { target, text, updatedAt: Date, updatedBy? }` | the same, no `updatedBy` |
| write | `SetLocationNote`, then this location's `LocationNotes` by variables (`refetchAfterWrite`) | `setLocationNote`, then the key is invalidated |

- Skipped while `locationId` is `undefined`. A cloud note whose `locationId` is not the asked
  one is dropped: the map is by target only, so another place's note must never stand in.
- **One error class per refusal in both modes** (`noteWriteError`): `BAD_USER_INPUT` reason
  `NOTE_CHANGED` becomes `NoteChangedError`, reason `TEXT_TOO_LONG` becomes
  `TextTooLongError` (both from `@p1i/types`). Every other error passes through as it is.
- **On `NoteChangedError` the notes are read again** before the refusal reaches the caller
  (design L9: keep the draft, show the new note). Cloud: `LocationNotes` for that location;
  local: the `['locationNotes', id]` key is invalidated.
- `useCheckout` takes `clearNoteUpdatedAt?: Date` (the cart note's time the dialog showed): the
  cloud sends it as ISO text and refetches `LocationNotes`; local passes it to `checkout`.
- `src/test/setup.ts` stubs `useLocationNotesQuery` and `useSetLocationNoteMutation`, so a
  local test can render a component that calls the hooks.

**The notes panel hooks** (notes plan PR 7).

- `useActiveLocationName()` (`useActiveLocationName.ts`, since 2026-12-09) - the active
  location's name as stored, for texts that name the location (`{{location}}`), or
  `common.currentLocation` ("your current location") while it is not known. The copy rule: design guide
  `apps/design/src/content/docs/voice-tone/copy-guidelines.mdx`, *Be specific: name the location*.
- `useNotesPanel(places, options?)` (`useNotesPanel.tsx`) - the notes of the ACTIVE
  location for a list of places (`{ target, heading }`, the location note first). Returns
  `{ button, panel, open }`: the `NotesButton` (or nothing) and the open `NotesPanel` (or
  `null`). Who sees the button, the icon, the dot, where the panel opens and when a close
  asks: design guide `apps/design/src/content/docs/patterns/notes.mdx`, *The notes button* and
  *The notes panel*. Rights from `useActiveLocationRights().canEditHere`.
  The dot from `lib/noteSeen.ts`; opening marks the shown notes seen, a save marks the saved
  note seen, and a toast says `notes.saved` / `notes.cleared`. The panel keeps the location
  it was opened at (`openAt`): a change of the active location closes it and drops the
  drafts, and every save goes to `openAt`, never to a later active location. One exception
  since bug #724 (`docs/global/bugs/2026-12-27-bug-notes-panel-closes-slow-network.md`): a panel
  opened while the active location is still UNKNOWN (`activeLocation` undefined, a cold cloud
  load) follows the provider's move to the real id and stays open, when no draft is open. The panel holds a `NoteDraftGuard`, which
  asks before an unsaved draft is lost. `options.placement` (`overlay`, the default, for a
  top bar; `inline` for a list item) is passed to `NotesPanel` (since 2026-12-09, follow-ups
  after #570). **A place may carry `about`** (notes descriptions PR B, design
  `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`, P1 to P9): the
  place's description and a vendor's links, built by the page with `aboutOf(row, name)`
  (`lib/noteAbout.ts`) from the row it already reads; the hook reads no catalog row itself.
  `about` may also be a LIST of blocks (cart description PR 3: the Shopping cart page passes
  `[vendorAbout, cartAbout]`); `aboutBlocks()` (`lib/noteAbout.ts`) turns it into a list. `hasAbout`
  says that a place has an `about` with content, in any block. **`useLocationNotesPlace()`** (same
  file) is the location place of every top bar panel: the heading and the ACTIVE
  location's description (`useActiveLocation().activeLocation`). `NotesPlaces` is the same as
  a render-prop component, for a list (the Cooking recipe cards). `useNotedTargets()` gives
  `(target) => boolean` for the card marks, from the active location only.
- `useNotesDeletedWith(target)` (`useNotesDeletedWith.ts`, gap G7 closed 2026-12-09) - does
  a delete of this location, vendor, shelf or recipe take notes with it? `true` / `false`.
  Call it only while the confirm is open: `NotesDeletedToo` (`components/notes/`) renders it
  inside the dialog. Local: `useNotesAbout()`. Cloud: the query `NotesDeletedWith`
  (`cache-and-network`, its own document `notesDeletedWith.graphql`); once the server
  answered in this mount, its count decides. While it loads, or after ANY error (an old
  server that does not know the field, an offline device, a refusal), the answer is "a
  cached count above 0, or `useNotesAbout()` found a note". Delete is never blocked.
  `src/test/setup.ts` stubs `useNotesDeletedWithQuery`; a test file with its OWN
  `vi.mock('@/generated/graphql', …)` factory that opens a delete confirm must stub it too
  (`routes/settings/household/locations/index.cloud.test.tsx`: without it the real hook ran
  with no client and the page showed "Something went wrong!"). Tests:
  `useNotesDeletedWith.cloud.test.tsx` (real Apollo, `MockedProvider`).
- `useNotesAbout()` (`useNotesAbout.ts`) - the cache answer of the delete confirms, and the
  fallback of `useNotesDeletedWith`: `aboutTarget(target)` and `atLocation(locationId)`.
  Local: every row of the `locationNotes` store (key `['locationNotes', 'all']`, read again
  on mount). Cloud: `client.readQuery` of each location's cached `LocationNotes`, no request,
  so it misses notes at locations this device has not loaded. A test that renders a settings
  list with no `QueryClient` mocks it (`routes/settings/household/vendors.test.tsx`).
- A test file with its OWN `vi.mock('@/generated/graphql', …)` factory that renders a
  Pantry, Shopping or Cooking page must stub `useLocationNotesQuery` and
  `useSetLocationNoteMutation` (`routes/shopping/index.cloud.test.tsx`,
  `routes/cooking.cloud.test.tsx`).

**Add from template** (catalog templates plan PR T2; `useAddFromTemplate.ts`). The rules are
in `lib/addFromTemplate.ts` (`planTemplateAdd`, `runTemplatePlanLocal`,
`runTemplatePlanCloud`). `useTemplateHousehold()` gives the four lists to match against
(`catalog`, `undefined` while one loads) and `read()` (local: Dexie read again; cloud: the
loaded lists). `useTemplateStockTarget()` gives `waiting` (the cloud list loads, or the
active id is still the `'local'` sentinel), `none` (no location, or not `participant` or
above there) or `ready` with the location id and name. `useRunTemplatePlan()` (answers the new items' ids by template key since PR N3b, and then gives each new item its template nutrients in one `replaceItemNutrients`; a failure there is a toast, not a failed Add; since PR T4 a third argument, `onLocationCreated(id)`, is called as soon as an emergency pack's new location exists, also when a later step fails) runs the
writer of the mode, then reads again: every active Apollo query in cloud (also after a
failure, so a second run matches the rows already sent), every TanStack query in local.
`useStockedItemIdsAt(locationId)` (PR T4, owner review round 3) gives the ids of the items
stocked at one location (local `getItemStocksByLocation`, cloud `PantryData`), or
`undefined` while they load or with no location; an emergency pack that reuses a location
passes them as `alreadyStocked`, so the preview counts only the rows the writer writes.
Used by the Settings page and `useOnboardingSetup`. Tests `useAddFromTemplate.test.tsx`,
`lib/addFromTemplate.test.ts`, `lib/addFromTemplate.cloud.test.ts`.

**Nutrients and effects** (catalog templates plan PR N2, task N2.3; design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 10.2, 10.7, 10.11,
10.13). `useNutrients.ts`. Built like `useLocationNotes`: ONE answer shape in both modes
(`lib/referenceView.ts`: `NutrientView`, `EffectView`, `NutrientEffectView`,
`ItemNutrientView`, `ItemsByEffectView`) and one error class per refusal.

| Hook | Cloud | Local (TanStack key) |
|---|---|---|
| `useNutrients()` | `Nutrients` | `['reference']`: `getLocalReference()` (`effectiveReference` over the v26 stores) |
| `useEffects()` | `Effects` | `['reference']` (the same read) |
| `useItemNutrients(itemId)` | `ItemNutrients` (`item(id) { nutrients }`); an item the answer does not hold reads as `[]` | `['itemNutrients', itemId]`, sorted by `nutrientRef` |
| `useAllItemNutrients()` (plan PR N3b) | `AllItemNutrients`, as a `Map` by item id | `['allItemNutrients']`: `getAllItemNutrients()` |
| `useItemsByEffect(picks)` | `ItemsByEffect` (only item ids; no `locationId` or stock yet) | `['itemsByEffect', picks]`: `effectGroupsOf` over every item, the server's pure function |
| `useEffectFilter()` (`useEffectFilter.ts`, plan PR N5) | reads the Effects axis from the URL (`f_effects`, `f_evidence`) and calls `useItemsByEffect` | not active while a search is typed. `filter(items)` keeps the list order and keeps the items of the answer (main AND both ways) among the items the OTHER filters left: one list (owner review of PR #707, round 2). Until the answer arrives the list is empty. `entryOf(id)` is `undefined` when not active |
| `useReferenceOverride()` → `setOverride(kind, key, fields)`, `keep`, `restore` | the three mutations | `setReferenceOverride`, `keepReferenceOverride`, `restoreReference` |
| `useOwnReferenceWrites()` → create, update, delete of own nutrients and effects, `setNutrientEffect`, `removeNutrientEffect` | the eight mutations | the eight local writers |
| `useSetItemNutrients()` → `setItemNutrients(itemId, list)` | `SetItemNutrients` | `setItemNutrients` |
| `useReplaceItemNutrients()` → `replaceItemNutrients(entries)` (plan PR N3b) | ONE `BulkUpsertNutrientData` with only `itemNutrients` for the items that only gain or change rows; `SetItemNutrients` for each item that also loses a row (`dropsRows`); a `skipped` row rejects | `replaceItemNutrients` (one `rw` transaction; each listed item's rows are replaced) |
| `useConvertTags()` → `convert(rows)` | `ConvertTagsToNutrients` | `convertTagsToNutrients` (one `rw` transaction) |

- Reads: `cache-and-network` and the usual `isLoading` / `isError` pair. All five queries are
  in `QUERIES_BY_KIND.CATALOG` (`AllItemNutrients` since PR N3b): every nutrient write
  publishes `CATALOG`.
- Names in a write are a map; the hooks send pairs (`toNamePairs`). A field left out of an
  update keeps the stored value (`definedKeys`); the update and delete calls take the own
  ref `h:<id>` or the plain id.
- After a cloud write the hook reads the five queries again by name (`refetchAfterWrite`; a
  failed read does not reject); `useConvertTags` reads every ACTIVE query (it changes tags
  and items too). After a local write it invalidates `['reference']`, `['itemNutrients']`,
  `['allItemNutrients']`, `['itemsByEffect']`; the conversion invalidates every key. `isPending` covers the read.
- **One error class per refusal** (`referenceWriteError`, `lib/referenceWrites.ts`): a
  `BAD_USER_INPUT` whose `extensions.reason` is one of `REFERENCE_WRITE_REASONS`
  (`NAME_REQUIRED`, `REFERENCE_KEY_UNKNOWN`, `BUILT_IN_LINK_EXISTS`, `PARENT_CYCLE`, …)
  rejects as `ReferenceWriteError` with that `reason`, the class the local writers throw.
  `FORBIDDEN` and a network error pass as they are. Local also throws `TextTooLongError`
  and `LinksInvalidError` (the forms check first).
- The writes go through `useApolloClient().mutate`, not generated mutation hooks, so only the
  four query hooks are stubbed in `src/test/setup.ts`.
- Tests: `useNutrients.test.tsx` (local), `useNutrients.cloud.test.tsx` (`MockedProvider`).
- No screen uses them yet: plan PRs N3 (Settings pages, item tab), N4 (the conversion step)
  and N5 (the effect filter) do.

### Items follow the template's nutrients (`useTemplateNutrientSync.ts`, plan PR N3b)

The owner rule of 2026-12-17 and the table of when what is written: `lib/templateNutrients.ts`.

- `useTemplateNutrientSyncNeeded()` answers a localStorage key, or `undefined`. A run is needed
  when `TEMPLATE_NUTRIENTS_VERSION` (`data/templateNutrientsVersion.ts`, a hash of the template's
  nutrients and the built-in limits) differs from the value stored under
  `template-nutrients-synced:<mode>:<household id | local>`, and the person may write the catalog.
- `useTemplateNutrientSyncRun(key)` reads ONCE without query hooks (local: Dexie; cloud:
  `GetItems`, `AllItemNutrients`, `Nutrients` with `network-only`), loads the template, and writes
  `templateNutrientUpdates` in one `replaceItemNutrients`. It stores the version only after the
  write; a failure stores nothing, so the next start tries again.
- `__root.tsx` mounts it outside Settings pages only (the same reason as `OnboardingRedirect`).
- `data/templateNutrientsVersion.test.ts` fails when the data changes and prints the new hash.

