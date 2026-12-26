# Links, nutrients and effects: as built

> Copied word for word from the root `CLAUDE.md` on 2026-12-14, when that file was made
> shorter. The rules stay in the root `CLAUDE.md` in short form. Design: `2026-12-10-catalog-templates-design.md`, plan: `2026-12-10-catalog-templates-plan.md` (this folder).
> Counts and dates were true when written: measure again before you quote them. "Above" and
> "below" may point inside the old root `CLAUDE.md`.

- **Links** (catalog templates plan PR L1, design
  `docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 5.1 to 5.3):
  `links` on `Item` and `Vendor`, a JSON list of `{ url, kind?, title? }`. The rules and the kind
  lists are in `@p1i/types` (`packages/types/src/links.ts`: `LINK_KINDS`, `linkKindOf`,
  `linkLabel`, `checkLinks`). Every writer spreads `linksForWrite({ links }, { entity })`
  (`apps/server/src/lib/links.ts`) next to `namesForWrite`: absent or `null` keeps, `[]`
  clears, a broken link is `BAD_USER_INPUT` (`LINK_URL_INVALID`, `LINKS_TOO_MANY`,
  `LINK_KIND_INVALID`); imports pass `forImport: true` and DROP the link instead. A vendor
  link needs a kind. **A `cart` entity** (cart description plan PR 1) uses the vendor kinds
  and also needs a kind: `LINK_KINDS.cart = VENDOR_LINK_KINDS`, `LINK_KIND_REQUIRED.cart = true`.
  **The `map` kind** (vendor links plan PR V1a, 2026-12-17): `VENDOR_LINK_KINDS` is `website`,
  `online-shop`, `store-list`, `map`, so the server takes a map link on a vendor and a cart, and
  refuses it on an item. Labels "Map" / 地圖. Until web release W, `LINK_KINDS_NOT_OFFERED =
  ['map']` kept it out of the `LinksField` dropdown. **Plan PR V2a (2026-12-18)** deleted that
  list: the vendor Info tab and the cart editor offer Map, and `LinksField` has the **map
  pick**: a Website row whose address becomes a map address (`isMapUrl`) becomes Map, unless
  the person picked a kind in that row in this form (a close of the row's kind list counts,
  because Radix calls no `onValueChange` for a pick of the same value), or the row is a
  Custom link. The picks are kept per row in a ref and move up when a row above is removed.
  Design rule: design guide `patterns/forms.mdx`, *A links field*.
  **Link suggestions** (vendor links plan PR V1b, 2026-12-17; design 4): an AI agent proposes
  vendor links with the MCP tool `suggest_links` into the `LinkSuggestion` table (one row per
  vendor and `urlKey`, in every state; `urlKey` is `linkUrlKey(url)` in `@p1i/types`, which
  also has `isMapUrl` for plan PR V2a). A manager accepts (`acceptLinkSuggestions` appends to
  the END of the stored list through `linksForWrite`, vendor rows locked, `LINKS_ADDED`
  activity), rejects, restores or deletes forever. `updateVendor` deletes the PENDING
  suggestions whose address the save stores. Not in backups (owner decision Q4). Code:
  `apps/server/src/lib/linkSuggestions.ts`, `resolvers/linkSuggestion.resolver.ts`.
  Migration `20261221000000_add_link_suggestions`. The web review (plan PR V2b, 2026-12-18)
  is Settings › Suggested links, cloud only (`routes/settings/household/link-suggestions.tsx`,
  `hooks/useLinkSuggestions.ts`): the one read-only place that shows a link's address (host
  in bold, then the full address; design 4.8). Detail: `code-reference/routes-settings-pages.md`,
  *The Suggested links page*.
  `Cart.links` is written by `setCartDescription` and by the cart imports
  (`forImport: true`: a broken link is dropped). **The item mirror:** the `wikidataUrl` COLUMN stays until plan PR L4.
  The item writers use `itemLinksForWrite`, which writes the list and the mirror column
  together (the first link whose kind, given or read from the host, is `wikidata`).
  **Since plan PR L3 (client API level 2)** GraphQL has no `Item.wikidataUrl` and no
  `wikidataUrl` input field, so a request that sends one fails validation. The old
  "only `wikidataUrl`" write path (and its read of the stored list, `storedItemLinksOf`)
  went with it: a write with no `links` writes neither column. The web turns an old backup
  file's `wikidataUrl` into `links` before it sends the row (`lib/linkBackup.ts`).
  Migration `20261214000000_add_links`. `linksWithWikidataUrl` (`@p1i/types`, since PR L2)
  is now used only by the local writers; `storedLinksOf` moved to `@p1i/types` too. **The link title** (plan PR
  L1b, owner request 2026-12-11): optional text a person writes about one link, shown
  above the kind. `checkLinks` cleans it with `normalizeText`, a blank one is no title, at
  most 100 code points (`LINK_TITLE_MAX_LENGTH`): a direct write is `BAD_USER_INPUT`,
  `LINK_TITLE_TOO_LONG`; an import KEEPS the link and drops only the title. An old
  bundle's `wikidataUrl` write keeps every stored title. MCP answers give `title` only on
  a link that has one; `SERVER_INSTRUCTIONS` names it as text people wrote.
  `checkLinks`, `storedLinksOf` and `linksWithWikidataUrl` are shared, so the web keeps
  a title too (Dexie rows, backups, the `links` variable). Since plan PR L2c the web
  documents select `links { url kind title }` and `LinksField` shows and edits it;
  `apps/web/src/apollo/linkSelections.test.ts` fails on a document without `title`.
  **Since plan PR L2d (owner request 2026-12-12)** every link is two rows: row 1 a kind
  dropdown (items too) with the entity's kinds plus **Custom**, row 2 the address. Custom
  is NOT a stored kind: a link is Custom when it has a title (`isCustomLink`,
  `linkKindChoice`, `withLinkKind` in `apps/web/src/lib/linkField.ts`), and its stored
  `kind` stays, so no server or schema change was needed and a vendor link keeps the kind
  `linksForWrite` requires. Custom shows the title input in row 1 (Save off when blank or
  over 100); picking a kind removes the title. After the owner's review of #620 each edit
  row has a visible label, "Title" and "URL" (real `<label>`s; names "Title of link {n}",
  "Custom title of link {n}", "URL of link {n}"), a design-token line separates two links,
  and read only (and under Other links) the address is a real link that opens in a new
  tab, with no separate Open button.
- **Links on the web** (plan PR L2): Dexie v25 copies `wikidataUrl` into `links`
  (`apps/web/src/db/CLAUDE.md`, *v25*); the item and vendor Info tabs show `LinksField`
  (`components/shared/`; since PR L2b two rows per link, a trash icon, a vendor kind
  dropdown); the web documents select `links`, never the item's `wikidataUrl`,
  and the web never SENDS `wikidataUrl` (so PR L3 could drop the field). Backups write `links`
  on every item, vendor and cart; an old file's item `wikidataUrl` imports as a one-link list, and
  a broken link is dropped and counted on the import card, never refusing the file
  (`lib/linkBackup.ts`).
- **Nutrients and effects** (catalog templates plan PRs N1a, N1b; design 10.2 to 10.7). The
  BUILT-IN rows are code in `@p1i/types` (`packages/types/src/reference/`), never database
  rows. A household adds four tables (`ReferenceOverride`, own `Nutrient`, `Effect`,
  `NutrientEffect`) and `ItemNutrient` on items (migration
  `20261215000000_add_reference_models`, with hand-written CHECKs: each end is EXACTLY one of
  a built-in key and an own id). Every read merges them with ONE pure function,
  `effectiveReference`, through `householdReference(householdId)`
  (`apps/server/src/lib/reference.ts`); `itemsByEffect` sorts with `effectGroupsOf`. A ref
  is `b:<key>` or `h:<id>` (`refOf` / `parseRef`). The reads (`nutrients`, `effects`,
  `referenceVersion`, `itemsByEffect`, `Item.nutrients`, `schema/nutrient.graphql`) ask
  `member`; `itemsByEffect(locationId)` also asks `viewer` there. Tests use
  `src/test/referenceFake.ts` for the three link and version models.
- **The nutrient writes** (plan PR N1c-1, `resolvers/reference.resolver.ts`, 12 mutations):
  household versions (`setReferenceOverride`, `keepReferenceOverride`, `restoreReference`),
  own rows (`create`/`update`/`delete` `Nutrient` and `Effect`, `setNutrientEffect`,
  `removeNutrientEffect`) and `setItemNutrients` (replaces the item's whole list). Every
  one asks `manager` first and publishes `CATALOG` after the commit. **Only
  `referenceOverrideForWrite`** (`lib/referenceOverride.ts`) builds a version's `data`:
  the REPLACED fields only, each checked by `namesForWrite` (no mirror),
  `descriptionForWrite` and `linksForWrite`, and a field equal to the built-in value is not
  stored, so a later fix of the built-in row still reaches the household. A new version
  takes `baseRev` = the built-in `rev`; an edit keeps it; "keep" sets it again. A version
  and a restore record `REFERENCE_OVERRIDDEN` / `REFERENCE_RESTORED` (migration
  `20261216000000_add_reference_activity`, which also adds `NUTRIENTS_CONVERTED` for PR
  N1c-2). Write tests use `src/test/referenceWorld.ts` (the world, `Item`, own `Nutrient`
  and `Effect`, `referenceFake`, and the cascades of a nutrient or effect delete).
- **The good direction of an effect** (owner decision 2026-12-25; server PR before the N5 web
  release; design 10.4.3). `goodDirection` (`lowers`, `raises` or none) is the direction that
  is good for health; the N5 effect filter colours effects by it. Built-in effects have it in
  code (`BuiltInEffect.goodDirection`, all 10 set). An own effect has the nullable column
  `Effect.goodDirection` (migration `20261225000000_add_effect_good_direction`, additive, no
  backfill). A household version of a built-in effect keeps it in `ReferenceOverride.data`,
  written only by `referenceOverrideForWrite` (stored only when it differs from the built-in
  value; a nutrient or link version that sends it is `REFERENCE_FIELD_INVALID`).
  `effectiveReference` gives the household value, else the built-in one, else `null`.
  GraphQL: `Effect.goodDirection`, `EffectValue.goodDirection`, and optional input fields on
  `EffectInput` (left out keeps, `null` removes), `ReferenceOverrideInput`,
  `EffectImportInput` and `ReferenceOverrideImportInput`. Nothing was removed or changed, so
  `CLIENT_API_LEVEL` stayed. The MCP `list_effects` gives it (and in `builtIn`).
  **No rev bump:** the 10 effect pins in `referencePins.ts` changed with rev 1 kept. A rev bump
  would show "The built-in value changed" on every household version of an effect, but a
  version made before the field cannot hold a good direction, so the built-in value already
  reaches it. A later change of a built-in good direction bumps the rev as usual.
  **Not in this PR:** the web. No web document selects or sends the field yet, so the web
  backup (`lib/nutrientBackup.ts`, built from the `Effects` read and Dexie) does not write it
  until the N5 web PR does; the server import already keeps it.
  **The web (N5, PR #707):** `query Effects` selects `goodDirection` and
  `builtIn { goodDirection }` (`EffectView.goodDirection`). The Settings effect form has a
  Lowers / Raises / None choice; a household version offers no "None" when the built-in
  effect has a good direction, because a version cannot remove it. Local mode keeps it on the
  own effect row and in `ReferenceOverride.data`, with no Dexie version (not indexed; see
  `apps/web/src/db/CLAUDE.md`). The web backup now exports and imports it, for own effects
  and household versions, in both modes.
- **The merges, the tag conversion and the nutrient imports** (plan PR N1c-2). `mergeTags`,
  `mergeNutrients` and `convertTagsToNutrients` (`resolvers/referenceMerge.resolver.ts`)
  ask `manager`, check every id with `requireCatalogIds` BEFORE their ONE transaction (at
  most 200 ids, `TOO_MANY_IDS`; a merge into a child of a merged row is `PARENT_CYCLE`),
  and publish `CATALOG` after it, only when something changed. The conversion reads a
  tag's items BEFORE it deletes the tag (the delete takes the `ItemTag` rows), writes "Keep
  my name" as a household version through `referenceOverrideForWrite`, and records ONE
  `NUTRIENTS_CONVERTED` row last. The two imports (`resolvers/nutrientImport.resolver.ts`,
  input `NutrientDataInput`) write the five models in one transaction: a taken id or key is
  skipped (`skip`) or replaced (`replace`), an unknown built-in key is skipped and counted
  (`unknownKeys`), an attached id that does not resolve is skipped, a broken link is
  dropped, another household's id refuses the call (`requireOwnRowOrUnclaimed`). They write
  no activity row (`recordImport` does). Tests use `referenceWorld`, which since N1c-2 also
  holds `Tag` and `ItemTag` (`referenceFake`).
- **Nutrients and effects on the web** (plan PR N2; no screen uses them yet, PRs N3 to N5
  do). Dexie v26 adds the five stores, the local writers are the twins of N1c
  (`db/referenceOperations.ts`, `apps/web/src/db/CLAUDE.md`, *v26*), and every local read
  merges through the same `effectiveReference`. The hooks (`hooks/useNutrients.ts`,
  `apps/web/src/hooks/CLAUDE.md`, *Nutrients and effects*) give one shape in both modes and
  reject a refusal as `ReferenceWriteError` in both. `Nutrients`, `Effects`, `ItemNutrients`
  and `ItemsByEffect` are in `QUERIES_BY_KIND.CATALOG`. Backups carry five keys
  (`lib/nutrientBackup.ts`): **everything the household made** (every own nutrient,
  effect and link, every household version, every item nutrient, also those no item uses)
  and **never a built-in row** it did not edit (owner rule, 2026-12-13; the rule of
  2026-12-12, "only what the items use", was reversed). A built-in key this app does not know is skipped and counted on the import
  card, a cloud restore sends the rows to
  `bulkCreateNutrientData` / `bulkUpsertNutrientData` after the other rows. A cloud backup
  is rebuilt from the merged reads: a household version gets a new id on each export, and
  `baseRev` is the built-in rev (one less when `builtInChangedSince`).
- **Item nutrients come from the template** (plan PR N3b, owner change of 2026-12-17). Nobody
  edits them by hand. A picked template item gets its template nutrients with it
  (`useRunTemplatePlan`, Add Item); "Add nutrients" in "Add from template" gives them to the
  household's items with none, in one call; at app start `useTemplateNutrientSync` rewrites the
  STORED rows of items that follow the template when `TEMPLATE_NUTRIENTS_VERSION` changes, so the
  MCP tools read the current values. The write is `useReplaceItemNutrients` (cloud: the existing
  `bulkUpsertNutrientData`; no server change). The item Info tab shows them folded and read only.
  Rules and the table of writes: `lib/templateNutrients.ts`; what people see: design guide
  `patterns/nutrients-and-effects.mdx`; differences from the plan: the plan's
  *As built (PR N3b)*.
- **The tag conversion step** (plan PR N4, design 10.8; added 2026-12-24). A section of
  "Add from template" (`components/template/TemplateConvertTags`), the step
  (`TagConversionForm`) and the preview (`TagConversionPreview`), wired in
  `routes/settings/household/template.tsx`. The rules are pure functions in
  `lib/tagConversion.ts`: the type match (`composition` or `成分`), the match key (lower
  case, a leading mark like "‼️" dropped), the match index (`NUTRIENT_ALIASES` first, then
  the built-in names, then the own nutrients' names; a retired nutrient is never a target),
  the default choices, the rows of the write and the preview rows. It uses the existing
  `useConvertTags` (one `convertTagsToNutrients` call in cloud, one `rw` transaction in
  local), so **no server change**. `keep` rows are not sent. "Keep my name" is only for a
  built-in nutrient. It sends `keptNames`: the tag's names, plus the built-in name for each
  language the tag does not have (owner answer on PR #706, 2026-12-24), because a household
  version replaces the whole names map. The section stays under "Nutrients for items you
  have" (owner answer on PR #706). "Merge into a nutrient" is not an action of its own: it
  is a `convert` row whose nutrient another row also gets, and only the preview names it.
  The page keeps Confirm off from the press (not from `isPending`). What people see: design
  guide `patterns/nutrients-and-effects.mdx`, *Composition tags become nutrients*;
  differences from the plan: the plan's *As built (PR N4)*. Tests:
  `lib/tagConversion.test.ts`, `template.convert.test.tsx` (run twice; cancel at the
  preview), the three story tests, and the E2E in `nutrients.spec.ts` and
  `settings/tags.spec.ts` (local, cloud) and `a11y.spec.ts`.
- **The effect filter** (plan PR N5, design 10.11; added 2026-12-24, changed by the owner
  reviews of PR #707). An **Effects** menu after Recipes in every item list with a filter row
  (`components/reference/EffectFilterDropdown`), its picks in the URL (`f_effects`,
  `f_evidence`). The menu groups the choices by tone (good for health, bad for health, other;
  from `goodDirection`) and counts the items of each choice (`effectChoiceCounts`, from the
  item nutrients the web already has, no request per choice). `useEffectFilter` asks the
  existing `useItemsByEffect` (the server's `itemsByEffect` in cloud, the same
  `effectGroupsOf` on Dexie in local); its `filter` is the LAST step of Branch B and keeps the
  matching items in the list's own order, so **no server change**. **One list (round 2):** no
  "Both ways" section, no count line, no level buttons, no caution line and no info bubble on
  an item list. A card gets `ItemEffectBadges` (`ItemCard`'s `effect` prop): a badge per effect
  and direction in its tone colour, with the strongest level as an icon (`EvidenceIcon`; one icon per level, two of them need
  lucide-react 1.72 or newer), and a
  popover with each nutrient, level, origin and sources. An item with links in both directions
  shows both badges. The explanations and the icon legend are on *Settings › Effects*
  (`EffectFilterAbout`, open, under the caution line: the icon legend and two short lines). The rules are pure functions in
  `lib/effectFilter.ts`. What people see: design guide `patterns/nutrients-and-effects.mdx`,
  *The effect filter*; differences from the plan: the plan's *As built (PR N5)* and the owner
  review tables. Tests: `lib/effectFilter.test.ts`, `components/pantry/effectFilter.test.tsx`,
  `routes/settings/household/itemsTabEffectFilter.test.tsx`, the story tests, and the E2E in
  `effect-filter.spec.ts` (local, cloud) and `a11y.spec.ts`.

## Fewer round trips in the reference writes (2026-12-26)

Branch `fix/server-fewer-transaction-round-trips`. No schema change; the app UI does not
change. Production pays 150 to 250 ms per query (Railway and Neon in different regions),
and an interactive transaction fails with `P2028` past its limit. Background: the MCP
as-built doc, *Changed by fix PR "fewer transaction round trips"*.

| Write | Before | After |
|---|---|---|
| `bulkCreateNutrientData` / `bulkUpsertNutrientData` (also the template path, `useAddFromTemplate`) | a `findFirst` per household version, per own link and per item nutrient, and a `create` per new item nutrient | each table read ONCE before its loop (the loop keeps the map up to date), new item nutrients in ONE `createMany` |
| `mergeNutrients` | one `updateMany` per moved item link and per moved own effect link | the winners are picked in memory, then ONE `updateMany` per table (`id in`) |
| `setItemNutrients` | one `create` per row, Prisma's 5 s limit | ONE `createMany`, `LONG_TRANSACTION` (`lib/transactionLimits.ts`) |
| `acceptLinkSuggestions` | Prisma's 5 s limit | `LONG_TRANSACTION`. The write stays one per vendor: each vendor gets its own list |

- A file with the same new item nutrient twice keeps the old result: the upsert keeps the
  last row, the create keeps the first and counts the second as skipped.
- Updates of a stored row stay one query per row: each carries its own data.
- Known gap: the id checks BEFORE the import transaction (`requireOwnRowOrUnclaimed`, one per
  row) are still one round trip each. They cannot hit `P2028`, but they make a big file slow.
- Known gap: `convertTagsToNutrients` still makes about 4 queries per tag (limit 20 s).
- Tests: the query counts in `import-nutrients`, `merge-nutrients`, `nutrient-own` and
  `link-suggestions` resolver tests (`test/countQueries.ts`).
