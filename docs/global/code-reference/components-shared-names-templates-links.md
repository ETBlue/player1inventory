# Shared components: names, templates, descriptions, links, and the ItemForm slots

> Full reference for part of `apps/web/src/components/CLAUDE.md`, which keeps only the rules and
> an index. Moved here word for word on 2026-12-14. **Keep it current:** when you change one of
> these components, update its entry here. "Above" and "below" may point to a sibling
> `components-*.md` file in this folder. Paths like `src/` mean `apps/web/src/`.

**`ItemForm`'s `submitSlot`** (`src/components/item/ItemForm/ItemForm.tsx`, since 2026-11-25) — where Save goes. Left out: Save is the last row of the form, full width (the component's own tests and stories). An element: Save is rendered into it with `createPortal`, as `<button type="submit" form={formId}>`, outside the `<form>`; the HTML `form` attribute links them. `null`: the element is not there yet, so no Save. `readOnly` shows no Save either way. The item page's Info and Stock tabs pass the top bar slot from `useItemLayout().saveSlot` (`LayoutInnerPages`' `toolbarEnd` in `routes/items/$id.tsx`). Story: `SaveInTopBar`. **jsdom's user-event does not follow the `form` attribute for Enter** (it looks for a submit button inside the form only), so Enter-to-submit through the slot is checked only in E2E.

**`ItemForm`'s `submitBlocked`** (since 2026-11-26) — `true` keeps Save off, with no spinner and no text of its own. It is one more term of `isSubmitDisabled`, so it turns off all three Saves at once: the in-form button, the one in `submitSlot`, and `canSave` of `onSaveControlChange` (the unsaved-changes dialog's Save). The item Info tab sets it until the recipes and the stock rows have loaded; see `routes/items/CLAUDE.md`, *Save waits for the recipes and the stock rows*. Story: `SubmitBlocked`, with a control that sets it back to `false`.

**`LocalizedNameField`** (`src/components/shared/LocalizedNameField/`, catalog names PR 5 task F.1; design decisions D3, D5, D17) — one name field for a catalog row (or a unit), in every name language. It holds no state: `value` is the whole map, and `onChange` gets the whole map back with only the edited language changed.

| Prop | What |
|---|---|
| `id` | the app-language input's id. Callers pass the old input id (`name`, `tag-name`, `tag-type-name`, `packageUnit`, …), so E2E selectors did not change. A fold input's id is `${id}-${lang}` |
| `label` | the visible label, already translated |
| `required` (default `true`) | required only when NO language has a name (D5). Unit fields pass `false` |
| `fold` (default `true`) | the closed **Other languages** fold (`<details>`), one input per other language. Create dialogs pass `false` (see the rule below) |
| `error`, `placeholder`, `suggestions`, `readOnly`, `disabled`, `autoFocus`, `inputClassName`, `onKeyDown`, `inputProps`, `ref` | `onKeyDown` gets no key pressed while an IME composes (since 2026-12-09), so a create dialog that saves on Enter needs no IME guard of its own. `placeholder` shows only when the other language has no name; the other name wins. `suggestions` is a slot under the app-language input (`UnitSuggestions`). `inputProps` and the ref reach the app-language input only (combobox attributes) |
| `description` (template fill form, task F.1) | a line right under the app-language input, before the error: a `<p id="${id}-was">` with `text-xs text-foreground-muted`, for "Was: milk". The input's `aria-describedby` names, in this order: the `inputProps` id, the description id, the error id (design section 9). Empty or left out: no line, no id |
| `proposals`, `onProposalPick` (catalog templates plan PR M2c) | the AI and template proposals of each EMPTY language of the stored row, by language (`useNameProposals`); `onProposalPick(lang, proposal)` tells the form which proposal was picked (`useNameProposalFills().onPick(field)`), so Save sends a picked AI suggestion through `applyNames`. Each input with proposals (the app-language input, or a fold input) gets a dropdown of them (`NameProposals`, below). Ignored when `readOnly` or `disabled`. A caller whose app-language input has a list of its own passes them to that hook instead (`useTemplateSuggestions`, `useUnitSuggestions`), which merges the app-language ones and hands the rest back |
| `foldOpen`, `onFoldOpenChange` (template fill form, task F.1) | a controlled fold: `foldOpen` sets `<details open>`, and `onFoldOpenChange(open)` is called from the element's `toggle` event (a summary click, or the caller's own change). Left out, the fold opens and closes on its own, as before. A caller uses it to open the fold after a template pick (decision T12) |

- **The app-language input** shows the name in the app language. When it is missing, the other name shows as a grey placeholder. The placeholder is not a value: it is not sent and it does not make the form dirty.
- **The fold summary** says `common.otherLanguages` ("Other languages", 其他語言) plus " · {other name}" when there is one (D3). The fold is closed by default. Each fold input's visible label is the language (`common.nameLanguages.en` / `.tw`: "English", 英文 / "Traditional Chinese", 繁體中文), and its accessible name says the field too (`common.nameInLanguage`: "Name (Traditional Chinese)", 「名稱（英文）」), because the item Info tab has three folds. **Query a name field exactly** in tests (`/^name$/i`, `getByLabel('Name', { exact: true })`): `/name/i` also matches the fold inputs.
- **The error** shows under the app-language input with the id `${id}-error`, and the input names it in `aria-describedby`.
- **The dirty check** of each form compares the whole map (`sameNames`), so an edit in the fold alone is unsaved too.
- **The `fold={false}` rule:** a create dialog shows the app-language input only, and the new row stores the typed text under the APP language. Every create path follows it (owner decision 2026-12-01): 17 paths when it was written. Since 2026-12-04 the 6 creates from a search row (the four Settings Items tabs, the pantry shelf view and the cart page) open Add Item (`NewItemDialog`, see below), so they follow the dialog's rule: the typed text under the app language, or the whole map after a template pick. Until PR 5 a create sent `name` only, and the write rule guessed the language from the text.
- **jsdom keeps a closed `<details>` child in the DOM and in the a11y tree.** Test the `open` attribute, not whether the fold input is present.
- Stories: TW app with both names, TW app with EN only (the placeholder), EN app, create mode (no fold), `WithWasLine` (a description line), `FoldOpenFromParent` (`foldOpen`). The smoke tests call `i18n.changeLanguage` themselves: a composed story gets no `globals.locale`.
- Users: `ItemForm` (name), `MeasurementFields` (measurement unit), `StockSettingsFields` (package unit), `NewItemDialog` (name: `fold={false}` until a template pick, then the fold, open), `AddNameDialog`, `TagInfoForm`, `VendorInfoForm`, `RecipeInfoForm`, `TagTypeInfoForm`, the shelf Info page, and the create dialogs (`NewVendorDialog`, `NewRecipeDialog`, `AddShelfDialog`, the Add Tag dialog through `TagInfoForm fold={false}`).

**`NameProposals`** (`src/components/shared/NameProposals/`, catalog templates plan PR M2c; owner clarification of #636, 2026-12-13) — the name proposals of an EMPTY language field, in a dropdown under it. The data is `useNameProposals` (`hooks/CLAUDE.md`, *Name suggestions*): the PENDING AI suggestion (cloud) and the template proposal, from `lib/nameProposals.ts`.

| Part | What |
|---|---|
| `NameProposalOption` | one option: the text (`textClassName`: `capitalize`, none for a vendor), its source ("AI: Bea", "AI" for a gone account, "Template", or "AI: Bea · Template" when both texts are the same; `missingNames.source.*`, `data-proposal-source`), and "New" (`common.nameProposals.newMark`, a `neutral-outline` badge) with `isNew` |
| `useProposalCombobox({ proposals, language, enabled, onPickProposal, textClassName?, search?, onKeyDown? })` | the shared `useSuggestionCombobox` with the proposals as rows. `search` adds the caller's own list below them (the template names, the unit table); with both, each part is a group with a heading (`common.nameProposals.label`, "Proposals for the {language} name", and the search list's label). With no proposals the rows are exactly the search list's, as before. `onPickProposal(text, proposal)` gets the proposal too. Returns `open`, `typed` (call on a typed change, not a pick), `inputProps`, `suggestions` (the list and the New cue), `hasNew` |

Rules: the list opens on focus and on a click (also on an input that has the focus already: an Info tab's `autoFocus`), on ArrowDown and while typing; not on the `autoFocus` of mount. A click or Enter on an option puts its text in that ONE language; nothing is saved until the page's own Save, which sends a picked AI suggestion through `applyNames` (`useNameProposalFills`). The field is never filled before a pick. The New mark: the first `typed()` remembers the AI suggestion there was (`suggestionKey`, `id:text`); a different one later is new, and the input names the cue (`common.nameProposals.newCue`) in `aria-describedby`; a pick of the AI option clears it. Users: `LocalizedNameField` (each input), `useTemplateSuggestions`, `useUnitSuggestions`. Stories `Ai`, `AiGoneAccount`, `Template`, `Both`, `NewAi`; the dropdown itself in `LocalizedNameField`'s `TwEmptyWithProposals`, `FoldInputWithProposal`, `ReadOnlyWithProposals`; tests `LocalizedNameField.proposals.test.tsx`, `routes/settings/household/nameProposals.cloud.test.tsx`.

**`TemplateSuggestions`** (`src/components/shared/TemplateSuggestions/`, catalog names PR 6 task P.2; design *Template suggestions*, D6, D16) — the template list under a catalog name field. `useTemplateSuggestions({ kind, value, onChange, onPick?, enabled?, onKeyDown? })` returns `{ onChange, inputProps, suggestions }` to spread on a `LocalizedNameField`. While the person types in the app-language input, the shared `SuggestionList` shows `suggest(kind, text)` (`lib/templateSuggestions.ts`; the item and store rows only once the template has loaded, `useTemplate()` in `lib/templateLoader.ts`, since catalog templates plan PR T1a): the template rows of the SAME kind (`item`, `tag`, `tagType`, `vendor`) whose names contain the text in any language, each `suggestionText` ("牛奶 · Milk"; one name when both are the same, "LOPIA"). The listbox is named `common.templateSuggestions` ("Suggested names", 建議用詞).

- **The hook does not change the field.** It calls `onPick(entry)` and closes the list; the caller decides what a pick does. Since the template fill form (tasks F.6 to F.8) the callers fill the form at once: no apply dialog. `NewItemDialog` fills its sections the same way since task F.9. Task F.11 deleted the dialogs.
- **`useNameTemplateFill({ names, setNames, saved, createForm })`** (same folder, template fill form task F.6; design T1, T4, T5, T6, T12) is the pick of a NAME field. Pass its `onPick` to `useTemplateSuggestions`, and its `description`, `foldOpen` and `onFoldOpenChange` to `LocalizedNameField`. A pick sets the whole map to the template's names (T6) and opens the fold when the other names differ from what it held (T12). `picked` turns true at the first pick: a create form passes `fold={fold || picked}`, so the fold turns on. `description` is "Was: …" (`common.templateFill.was`, `wasText`) with the SAVED map (T1), only after a pick, only when the saved map is not empty and differs from the map now (T4); a second pick keeps it (T5); `createForm` never shows it (T2). The memory holds the saved map of the pick, and the line shows only while `saved` still equals it: a Save that changed the name hides it, and a failed save that puts the old saved map back shows it again. `forget()` ends the fill; `TagInfoForm` calls it after a Save that worked, because its Save can keep the name (a type or parent change), and a name typed after that Save must show no line (fixed in task F.12; before, the memory cleared only when `saved` changed, so both cases were wrong). The fold is controlled from the first render (closed).
- **No `onPick`, no list** (no combobox role either), and `enabled: false` turns it off on a read-only field. A caller passes `onPick` only for `usePermissions().canEditCatalog`, so a household `member` never gets it.
- A caller with its own Enter action (a create dialog) passes it as `onKeyDown`, not to `LocalizedNameField`: `inputProps.onKeyDown` replaces the field's own prop. Enter on a highlighted row picks it and does not reach the caller.
- **Which fields** (design *Which name fields get it*): `ItemForm` name (prop `templateSuggestions`, the item Info tab passes `canEditCatalog`; the Stock tab does not), `TagInfoForm`, `TagTypeInfoForm`, `VendorInfoForm`, `EditTagTypeDialog`, `NewVendorDialog` (each a `templateSuggestions` boolean prop, default `false`), and `AddNameDialog` (`templateSuggestions={{ kind, names, onNamesChange }}`; the item Tags tab for New Tag and New Tag Type, the item Vendors tab for New Vendor; since template fill form task F.7 a pick sets the app-language text through `onNameChange` and the whole map through `onNamesChange`, and the caller creates with `namesForCreate(name, language, names)`, `lib/nameField.ts`). Not recipes, shelves, locations or search boxes (D16).
- **`NewItemDialog` does not use this hook.** Its name field already has its own inline list (the matching items, then **Create**), so item templates join THAT list in a `role="group"` named "Suggested names", after the Create row, and only when the Create row shows (it needs `canEditCatalog` and a name no item has). A template with a name of an item the household already has is left out. So its keys never go to two lists at once (the package unit list has its own field). A pick fills the Add Item form (template fill form task F.9, see `NewItemDialog` below) and does not create the item.
- **A manager's name input is a combobox now**, so tests query it as `getByRole('combobox', { name: /^name$/i })`; a member's read-only input stays a `textbox`.
- Stories `ItemMilk`, `TaiwaneseTag`, `VendorSameName`, `ReadOnly`; tests `TemplateSuggestions.test.tsx`, `AddNameDialog.templates.test.tsx`, `NewItemDialog.templates.test.tsx` and, on the real pages, `routes/templateSuggestions.fields.test.tsx`.

**A template fills the form** (template fill form, design
`docs/features/items/2026-12-04-template-fill-form-design.md`; plan
`docs/features/items/2026-12-04-template-fill-form-plan.md`). A pick from a template list sets
the form's fields at once, as unsaved changes. There is no dialog. Where it is done:

| Form | How |
|---|---|
| tag, tag type and vendor pages, and their create dialogs | `useNameTemplateFill` (see `TemplateSuggestions` above) |
| `AddNameDialog`, `NewVendorDialog` | the same hook; a pick turns the fold on and opens it (T12), and the dialog keeps the whole map (T23) |
| the item Info tab (`ItemForm`) | `templateFill`, with a "Was: …" line under each changed field (see `routes/items/CLAUDE.md`) |
| Add Item (`NewItemDialog`) | the three sections, "new" tags in the tag menus and the create order (see `NewItemDialog` below) |

The pure rule is `lib/applyTemplate.ts` (`templateFill`, `rememberFill`, `wasText`,
`isCreateDefault`, `matchTemplateTags`); the tag creates are `lib/templateTagCreate.ts`.
**`ApplyTemplateDialog`, `ApplyItemTemplateDialog` and `CreateTemplateTagsDialog` were
deleted in task F.11**, with the old row rule (`templateRows`, `applyChoices`, the D26 link)
and their 29 i18n keys (`common.templateApply.*`, `common.templateTags.*`,
`items.addDialog.packageUnitLabel`, `items.addDialog.packageUnitPlaceholder`). Catalog
names PR 6 built them (design `docs/features/items/2026-11-28-catalog-name-i18n-design.md`,
*The apply dialog*); read the git history for how they worked.


**`DescriptionField`** (`src/components/shared/DescriptionField/`, notes plan PR 6; design
`docs/global/notes/2026-12-07-notes-design.md`, D6, 10.5, 10.7) — the Description of a
household, location or catalog row. Props: `id`, `value`, `onChange`, `readOnly?`,
`readOnlyHint?` (default `true`: under a read-only field the line `common.descriptionReadOnly`;
pages with their own read-only note pass `false`), `onValidityChange?`, `className?`. A visible
`<label>` "Description" (`common.description`), the placeholder `common.descriptionPlaceholder`,
the counter `common.textCount` ("{n} / 1000", `aria-live="polite"` only from 900), and over 1000
the error `common.textTooLong` (`aria-invalid`, named in `aria-describedby`). The length is the
CLEANED text in code points (`descriptionLength`, the server's `cleanText` rule);
`descriptionTooLong(text)` is the page's Save rule. It holds no state. No `capitalize`.
Ctrl+Enter or ⌘+Enter (not while read only, not from an IME) submits the `<form>` around it
through `submitFormLikeEnter`, so a disabled Save means nothing happens; `onSubmitShortcut?`
replaces that for a field outside the form (the location page passes its `save`). It has
`aria-keyshortcuts` while editable (since 2026-12-10). Stories
`Empty`, `WithText`, `NearTheLimit`, `TooLong`, `ReadOnly`; tests `DescriptionField.test.tsx`.

**`LinksField`** (`src/components/shared/LinksField/`, catalog templates plan PR L2; design
`docs/global/catalog-templates/2026-12-10-catalog-templates-design.md`, 5.1) — the links of
an item or a vendor. Props: `id` (the legend's id), `entity` (`'item' | 'vendor'`), `value`
(`Link[]`), `onChange`, `readOnly?`, `className?`. It holds no state; the rules are pure
functions in `lib/linkField.ts` (`linkRowError`, `linksHaveError`, `isOtherLink`,
`sameLinks`, which compares the cleaned title since plan PR L2c, `linksForSave`,
`linkTitleError`, `linkTitleLength`, and since plan PR L2d `CUSTOM_LINK_KIND`,
`isCustomLink`, `linkKindChoice`, `withLinkKind`).

| Part | What |
|---|---|
| the field | a `<fieldset>` with the legend "Links" (連結). No row: "No links yet." |
| a link | exactly two rows (since plan PR L2b, 2026-12-11; one row with the Open link under it before; since plan PR L2d, 2026-12-12, the title is in row 1 too), `data-link-row`, each row `data-link-line="title"` / `"url"`. A thin line (`LinkSeparator`, `h-px bg-accessory-default`, `aria-hidden`, `data-link-separator`) separates two links, in edit and read-only mode (owner review of #620) |
| row labels (edit mode, owner review of #620) | each row starts with a visible label in a `w-10` column (`RowLabel`): **Title** (`links.rowTitle`, 標題) and **URL** (`links.rowUrl`, 網址). Each is a real `<label htmlFor>`: the visible word is `aria-hidden`, and a `sr-only` text gives the full name, so the names are "Title of link {n}" (`links.titleOf`, the dropdown) and "URL of link {n}" (`links.urlOf`, the address); the visible word is in the name (WCAG 2.5.3). The title's error and counter line starts under the controls (`pl-12`) |
| edit row 1 ("Title") | the kind dropdown (`data-link-kind`), the title input of a Custom link, and **Remove link {n}** on the right: `destructive-ghost`, `Trash2` (design guide *Components › Button*, *Delete or close*; it was `X`) |
| edit row 2 ("URL") | the address (`textbox` "URL of link {n}", `type="url"`, placeholder `https://`), and on the right an icon link "Open {name} in a new tab" (`links.open`; `Button asChild`, `ExternalLink`, `target="_blank"`, `rel="noopener noreferrer"`; the name is the title of a Custom link, else `linkLabel`: the source for an item, the host for a vendor). The icon shows only while the address is valid with no error; otherwise an empty `h-8 w-8` slot keeps the address the same width |
| the kind dropdown | (since plan PR L2d for items; since L2b for vendors) a `components/ui/select` combobox named "Kind of link {n}", `w-auto min-w-28 gap-2`. Options: `LINK_KINDS[entity]`, then **Custom** (`links.kinds.custom`, 自訂). Item: the source names (`linkLabel({ url: '', kind })`, a proper name in every language) and "Other site" (`links.kinds.other`, 其他網站). Vendor: Website, Online shop, Store list; a new row starts as Website. The value is `linkKindChoice(link, entity)`: Custom when the link has a title; else the stored kind; else, for an item, the kind read from the host; else `''`, which shows the placeholder "New link" (`links.newLink`, 新連結). A pick goes through `withLinkKind`: Custom keeps the stored kind and sets `title: ''`; any kind removes the title; an item pick equal to the host kind stores NO kind, so the link keeps following its address. Until plan PR L2b vendors had a group of three buttons; the owner changed it because a stray tap changed the kind and nobody saw it. Tests pick with a click on the combobox, then on the `option` |
| Custom (plan PR L2d) | a link with a title (`isCustomLink`); nothing named "custom" is stored. Picking Custom shows a one-line `textbox` "Custom title of link {n}" (`links.customTitleOf`, placeholder `links.titlePlaceholder`, "Type a title" / 輸入標題) in row 1, after the dropdown, and moves the focus to it (`SelectContent`'s `onCloseAutoFocus`). Blank: `links.error.titleMissing` ("Type a title, or pick another kind.") and Save off. The counter `links.titleCount` ("{n} / 100", `aria-live="polite"`) shows from 80; over 100 `links.error.titleTooLong`. Both lines sit under row 1 only while they show. The Open icon link is named by the title ("Open Whole milk, per 100 g in a new tab"; white space folded to one space). A stored known kind WITH a title (L1b, L2c) shows as Custom and keeps its kind on a save that does not touch it |
| errors | under the address: "Enter a full address that starts with https://" or "This address is already in the list." (`aria-invalid`). The page turns its Save off |
| Other links | a link whose kind this app does not know (`isOtherLink`; a vendor link with no kind too) is not an editable row: it is listed under "Other links" with a line that says it is kept. Two rows like the others: its title, else the stored kind, as text, and Remove (trash icon); then the address as a real link (`LinkAddress`, as in read-only mode). Its place in the list is kept on save |
| Add link | `neutral-outline`; off at 10 links with "At most 10 links." It focuses the new address; after a Remove the focus goes to Add link |
| title (history) | plan PR L2c (2026-12-11) showed a title ABOVE row 1, opened by an **Add title** button. Plan PR L2d (2026-12-12) removed both: the title is Custom's input in row 1. The keys `links.addTitle` and `links.addTitleTo` are gone. The length rule is unchanged: `linkTitleLength` (cleaned, code points); a stored line break stays until the person edits the field (an `<input>` shows none) |
| read only | no row labels. Row 1 is text: the title of a Custom link (`LinkTitleText`, `data-link-title`, `whitespace-pre-wrap`), else the kind's name (a vendor kind translated, an item's `linkLabel`). Row 2 is the address as a real link (`LinkAddress`, `data-link-address`; since the owner review of #620, a `readOnly` text box before): `<a href target="_blank" rel="noopener noreferrer">` with the address as its text, `break-all` (a long address wraps, no sideways scroll at 390 px), `underline`, an inline `ExternalLink` icon (`aria-hidden`) and a `sr-only` "(opens in a new tab)" (`links.opensNewTab`, （在新分頁開啟）), so its name is "{url} (opens in a new tab)". Row 1's text is its `aria-describedby`. There is no separate Open icon button: the address is the link. An address that is not `https://` (hand-edited data) is plain text. No dropdown, no Remove, no Add link |

Enter in an address submits the form around it. Used by `ItemForm` (the Info section) and
`VendorInfoForm`. Stories `ItemEmpty`, `ItemTwoLinks`, `ItemCustomTitle`, `TitleNearLimit`,
`ItemWithErrors`, `VendorCustomBlank`, `VendorThreeKinds`, `VendorOtherLinks`, `ReadOnly`
(with a Custom link); tests
`LinksField.test.tsx`, `lib/linkField.test.ts`.

**`LinkList`** (`src/components/shared/LinkList/`, notes descriptions PR B, task B.1; design
`docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`, P3) — a short
read-only list of links. Props: `links`, `name` (names the list: `notes.about.linksOf`,
"Links of {name}"), `entity?` (`vendor`, the default: the label is the vendor kind;
`item`: the source), `className?`. A `<ul>`; each `<li>` is the custom title (else the kind,
else "Other site" for a kind this app does not know) and the address. Nothing for an empty
list. The same file exports **`LinkAddress`** (it was a private function of `LinksField`
until PR B): an `https://` address is an `<a target="_blank" rel="noopener noreferrer">`
with an `ExternalLink` icon and a `sr-only` "(opens in a new tab)"; anything else is plain
text. `LinksField` (read only and its Other links) and `LinkList` both use it, so a link
opens the same way everywhere. Used by `NoteAbout`. Stories `VendorLinks`,
`OtherAndPlainText`, `LongAddress`; tests `LinkList.test.tsx`.

**`DescriptionLine`** (`src/components/shared/DescriptionLine/`, notes plan PR 6, D7) — the muted
second line of a Settings list row: `text-sm text-foreground-muted truncate normal-case`, one
line, line breaks shown as spaces, `data-description-line`. Renders nothing for an empty text,
so a row with no description has no empty line. Used by `LocationList` (row and drag overlay),
`VendorCard`, `RecipeCard`, the Settings shelf rows, the tag type card in Settings › Tags and
`ItemCard` with `showDescription` (the four Settings Items tabs only). Stories `Short`,
`LongWithLineBreak`, `NoDescription`; the lists are tested in
`routes/settings/household/descriptionLines.test.tsx`, with the Pantry list as the negative control.
