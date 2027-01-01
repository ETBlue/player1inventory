# Catalog names

> Full reference for part of `apps/web/src/hooks/CLAUDE.md`, which keeps only the rules and
> an index. Moved here word for word on 2026-12-14. **Keep it current:** when you change one of
> these hooks, update its entry here. "Above" and "below" may point to a sibling
> `hooks-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

## Catalog names

Catalog names PR 3, tasks W.1 and W.4 (design
`docs/features/items/2026-11-28-catalog-name-i18n-design.md`, plan
`2026-11-29-catalog-name-i18n-plan.md`). Every row of `Item`, `Tag`, `TagType`, `Vendor`,
`Recipe` and `Shelf` that a hook returns carries a `names` map (`{ en?, tw? }`), and items
also carry `packageUnitNames` and `measurementUnitNames`, in both modes. Since PR 4 the
screens show these maps in the app language (*Showing, searching and sorting names* below);
the old `name`, `packageUnit` and `measurementUnit` are mirrors for old bundles.

**Reads: one shape in both modes.** Local rows go through `withNames` / `withItemNames`
(`lib/catalogRows.ts`; see `src/db/CLAUDE.md`). Cloud rows go through the deserializers in
`lib/deserialization.ts`: `deserializeItem`, `deserializeVendor`, `deserializeRecipe`,
`deserializeShelf`, and, new in W.1, `deserializeTag` and `deserializeTagType`.
`useTags.ts` used to cast the GraphQL result straight to `Tag[]`, which would have left a
list of `{ lang, value }` pairs where `tsc` sees a map. Each deserializer calls
`namesFromWire`:

| The field holds | The map |
|---|---|
| a list of pairs (a GraphQL result) | `fromNamePairs` |
| a map (a backup file row) | `normaliseNames` |
| nothing (a cache entry from before W.4, or a document that does not select the map) | `namesFromLegacyName` of the old field |

Since W.4 the write hooks run their mutation RESULTS through the same deserializers too
(`createItem`, `updateItem`, `applyUnitSwitch`, and the create and update of tags, tag
types, vendors, recipes and shelves, plus `setItemRecipes`). `UpdateItem` and
`ApplyUnitSwitch` select no `createdAt`, so their results carry an epoch `createdAt`
(`parseWireDate`).

**Documents.** Every catalog `name` in `apollo/operations/*.graphql` has `names { lang value }`
beside it, and every unit has its unit map. `name` stays selected: it is the mirror
for old bundles, and screens must not read it. `import.graphql` and `export.graphql` select no catalog row. **A
`MockedProvider` mock of these documents must carry `names`**, or Apollo writes the result as
incomplete (the `hasOwner` lesson under *Household*). `cloudNames(value)` in
`src/test/cloudFixtures.ts` builds the pairs.

**Writes: never send a stored map.** A row a screen holds carries its stored map. If a save
built from such a row (a spread of a `PantryItem`) sent that map with a `name` edit, `names`
would win: the server and the local writer would mirror `mirrorName(map)`, EN first, and a TW
user's save of 牛奶 would show "Milk" (`docs/features/items/2026-11-30-bug-name-mirror-turns-english.md`).
So the hooks send a map ONLY when the caller passes a new one on purpose:

| Hook | Sends a map from | Drops a map found in |
|---|---|---|
| `useUpdateItem` | `newNames: { names?, packageUnitNames?, measurementUnitNames? }` | `updates`, both modes |
| `useUpdateTag`, `useUpdateTagType`, `useUpdateVendor`, `useUpdateRecipe` | `newNames: LocalizedNames` | `updates`, both modes |
| `useUpdateShelfMutation` | `newNames: LocalizedNames` | `data`, both modes |
| `useApplyUnitSwitch` | `newNames: { names?, packageUnitNames?, measurementUnitNames? }` (since PR 4 task D.5; the plan had it in PR 5 task F.4) | `updates`, both modes |
| the 6 create hooks | the `names` (and item unit maps) of the create input; `useCreateVendor` when called with a map, with `name: mirrorName(map)` | (a create input is built for a new row) |

The helpers are in `lib/catalogNameInput.ts`: `withoutNameMaps` (the drop), `withNewNames`
(the local update: drop, then add `newNames`), `namesVar` and `itemNameMapVars` (the GraphQL
variables, through `toNamePairs`). Since PR 4 task D.5 the edit forms pass the whole edited
map in `newNames`: the item Info tab (through `useUpdateItem` or `useApplyUnitSwitch`), and
the tag, tag type, vendor, recipe and shelf pages. A create still sends the typed `name`
only; the new row's language comes from the text. The update types leave the maps out, but a spread is
not type-checked, so the run-time drop is what protects it. Pinned in
`hooks/catalogNameWrites.local.test.tsx` (each update hook) and `useItems.test.ts` ("never
sends a map that came in with the update").

**`useCreateVendor` with a map mirrors the EN name first.** No caller passes a map yet. Since
PR 4 no screen shows the mirror, so this only matters to an old bundle.

**The Missing names page** (catalog templates plan PR T3): `useMissingNames(template?)`
(`hooks/useMissingNames.ts`) reads the six catalog hooks and runs `missingNames`; pass the
template only for proposals (the sidebar count passes none). `useApproveMissingName()`
sends the STORED map plus the one new language in `newNames`, the one case where a stored
map is sent on purpose: the person approves exactly that map. `approveBatch` caps a cloud
"Approve all shown" at 500 (`CLOUD_BULK_LIMIT`, one `applyNames` call; 50 before plan PR M2).

**Name suggestions** (catalog templates plan PR M2; `hooks/useNameSuggestions.ts`). Cloud
only. `useNameSuggestions(state)` reads `nameSuggestions(state)` (`cache-and-network`, the
usual `isLoading` / `isError` pair; local mode: `[]`) as `NameSuggestionView` rows
(`lib/missingNames.ts`). `useNameSuggestionWrites()` gives `apply(fills)` (`applyNames`,
answers `{ filled, skipped }`), `reject(ids)` and `restore(ids)`; each splits a list into
calls of 500 (`NAME_WRITE_LIMIT`), goes through `useApolloClient().mutate` and reads again
after the write with `refetchAfterWrite` (`apply`: every active query, because names change
on catalog rows; the other two: `NameSuggestions`). `NameSuggestions` is in
`QUERIES_BY_KIND.CATALOG`. `useNameSuggestions(state, { skip })` (since plan PR M2c) sends no request with `skip`.
**`useNameProposals({ kind, row, enabled })`** (`hooks/useNameProposals.ts`, plan PR M2c) gives
the proposals of ONE row's empty name and unit languages for its Info tab, by field and
language (`RowNameProposals`, `lib/nameProposals.ts`: `missingNames` on a one-row catalog,
then `withSuggestions` with the PENDING suggestions). Pass the SAVED map as `row.names`, so
the proposals go once a Save filled the language. `enabled: false` (a member, a read-only
field) sends no request, loads no template, gives none. Local mode: template proposals
only. A recipe or shelf never loads the template (`useTemplate({ load: false })`, the
option added for this). The dropdown is `components/shared/NameProposals`.
**`useNameProposalFills({ kind, targetId })`** (`hooks/useNameProposalFills.ts`, owner decision
2026-12-13) saves a picked AI suggestion like Approve: `onPick(field)` goes to the field as
`onProposalPick`; on Save `plan(maps)` leaves the picked languages out of the page's own write
and makes the fills (with `suggestionId`); after that write, `apply(fills)` sends ONE
`applyNames` (it rejects on a failure; a `skipped` answer shows `missingNames.filledMeanwhile`).
The page's write must go first: `applyNames` fills only an empty language. Template picks and
typed names keep the normal Save. Local mode makes no fill. Used by the item, tag, tag type,
vendor, recipe and shelf saves; the rules are in its header and the plan's *As built (PR M2c)*.
**Rejected template proposals** (plan PR M2b; `hooks/useNameProposalRejections.ts`). Both
modes, one shape (`NameProposalRejectionView`, `lib/missingNames.ts`).
`useNameProposalRejections({ skip? })` reads cloud `rejectedNameProposals`
(`cache-and-network`, the usual pair) or the local Dexie v27 store through a Dexie
`liveQuery` (NOT TanStack Query: the read runs in `useNameProposals`, and some forms render
with no `QueryClientProvider`; the full gate found 102 tests failing with "No QueryClient
set"); `skip` sends nothing and gives `[]`.
`useNameProposalRejectionWrites()` gives `reject(proposals)` (cloud `rejectNameProposals`,
the text trimmed, 500 per call; local `rejectNameProposalsLocal`) and `restore(ids)`; each
answers how many rows changed; cloud reads `RejectedNameProposals` again by name, local
needs nothing (the `liveQuery` sees the write). `RejectedNameProposals` is in `QUERIES_BY_KIND.CATALOG`; `src/test/setup.ts`
stubs `useRejectedNameProposalsQuery`. `useNameProposals` reads them too, and shows no
template proposal until they have loaded (a failed read shows all).
`useNameSuggestionWrites().deleteForever(ids)` (plan PR M2b) deletes rejected AI
suggestions (`deleteNameSuggestions`, 500 per call) and reads `NameSuggestions` again.
`useApproveMissingNames()` (`useMissingNames.ts`) is the page's
Approve in both modes: cloud ONE `apply`, template proposals included; local the update
hooks. It never rejects; a failure is in `error`. `src/test/setup.ts` stubs
`useNameSuggestionsQuery`. Tests: `useMissingNames.test.tsx`, and the page's
`names.cloud.test.tsx` with real Apollo.

**Showing, searching and sorting names** (catalog names PR 4, tasks D.1 to D.5). Never read
`row.name`, `item.packageUnit` or `item.measurementUnit` for a screen. The guard
`lib/catalogNameReads.guard.test.ts` (decision D11) counts every such read in app code and
fails on one that is not in its `HELPER_FILES` or `NOT_CATALOG` list. It is a source-text
check: its header lists what it cannot see.

| Need | Use |
|---|---|
| the name to show | `useDisplayName()` (`hooks/useDisplayName.ts`) returns `(row) => string`: the name in the app language, else the other one. A row with no map uses its old `name` |
| the app language | `useAppLanguage()`, same file. It reads i18next and writes nothing |
| a unit to show | `useUnitName()`: `unit(names, legacy?)` (`''` when none), `packageUnit(item)` (the translated default "pack" / 包 when none), `defaultPackageUnit`. `amountUnit(item)` (since 2026-12-31): the unit an item's amounts are counted in: the measurement unit when `targetUnit` is `'measurement'` and it has one, else `packageUnit(item)`. The stock line (`ItemStockSummary`) and the recipe Items tab's amounts use it. A MISSING unit map uses the old value; an EMPTY map means "no unit". It does not look up the unit table, so an item stored as `{ en: 'pack' }` shows "pack" in a TW app |
| search by every name, exact match | `rowNameIncludes(row, query)`, `rowNameEquals(row, text)` (`lib/catalogNameRows.ts`). Never a private `toLowerCase()`. Both compare through `searchText` (`@p1i/types`). What counts as a match: design guide `apps/design/src/content/docs/patterns/search.mdx`, *The rules* |
| a list under a text field that is not a `SearchInput` | `useCommittedText(text)` (`hooks/useCommittedText.ts`, since 2026-12-10): `committed` is `text`, except while an IME composes, when it stays the text from before `compositionstart`; spread `compositionProps` on the input. Used by `NewItemDialog` (the matches, the exact match, the Create row and the template rows), `useTemplateSuggestions` and `useUnitSuggestions`. Tests `useCommittedText.test.tsx` (Chrome and Safari event orders) |
| mark the match in a name | `searchMatchRange(text, query)` (`lib/searchMatchRange.ts`): `[start, end)` in the ORIGINAL text, folded one base character and its marks at a time, so NFKC that changes a text's length (㍿, e + ◌́) maps back. Cooking's `highlight` uses it |
| sort by the shown name | `sortRowsByName(rows, language)` / `compareRowsByName(a, b, language)`: `compareNames` (`lib/nameCollator.ts`: `en`, or Zhuyin `zh-TW-u-co-zhuyin` in TW; `sensitivity: 'base'`, `numeric: true`), THEN the id. The collator gives 0 for "Milk" and "milk", so without the id the order follows the input |
| a lib function that builds a display name | pass the language in: `deriveFilterAxes(…, language)`, `detectConflicts(…, language)`, `sortItems(…, language)`, `sortTagsByName`, `sortTagsByTypeAndName`, `buildDepthFirstTagList`. The argument is REQUIRED, so `tsc` finds a caller that forgets it |
| a name field in a form | `lib/nameField.ts`: `nameFieldText` (the app-language name, `''` when missing), `nameFieldPlaceholder` (the other name), `withNameFieldText`, `sameNames` (the dirty check), `hasAnyName` (required only when no language has a name, D5), `nameSave` (`{ name, names }` for the hooks' `newNames`) |

A row found by its other-language name: design guide `apps/design/src/content/docs/patterns/search.mdx`, *The rules* (*the mark*).

**Link suggestions** (vendor links plan PR V2b; `hooks/useLinkSuggestions.ts`). Cloud only.
`useLinkSuggestions(state)` reads `linkSuggestions(state)` (`cache-and-network`); local mode
answers `[]` and sends nothing. `useLinkSuggestionWrites()` gives `accept` (answers `added`
and the `skipped` ids with their reason: `NOT_FOUND`, `ALREADY_LINKED`, `LINKS_TOO_MANY`),
`reject`, `restore` (0 when the vendor has the address now) and `deleteForever` (rejected rows
only). Each splits a list at 500 ids, and reads `LinkSuggestions` again after the write;
`accept` also reads `GetVendors`, because it changes vendor links. `LinkSuggestions` is in
`QUERIES_BY_KIND.CATALOG`.
