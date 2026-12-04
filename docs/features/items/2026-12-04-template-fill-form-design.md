# Design: a template fills the form (Add Item and the edit forms)

Status: approved by the owner on 2026-12-04; implemented on the branch (tasks F.1–F.12, see
*As built* at the end), PR open, not merged. Branch
`feature/template-fill-form`, from `develop` at `43ac536b`. Brainstorming log:
[`2026-12-04-brainstorming-template-fill-form.md`](2026-12-04-brainstorming-template-fill-form.md).
Plan: [`2026-12-04-template-fill-form-plan.md`](2026-12-04-template-fill-form-plan.md).

**This replaces three sections of the catalog names design**
([`2026-11-28-catalog-name-i18n-design.md`](2026-11-28-catalog-name-i18n-design.md)):

| Section there | What happens to it |
|---|---|
| *The apply dialog* | replaced. No apply dialog any more. A pick fills the form (B1, B7) |
| *Tags that do not exist yet* | replaced. No second dialog; "new" badges and a note in Add Item (B3, B4) |
| *As built: PR 6*, rows P.3 and P.4 | the components they built are deleted (`ApplyTemplateDialog`, `ApplyItemTemplateDialog`, `CreateTemplateTagsDialog`) |
| decision D7 ("the apply dialog shows the typed value and the template value") and the rule "A typed name is never overwritten silently" | replaced by T6 and T7: the template sets the name, and a "Was" line shows the old one |
| decision D26 (the link between the consume row and the unit group) | no longer needed: there are no rows to choose. A template sets its units and its consume amount together (T10) |
| decision D29 (a name in the wrong field starts checked) | no longer needed: the template sets both names |
| decision D30 (no tags on the item Info tab) | **kept** (T13) |

What stays from that design: the suggestion list (*Template suggestions*, *Which name fields
get it*, D16), D15 (units and consume amount come from the template), the tag matching rule
(`matchTemplateTags`) and the tag create order (`templateTagPlan`, `runTemplateTagPlan`).

## 1. Goals

The owner asked for this on 2026-12-03, after using the PR 6 apply dialog:

1. In Add Item, group the content like the item page: item info, stock settings, tags.
2. Do not write "empty →" on every field.
3. Let the person edit the values like on the item page, not tick checkboxes.
4. Say when a tag will be newly created.
5. On an existing item's Info tab and the other template forms, show the old value as
   description text under the input, not "before → after".

| As a | I want | So that I can |
|---|---|---|
| household owner or manager adding an item | to pick "Milk" and see the item's name, stock settings and tags filled in the Add Item form, ready to edit | set up a new item in one dialog, with no second dialog and no checkbox list |
| household owner or manager adding an item | to see which tags, parent tags and tag types the app will create | know what changes in my household before I press Create |
| household owner or manager editing an item, tag, tag type or vendor | the template to fill the fields, with the old value written under each changed field | see what I would lose, and change it back by hand before Save |
| app coder (a person or an AI agent) | one form per surface instead of a form plus two dialogs | keep fewer components, fewer stories and fewer E2E scans in sync |

## 2. What the user gets, and what the developer gets

These cells describe the state after the PR is merged AND deployed.

### App UI (household owner, manager)

| Where | Before | After |
|---|---|---|
| Pantry › Add Item | a name field, a package unit field, and after a template pick a line "From the template: …" | three sections: **Item info** (name), **Stock Settings** (Consumable, Package Unit, Amount per Consume, Track in measurement, Measurement Unit, Amount per Package), **Tags** (the tag types with toggle badges). Empty until a template fills them; every field can be edited |
| Pantry › Add Item › pick "Milk" | the apply dialog, then maybe "Create tags from the template?" | no dialog. The fields fill. Template tags turn on. A tag the household lacks shows as a selected badge marked **new**; a missing tag type shows as a new heading. A note lists what Create will add |
| Item › Info tab › pick a template | the apply dialog with "current → template" rows | no dialog. The fields fill as unsaved changes. Under each field the template changed, a muted line: "Was: bottle · 瓶" |
| Tag, tag type and vendor pages, New Tag / New Tag Type / New Vendor dialogs | the apply dialog (names only) | no dialog. The name fills; the edit pages show "Was: …" under it |
| Household `member` | no template list | unchanged: no template list, no Create |

### Frontend code (developer)

| Where | Before | After |
|---|---|---|
| `components/item/ApplyTemplateDialog/` (2 components, 2 test files, stories) | 623 lines of components | deleted |
| `components/item/CreateTemplateTagsDialog/` | a dialog, stories | deleted |
| `lib/applyTemplate.ts` | 502 lines: rows, statuses, choices, the D26 link | a short pure rule: `templateFill` (what a template sets) and `wasText` (the old value, or nothing); `matchTemplateTags` and `unitNames` stay |
| `lib/templateTagCreate.ts` | plan and run | the same, plus already-created ids for a retry (T16) |
| `components/item/MeasurementFields/` | — (inline JSX in `ItemForm`) | new: Track in measurement, Measurement Unit, Amount per Package. Used by `ItemForm` and `NewItemDialog` |
| `components/tag/TagTypeSection/` | — (a private function in `routes/items/$id/tags.tsx`) | new: `TagTypeSection` (reads the tags of one type) and `TagTypeBadges` (draws given rows). Used by the item Tags tab and `NewItemDialog` |
| `components/shared/LocalizedNameField/` | no description slot | a `description` prop for the "Was" line, joined into `aria-describedby` |

### Repo docs (developer)

| Where | Before | After |
|---|---|---|
| `apps/web/src/components/CLAUDE.md` | `ApplyTemplateDialog` and `CreateTemplateTagsDialog` sections | replaced by `MeasurementFields`, `TagTypeSection`, the "Was" line rule, and the new `NewItemDialog` section |
| catalog names design | *The apply dialog*, *Tags that do not exist yet* | a note at the top of each section that points here |

## 3. Decisions

### Owner decisions (2026-12-03 and 2026-12-04)

| # | Question | Answer |
|---|---|---|
| B1 | Where do the editable template values appear on item creation? | In Add Item itself (`NewItemDialog`); no second dialog |
| B2 | Does Add Item show the sections without a template? | Always: Item info, Stock Settings, Tags, empty unless a template fills them |
| B3 | How are tags edited in Add Item? | Like the item Tags tab: per tag type, toggle badges. Template tags start selected. A template tag the household lacks shows as a selected badge marked "new" under its type; a new type shows as a new heading |
| B4 | Keep the second dialog "Create tags from the template?" | No. A note in the Tags section names the tags, parent tags and tag types that Create will add. Turning a new badge off means it is not created |
| B5 | A template picked after the person changed fields | The template sets every field it has. It turns on its tags. Tags the person turned on stay on. For the units this means the whole unit group (T28): a unit or amount per package the template does not have becomes empty |
| B6 | Item info fields in Add Item | Name only, with the Other languages fold. The fold opens after a template pick, so both names show |
| B7 | The item Info tab and the name-only forms (tag, tag type, vendor; create and edit) | No dialog anywhere. A pick fills the fields (unsaved until Save, as today). Under each field the template changed, a muted line shows the old value, e.g. "Was: bottle · 瓶". The three dialogs are deleted |
| B8 | No repeated "empty" (owner, through the main session) | The "Was" line shows only when the old value was NOT empty. An empty old value shows no line |
| B9 | (2026-12-04, open question 1) A tag create fails half way: stop before the item, or create the item anyway? | Stop before creating the item. A retry creates only what is still missing (T16) |
| B10 | (2026-12-04, open question 2) After a second template pick, do the first template's tags stay on? | Yes (T19) |
| B11 | (2026-12-04, open question 3) Do `AddNameDialog`, `NewVendorDialog` and Add Tag open the name fold after a pick? | Yes (T12) |
| B12 | (2026-12-04, open question 4) Does Add Item show Expiration? | No (T22) |
| B13 | (2026-12-04, open question 5) Does Add Item offer "New Tag" under each tag type? | No (section 5) |
| B14 | (owner, 2026-12-04, after #486) "Use dropdown menus for tags to reduce dialog height." | In Add Item, one dropdown menu per tag type replaces the rows of toggle badges of B3. The item Tags tab keeps its badges. See *Tag menus in Add Item (B14)* |

### Design decisions

| # | Decision | Why |
|---|---|---|
| T1 | **What "the old value" is.** In an edit form (Info tab, tag, tag type, vendor pages): the SAVED value. In a create form (Add Item, `AddNameDialog`, `NewVendorDialog`; the Add Tag and New Tag Type dialogs too, but there the saved value is the empty row, so they show no line, the same as T2): the value the field held just before the first pick that changed it | in an edit form the person types into the same name field to search, so "the value before the pick" would be the search text ("mil"), not "Milk". The saved value is what Save would replace |
| T2 | **No "Was" line under the name in a create form** | the person must type in the name field to get suggestions, so the field always holds text before a pick. B8 alone would show "Was: mil" on every pick in Add Item. That text is a search, not a value |
| T3 | **In a create form the create defaults count as empty** (Consumable on, Amount per Consume 1, tracked in packages, no units) | B8 would otherwise show "Was: 1 pack" on every pick. The same idea as D26's "empty consume amount" |
| T4 | **When the line shows:** a pick set the field since the last save, the old value is not empty (B8, T3), and the field's value now differs from the old value. **When it goes:** after Save (edit form) or Create (create form), after Discard, and when the field equals the old value again. It stays when the person edits the field to something else | one rule for every field. Editing the field further is still a change from the old value, so the old value is still worth seeing. Typing the old value back means there is no change to explain |
| T5 | **A second pick keeps the first old value.** The "Was" line still names the saved value (edit) or the person's own value (create), never the first template's value | the person wants to know what they had, not what the last template had |
| T6 | **The template sets the names** (both languages), also over a typed name. This replaces the PR 6 rule "a typed name is never overwritten silently" | the owner wants no choices (B5, B7). The "Was" line under the name field (edit forms) is how the person sees what changed, and they can type it back before Save |
| T7 | **One "Was" line per field, under the app-language input.** For a name or unit field it shows the old map in the suggestion row style: the app-language value, then the other one ("bottle · 瓶", "Milk · 牛奶"; one value when they are equal, or only one exists). No line inside the fold | a pick replaces the whole map, so one line says it all, and the fold can stay closed in edit forms |
| T8 | **Text of the line:** `common.templateFill.was` "Was: {{value}}" / 「原本：{{value}}」. Numbers as typed (`500`). Amount per Consume with its unit, because a template can change the unit too ("Was: 1 pack"). The Track in measurement switch gets no line: the consume amount's line already names the old unit | the switch is never empty, and a line under it would repeat the consume line |
| T9 | **What a template sets** (item templates): both names; the package unit if it has one; the measurement unit and amount per package if it has them; Amount per Consume and `targetUnit` always. It never sets Consumable. For a **non-consumable** item it sets the names and the package unit only: not the measurement unit, the amount per package, Amount per Consume or `targetUnit` (changed 2026-12-04 after review: until then a pick also set the measurement unit and the amount per package) | a non-consumable item counts whole packages; a template must not move it to a measurement unit. The Info tab and Add Item hide the measurement fields for a non-consumable item, so a pick that set them made Save write values the person could not see, with no "Was" line ("Cup", not consumable, plus Milk saved mL and 936). Add Item and the Info tab now agree |
| T10 | **D26 is gone.** A template always sets its units and its consume amount together, and `data/template.test.ts` already proves that every template item counted in a measurement unit has a measurement unit and an amount per package above 0 | the link existed only because the person could tick one row and not the other |
| T11 | **On the Info tab a fill that changes `targetUnit` is the same as moving Track in measurement by hand at Save**: Save shows the converted amounts dialog (`applyUnitSwitch`) as today. The fill does not convert the form's numbers itself (today's `applyTemplate` in `ItemForm` sets `targetUnit` and the template's consume amount, which is already in the new unit) | no change from PR 6; the Save path already handles it |
| T12 | **After a pick in ANY form with a name fold, the fold opens** when the template's other-language name differs from what the fold held. In the create dialogs that have no fold today (`AddNameDialog`, `NewVendorDialog`, Add Tag, and New Tag Type in Settings › Tags, which is `TagTypeInfoForm` in create mode), a pick turns the fold on and opens it, and the create sends the whole map. `LocalizedNameField`'s fold is an uncontrolled `<details>` today, so it gets a controlled `foldOpen` prop (section 5) | B6 for Add Item. The same reason holds in the other create dialogs: the person should see both names that will be saved. Before any pick these dialogs keep `fold={false}` and the D28 create rule |
| T13 | **No tags on the Info tab** (D30 stays) | the Tags tab saves tags on its own |
| T14 | **Add Item: B2's sections show only when Create is possible** (`showCreate`: `canEditCatalog` and a name no item has) **or no name is typed yet** for an editor. A household `member` never sees them | the sections feed Create only. A member cannot create (`items.createReadOnly` stays) |
| T15 | **Add Item sends `consumable` on create.** Defaults with no template: Consumable on, Amount per Consume 1, `targetUnit: 'package'`, no units. The person can turn Consumable off before Create; then Track in measurement and the measurement fields hide, like on the Info tab | the Stock Settings section has the switch, so its value must reach the create |
| T16 | **Create order:** new tag types, then parent tags (each before its child), then the chosen new tags, then the item with every selected tag id. **A failure stops BEFORE the item is created**: the dialog stays open with every value, shows `items.addDialog.tagsCreateFailed` in a `role="alert"` line, and keeps the ids of the rows it made (key → id). Create again creates only what is still missing, then the item | today's run creates the item anyway with fewer tags. With the tags on screen as badges, an item created without some of them would not match the form the person saw. Keeping the made ids also closes, inside the dialog, the PR 6 gap where cloud `useCreateTag` does not wait for its refetch |
| T17 | **Create runs once:** a ref guard (`running`), not the `submitting` state, as PR 6 task P.5 learned. Enter on the name field while a run is in flight does nothing | two presses before React renders again read the same state |
| T18 | **Both modes:** the creates use `useCreateTagType`, `useCreateTag` and `useCreateItem`, which work in local and cloud | no new data path |
| T19 | **B5 for tags:** a pick only ADDS. It turns on its own tags (existing and new). Tags that are already on stay on, whether the person or an earlier template turned them on. New badges of an earlier template stay offered (on or off as the person left them) | "the template sets every field it has": tags are a set, and the template has no "off" list |
| T20 | **A new parent tag** (needed by a chosen new tag) shows as a "new" badge under its type, NOT selected unless the template lists it. It is created when a selected new tag needs it, and the item gets it only when it is selected. When no selected tag needs it, it is not created | the same as today's plan (`chosen: false`), now visible |
| T21 | **Phone layout:** the Add Item dialog gets a height limit and its own scroll: `DialogContent` with `flex flex-col max-h-[calc(100%-2rem)]`, `DialogMain` with `overflow-y-auto`, the footer (Cancel, Create) outside the scroll, so it is always visible. Not `max-h-[…dvh]`: `lib/pageHeightRule.test.ts` refuses a viewport unit outside `Layout`. A fixed element's `%` height is a share of the viewport, so the rule is kept | Add Item becomes long (a list, nine fields, every tag type). At 390 px the Create button must stay reachable |
| T22 | **Add Item does not show expiry or per-location numbers** | B2 names three sections. Expiry is on the Info tab; target and stock are per location on the Stock tab |
| T23 | **After a pick, a create dialog keeps the whole name map** (added 2026-12-04, while planning). Editing the app-language name keeps the other language, which stays visible in the open fold, so the person can change or clear it. This replaces the PR 6 rule in `fieldNames` (`lib/nameField.ts`): "once the person types another name, the other languages are dropped, because the field has no fold to show them". Before any pick nothing changes (no fold, D3) | the reason for the old rule was the missing fold; T12 adds the fold. Dropping a name the person can see would be a silent change. **Open question 1 of section 12** asks the owner to confirm |
| T24 | **The tags or tag types fail to load in Add Item** (added 2026-12-04): the Tags section shows `items.addDialog.tagsLoadFailed` and offers no "new" badge; template tags are not turned on. The other fields still fill and Create still works | an empty list would wrongly mark every template tag as "new", and Create would make duplicates. Today's `ApplyItemTemplateDialog` has the same rule (`tagsUnavailable`) |
| T25 | **Add Item keeps the template tag KEYS, not the matches** (added 2026-12-04). The pick stores the keys it offered and the keys the person has on; the household match (`matchTemplateTags`) and the "new" badges are worked out on every render from the current tag lists | a tag list that loads or refetches after the pick (cloud, live updates, a retry after T16) turns a "new" badge into the existing tag by itself, so Create never makes a tag the household already has |
| T26 | **Add Item's unit fields have their "Other languages" fold** (added 2026-12-04), like on the Info tab, because they are `StockSettingsFields` and `MeasurementFields`. D3 ("a create shows the app-language field only") still holds for the NAME before a pick | B2 asks for the item page's fields. A unit pick sets both languages anyway |
| T27 | **The Tags section of Add Item is left out when there is nothing in it** (added 2026-12-04): no tag type in the household and no "new" badge | an empty heading says nothing; the Tags tab has the "No tag types yet" text and the New Tag Type button |
| T28 | **A pick sets the unit group as a whole** (added 2026-12-04 after review; a main-session decision, the owner may change it). The package unit, the measurement unit and the amount per package: a value the template does not have becomes EMPTY, in Add Item and on the Info tab. So Milk, then Tofu (a box only), leaves no mL and no 936. The "Was" lines follow the normal rules: the old value is the one before the FIRST pick (T5), and an empty old value shows no line (B8, T3). For a non-consumable item the group is the package unit only (T9) | before, a second pick kept the first template's units, so the form held Tofu with mL and 936 per box: values from a template the person replaced. "The template sets every field it has" (B5) now covers the empty fields too |

## 4. Screens

### Add Item after picking "Milk" (EN app, 390 px)

```
┌ Add Item ───────────────────────────── ✕ ┐
│ Name                                     │
│ [ Milk                                 ] │
│ ┌──────────────────────────────────────┐ │
│ │ Create "Milk"                        │ │
│ │ Suggested names                      │ │
│ │   Milk · 牛奶                         │ │
│ └──────────────────────────────────────┘ │
│ ▾ Other languages · 牛奶                  │
│   Traditional Chinese [ 牛奶            ] │
│                                          │
│ ──────────── STOCK SETTINGS ──────────── │
│ (●) Consumable                           │
│ Package Unit   [ bottle ]                │
│ Amount per Consume  [−][ 250 ][+] mL     │
│ (●) Track in measurement (mL)            │
│ Measurement Unit [ mL ]  Amount per      │
│                          Package [ 936 ] │
│                                          │
│ ───────────────── TAGS ───────────────── │
│ ─────────── CATEGORY ───────────         │
│  [Dairy ✕]  [Snacks]  [Drinks]           │
│ ─────────── STORAGE ────────────         │
│  [Fridge ✕]  [Freezer]                   │
│ ─────────── DIET  new ──────────         │
│  [Vegetarian new ✕]                      │
│ When you press Create, these are added   │
│ to the household too:                    │
│   Tag: Vegetarian                        │
│   Tag type: Diet                         │
├──────────────────────────────────────────┤
│              [Cancel] [Create "Milk"]    │
└──────────────────────────────────────────┘
   (the part above the line scrolls; the footer stays)
```

No "Was" line anywhere: the person typed only the search text (T2), and every other field
held a create default (T3). Had they typed "bag" in Package Unit first, it would read
`Package Unit [ bottle ]` with `Was: bag` under it.

### Item Info tab after picking "Milk" (an item saved as "milk", bottle, consume 1 pack)

```
Name
[ Milk                                   ]
Was: milk
▸ Other languages · 牛奶

──────────── STOCK SETTINGS ────────────
(●) Consumable
Package Unit  [ bottle ]                (no line: the saved unit was "bottle" · 瓶, same value)
Amount per Consume  [−][ 250 ][+] mL
Was: 1 pack
─────── ADVANCED STOCK SETTINGS ───────
(●) Track in measurement (mL)
Measurement Unit [ mL ]        Amount per Package [ 936 ]
                               (no line: the saved value was empty)
```

Save then shows the converted amounts dialog, because `targetUnit` changed (T11).

## 5. Shared components

| New component | Where it comes from | Props (draft) | Needs a saved item id? |
|---|---|---|---|
| `MeasurementFields` (`components/item/MeasurementFields/`) | the Track in measurement switch, Measurement Unit (`LocalizedNameField` + `useUnitSuggestions`) and Amount per Package (`Input`) in `ItemForm` (the JSX after the *Advanced Stock Settings* heading, without Expiration) | `ids`, `targetUnit`, `onTargetUnitChange`, `measurementUnitNames`, `onMeasurementUnitNamesChange`, `amountPerPackage` (text), `onAmountPerPackageChange`, `measurementUnitError`, `amountPerPackageError`, `readOnly`, `was?: { measurementUnit?, amountPerPackage? }` | no. It holds no state, like `StockSettingsFields`. `ItemForm` keeps `handleTargetUnitChange` (it converts the Stock tab numbers); `NewItemDialog` passes a plain setter, because a new item has no stock to convert |
| `TagTypeSection` and `TagTypeBadges` (`components/tag/TagTypeSection/`) | the private `TagTypeSection` in `routes/items/$id/tags.tsx` | `TagTypeBadges`: `heading` (`{ names, color, isNew? }`), `rows: { id, names, depth, isNew? }[]`, `shownIds`, `onToggle`, `onAddTag?`, `readOnly?`, `saving?`, `describedBy?`. `TagTypeSection`: the same, but reads the rows with `useTagsWithDepth(typeId)` and merges `plannedRows` (the "new" badges under this existing type, each placed after its parent, depth + 1) | no. The tab passes `draft.shown` and `draft.press`; `NewItemDialog` passes its own selection. A NEW tag type has no id, so it cannot call `useTagsWithDepth`: Add Item draws it with `TagTypeBadges` |
| `LocalizedNameField` (changed) | — | `description?: ReactNode`, rendered under the app-language input (before the error) with the id `${id}-was`, joined into `aria-describedby` before the error id. `foldOpen?: boolean` and `onFoldOpenChange?: (open) => void`: a controlled fold (`<details open>` plus `onToggle`). Left out: the fold works as today | — |
| `StockSettingsFields` (changed) | — | `was?: { packageUnit?, consumeAmount? }`, the "Was" lines | — |

A "new" badge's id is `template:<key>`. The Tags tab never passes `plannedRows`, so it is
unchanged. "New Tag" (`onAddTag`) is not offered in Add Item: the dialog has no room for a
third dialog, and the item Tags tab has it.

## 6. The pure rule (`lib/applyTemplate.ts`, kept as a file)

| Keep | Delete | Add |
|---|---|---|
| `matchTemplateTags`, `unitNames`, the `ItemSettings` type | `templateRows`, `defaultChoices`, `withUnitsChoice`, `withConsumeChoice`, `applyChoices`, `chosenMissingTags`, `RowStatus`, `NameRow`, `TagRow`, `UnitGroup`, `ConsumeRow`, `ApplyChoices`, the D29 code | `templateFill(entry, { consumable })`: the values the template sets (T9), as a partial of the form's values plus `tagKeys`. `wasText(old, next, kind)`: the text for the line, or `undefined` when old is empty (B8, T3) or equal to next (T4). `isCreateDefault(field, value)` for T3 |

`lib/templateTagCreate.ts` keeps `templateTagPlan` and `runTemplateTagPlan`;
`runTemplateTagPlan` also takes `made: Record<key, id>` (rows made by an earlier failed run)
and returns them merged (T16). `made` holds two maps, `{ tagTypes: Record<key, id>, tags:
Record<key, id> }`, because a tag type key and a tag key are different lists and a rerun
must skip both. `templateTagPlan` already uses a tag the household has, so after a refetch
the plan shrinks by itself (T25).

## 7. The create flow (Add Item)

1. The person types; the list shows matches, **Create**, and "Suggested names".
2. A pick: `templateFill` writes every field it has (B5), opens the name fold (B6), turns on
   the template tags (T19), and adds the missing ones as "new" badges. Nothing is written to
   the household.
3. **Create** (button, the Create row, or Enter):
   1. guard: `running` ref (T17);
   2. plan = `templateTagPlan(selected new keys, tags, tagTypes)`; run it with `made` (T16);
   3. a failure: stop, alert line, keep values and `made`;
   4. `useCreateItem` with names, units, `consumable`, `consumeAmount`, `targetUnit`,
      `amountPerPackage`, and `tagIds` (existing selected + made selected);
   5. a failure: `items.addDialog.createFailed` as today; the tags made stay in `made`;
   6. success: close and navigate (or `onSuccess`), as today.
4. Picking an existing item ignores the sections (copy-on-add, unchanged).

## 8. i18n

| Key | EN | TW (draft, D23: the owner checks on the screen) |
|---|---|---|
| `common.templateFill.was` | Was: {{value}} | 原本：{{value}} |
| `common.templateFill.newTag` | new | 新 |
| `items.addDialog.infoHeading` | Item info | 品項資訊 |
| `items.addDialog.tagsHeading` | Tags | 標籤 |
| `items.addDialog.newRowsNote` | When you press Create, these are added to the household too: | 按下「建立」時，也會在家庭中新增： |
| `items.addDialog.newTags_one` / `_other` | Tag: {{names}} / Tags: {{names}} | 標籤：{{names}} |
| `items.addDialog.newParentTags_one` / `_other` | Parent tag: {{names}} / Parent tags: {{names}} | 上層標籤：{{names}} |
| `items.addDialog.newTagTypes_one` / `_other` | Tag type: {{names}} / Tag types: {{names}} | 標籤類型：{{names}} |
| `items.addDialog.tagsCreateFailed` | Some tags could not be created, so the item was not created. Press Create to try again. | 有些標籤無法建立，所以品項也未建立。請再按一次「建立」。 |
| `common.templateFill.nameSeparator` | `, ` (comma and space, like the deleted `common.templateApply.nameSeparator`) | 、 |

Reused: `items.form.stockSettingsHeading`, `items.form.advancedStockSettingsHeading` (the
Info tab only), every `items.form.*` field label and hint.

| `items.addDialog.tagsLoadFailed` (T24, added 2026-12-04) | The tags could not be loaded, so none are offered. | 無法載入標籤，所以不提供標籤。 |

Removed: all of `common.templateApply.*` (18 keys) and `common.templateTags.*` (9 keys,
`createFailed` included; its text moves to `items.addDialog.tagsCreateFailed`). Also
`items.addDialog.packageUnitLabel` and `items.addDialog.packageUnitPlaceholder` (added
2026-12-04): the Package Unit field moves into `StockSettingsFields`, which uses
`items.form.packageUnit.*`. 29 keys removed in all.

## 9. Accessibility

- **"Was" line:** a `<p>` with `text-xs text-foreground-muted`, its id in the field's
  `aria-describedby` (after the hint, before an error). Muted text must pass 4.5:1 like the
  hints already do.
- **"new" badge:** the badge stays `role="button"` with `aria-pressed`. "new" is visible text
  inside it, so the name is "Vegetarian new" (WCAG 2.5.3 holds, no `aria-label`). Each new
  badge names the Tags note in `aria-describedby`.
- **New tag type heading:** an `h3` with the type name and the same "new" mark.
- **The Tags note:** a plain `<p>` with an id, below the badges. It is not a live region:
  it changes on every toggle, and the badge's description already points at it.
- **Headings:** the three Add Item section headings are `h3` (the dialog title is the
  heading above them). The Tags tab keeps its `h2`; `TagTypeBadges` takes a heading level.
- **Focus:** after a pick the focus stays in the name field (a `TemplateSuggestions` list closes; Add Item's inline list stays, because it is the search). There is no
  dialog to return from any more, so the `returnFocusRef` wiring in the five callers goes.
- **Scroll (T21):** the scroll area is keyboard reachable through its fields; no
  `tabIndex` on the container.
- **Axe:** scan Add Item after a pick (fold open, a new type, the note), light and dark, and
  the Info tab with "Was" lines.

## 10. Tests

| File | Change |
|---|---|
| `components/item/ApplyTemplateDialog/*` (2 test files, stories, smoke test) | deleted |
| `components/item/CreateTemplateTagsDialog/*` (stories, smoke test) | deleted |
| `lib/applyTemplate.test.ts` | rewritten for `templateFill`, `wasText`, `isCreateDefault`; `matchTemplateTags` tests kept |
| `lib/templateTagCreate.test.ts` | add: a run with `made` skips those rows; a failure returns what it made |
| `components/item/NewItemDialog/NewItemDialog.templates.test.tsx` | rewritten: sections, fill, B5, T19, T20, new badges, the note, T16 failure and retry, T17 double press, member sees no sections |
| `components/item/NewItemDialog/*.test.tsx`, stories | the sections, `consumable` sent on create, T21 classes |
| `components/item/ItemForm/ItemForm.templates.test.tsx` | a pick fills; "Was" lines per T1, T4, T5, B8; non-consumable (T9) |
| `components/shared/AddNameDialog/AddNameDialog.templates.test.tsx`, `components/vendor/NewVendorDialog/NewVendorDialog.templates.test.tsx` | no dialog; T12 fold |
| `routes/templateSuggestions.fields.test.tsx` | every field fills directly, "Was" on the edit pages |
| `routes/items/$id/tags.test.tsx`, stories | unchanged behaviour with the moved `TagTypeSection` |
| new: `MeasurementFields` and `TagTypeSection` tests, stories and smoke tests | — |
| `components/catalogNames.create.test.tsx` (added 2026-12-04) | the Add Item package unit label is `items.form.packageUnit.label` now |
| `lib/catalogNameReads.guard.test.ts` (added 2026-12-04) | the `ApplyTemplateDialog.tsx` entry goes; the `NewItemDialog.tsx` counts and any `MeasurementFields.tsx` entry are measured again |
| `e2e/tests/catalog-names.spec.ts` | "user can apply a template to a new item" and "user can create missing template tags" rewritten for the form; the two cloud axe scans scan the filled Add Item |
| `e2e/tests/a11y.spec.ts` | `scanTemplateDialogs` becomes a scan of the filled Add Item (light and dark) and of the Info tab with "Was" lines |

Mutation checks the plan must name: delete the T2 guard (a "Was" line appears under the Add
Item name); delete the T3 guard ("Was: 1 pack" appears); make T16 create the item after a
failure; drop `made` from the retry (a tag is created twice).

## 11. Delivery

**One web-only PR.** No server or schema change, no migration.

| Option | Why not / why |
|---|---|
| two PRs (Add Item; then the edit forms and the deletes) | between them the app has two rules for one pick (fill in Add Item, dialog elsewhere), and `lib/applyTemplate.ts` and the `common.templateApply.*` keys must serve both. The second PR is small |
| **one PR (chosen)** | one rule from the first deploy; the dialogs, keys and tests go in the same diff that replaces them |

## 12. Known gaps and open questions

Known gaps:

- **The unit folds on the item Info tab stay closed after a pick** (found in task F.8,
  decided in task F.12: left as is). Only the NAME fold opens (T12). A pick sets both
  languages of each unit, but the person sees only the app-language unit and its "Was" line
  until they open that fold. This follows T7: one "Was" line per field, under the
  app-language input, and "the fold can stay closed in edit forms". A unit has no other
  language to type by hand (a pick from the unit table sets both), so an open unit fold would
  show one more field and nothing to check. Add Item opens no unit fold either.
- **Cloud `useCreateTag` does not wait for its refetch** (from PR 6). Inside one Add Item
  session T16's `made` map covers it. A second Add Item opened right after may, for a moment,
  show a just-made tag as "new"; Create would then find it by name only after the refetch.
  Low risk, unchanged.
- **The "Was" line is not saved anywhere.** A reload of the Info tab drops the unsaved fill
  and its lines together, which is correct.
- **TW drafts** need the owner's check on the screen (D23).
- **A long Add Item on a phone with the keyboard open** leaves a small scroll area. T21 keeps
  the footer visible, but the plan must check it in Safari on iOS.

Open questions 1 to 5 of 2026-12-04 are answered: the owner took every recommended answer
(B9 to B13 in section 3).

Open question for the owner (found while planning, 2026-12-04; the design assumes the
recommended answer):

1. After a template pick in a create dialog, the person edits the app-language name. Keep
   the other language, which the open fold shows (T23), or drop it as PR 6 does?
   **Recommended: keep.**

## As built (tasks F.1–F.12)

Built on `feature/template-fill-form`, 2026-12-04, as one web-only PR. No server change, no
migration, no Dexie version. Corrections per task are in the plan's *As built / corrections*.

| Part | Where | Task |
|---|---|---|
| the "Was" slot and the controlled fold | `LocalizedNameField` (`description`, `foldOpen`, `onFoldOpenChange`) | F.1 |
| the measurement fields | `components/item/MeasurementFields/`, used by `ItemForm` and Add Item | F.2 |
| the tag badges of one type, with "new" rows | `components/tag/TagTypeSection/` (`TagTypeSection`, `TagTypeBadges`, `mergePlannedRows`) | F.3 |
| the pure rule | `lib/applyTemplate.ts` (`templateFill`, `rememberFill`, `wasText`, `isCreateDefault`, `matchTemplateTags`); `runTemplateTagPlan` takes and returns `made` | F.4 |
| "Was" lines on the stock settings | `StockSettingsFields` and `MeasurementFields` take `was` | F.5 |
| tag, tag type and vendor forms | the shared hook `useNameTemplateFill` (`components/shared/TemplateSuggestions/`) | F.6 |
| the create name dialogs | `AddNameDialog` (`templateSuggestions={{ kind, names, onNamesChange }}`), `NewVendorDialog`; the callers create with `namesForCreate` (`lib/nameField.ts`) | F.7 |
| the item Info tab | `ItemForm`: `templateFill` and "Was" lines from `baseValues` | F.8 |
| Add Item, sections and fill | `NewItemDialog`: Item info, Stock Settings, Tags; `consumable` sent; phone layout | F.9 |
| Add Item, "new" badges | `NewItemDialog`: `displayPlan`, the note, the create order with `made` and a `running` ref | F.10 |
| the deletes | `ApplyTemplateDialog`, `ApplyItemTemplateDialog`, `CreateTemplateTagsDialog`, the row rule, 29 i18n keys | F.11 |
| E2E, a11y, three gap fixes | `catalog-names.spec.ts`, `a11y.spec.ts` (`scanTemplateFill`); `useNameTemplateFill.forget()` and the saved-map rule; Add Item waits for the tag lists | F.12 |

**Known gaps fixed in task F.12** (each with a test that went red without the fix):

| Gap | Fix |
|---|---|
| `TagInfoForm`: after a failed save the form put its saved baseline back, but the hook had already cleared its memory, so the "Was" line did not come back | the memory holds the saved map of the pick; the line shows only while the saved map still equals it |
| a form whose Save keeps the name (a tag type or parent change) kept the memory, so a name typed after that Save showed "Was: …" again | `useNameTemplateFill` returns `forget()`; `TagInfoForm` calls it after a Save that worked |
| Add Item: Create pressed while the tag lists were still loading left every template tag out of the item | while a pick has offered template tags and the lists load, Create (button, Create row, Enter) is off, and the Tags section says `items.addDialog.tagsLoading`, named by the button's `aria-describedby` |

**One new i18n key** beyond the plan's 16: `items.addDialog.tagsLoading` ("Loading the
tags. You can create the item when they are loaded." / 「正在載入標籤。載入後才能建立品項。」,
a TW draft, D23).

**T23** follows the recommended answer (keep the other language after editing the name). The
owner has not answered open question 1 yet.


## Tag menus in Add Item (B14)

Owner decision, 2026-12-04, after #486 merged: "Use dropdown menus for tags to reduce
dialog height." The owner picked **one dropdown per tag type**. This replaces the badges of
B3 **in Add Item only**. The item Tags tab keeps its badges (`TagTypeSection`).

```
── TAGS ─────────────────
Preservation [Refrigerated     ▾]
Category     [Drinks (new)     ▾]
Diet         [None             ▾]

New: Drinks (and its parent Food & Dining)
will be created when you press Create.

  menu open on Category:
  ☐ Snacks
  ☐ Food & Dining (new)
  ☑   Drinks (new)
```

| Part | Rule |
|---|---|
| one row per tag type | the type name, then a button. A new tag type (from a template, no id yet) gets a row too, with the "new" mark after its name |
| the button text | the chosen tags, in menu order, in app-language names, joined by `common.templateFill.nameSeparator`. A chosen "new" tag reads "Drinks (new)". Nothing chosen: "None". A long list is cut on screen (`truncate`); the full list stays in the accessible name |
| the button name | "Category: Drinks (new)" (`items.addDialog.tagMenu.label`). It holds the visible text (WCAG 2.5.3) |
| the menu | the type's tags in the same tree order and indent as the badges (`mergePlannedRows`), each a `DropdownMenuCheckboxItem`. A press toggles the tag and keeps the menu open. A "new" tag shows the visible mark "new", so its name is "Drinks new", and it names the Tags note in `aria-describedby` |
| what does not change | the selection state and its rules in `NewItemDialog` (T19, T20, T24, T25, T27, B13), the Tags note, the create order. Only the drawing changes |

Keyboard: Enter or Space opens the menu, the arrow keys move, Space toggles, Escape closes
the menu (not the dialog) and puts the focus back on the button. The menu fits a 390 px
screen and scrolls inside when it is long (`DropdownMenuContent` uses the available height).

### As built (B14)

| Part | Where |
|---|---|
| the row and its menu | `components/tag/TagTypeMenu/` (`TagTypeMenu`, `StoredTagTypeMenu`). Not named `TagTypeDropdown`: that name is the tag FILTER menu of `ItemFilters` and `AddShelfDialog` |
| the shared rows | `useTagTypeRows(tagTypeId, plannedRows)`, exported by `TagTypeSection`, so the badges and the menu draw the same rows |
| Add Item | `NewItemDialog` draws the menus in the Tags section; its state and rules did not change |
| i18n | 4 new keys under `items.addDialog.tagMenu`: `label` ("{{type}}: {{tags}}" / 「{{type}}：{{tags}}」), `none` ("None" / 「無」), `newSuffix` (" ({{mark}})" / 「（{{mark}}）」), `empty` ("This tag type has no tags yet." / 「這個標籤類型還沒有標籤。」). TW texts are drafts (D23) |
| a bug found on the way | `DropdownMenuCheckboxItem` (`components/ui/dropdown-menu.tsx`) did not pass `checked` on to Radix, so every checkbox item said `aria-checked="false"`, also in the tag, vendor and recipe filter menus. Fixed: it passes `checked` on |

The menu is modal (the Radix default). While it is open, the Add Item dialog behind it is
`aria-hidden`, so an axe scan of the open menu scans `[role="menu"]` alone.

## Later: the template reaches every item create from search (2026-12-04)

Until this date only the Pantry list's search **Create** opened Add Item, so only it could
use a template. Six other item searches created at once from the typed name. Since the
search Create design (`2026-12-04-search-create-add-item-design.md`, same folder) all seven
open Add Item, so a template pick fills the item on every one of them. The template logic is
not copied: the six pages mount the same `NewItemDialog` with a `context` prop.
