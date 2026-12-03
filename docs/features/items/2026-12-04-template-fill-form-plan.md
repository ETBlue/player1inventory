# Plan: a template fills the form

Date: 2026-12-04. Design: [`2026-12-04-template-fill-form-design.md`](2026-12-04-template-fill-form-design.md)
(decisions B1–B13, T1–T27). Brainstorming:
[`2026-12-04-brainstorming-template-fill-form.md`](2026-12-04-brainstorming-template-fill-form.md).

**Goal.** A template pick fills the form. Add Item gets three sections (Item info, Stock
Settings, Tags), with "new" badges for template tags the household lacks. The item Info
tab and the tag, tag type and vendor forms fill directly and show "Was: …" under each
changed field. The three dialogs `ApplyTemplateDialog`, `ApplyItemTemplateDialog` and
`CreateTemplateTagsDialog` are deleted.

| | |
|---|---|
| PR | ONE, web only. No server change, no schema change, no migration, no Dexie version |
| Branch | `feature/template-fill-form` (worktree `.worktrees/feature-template-fill-form`) |
| Base | `origin/develop` at `43ac536b`; the design commit is `8334b628` |
| Into | `develop`. Any release: it needs no server change |
| Tasks | F.1 to F.12, in this order. Each ends green and committed |

**Read the design first**, especially T1–T5 (which old value), T9 (what a template sets),
T12 and T23 (the fold), T16, T17, T19, T20, T25 (the tag create flow), T21 (the phone
layout). Open question 1 of the design (T23) is not answered yet; the plan follows the
recommended answer. If the owner answers "drop", only task F.6 changes (see there).

## What the owner sees

| Where | Before | After this PR (merged AND deployed) |
|---|---|---|
| Pantry › Add Item, nothing typed | a name field | the name field, then **Stock Settings** (Consumable, Package Unit, Amount per Consume; Track in measurement, Measurement Unit, Amount per Package) and **Tags** (each tag type with toggle badges). All empty or default |
| Pantry › Add Item › pick "Milk" | the apply dialog with checkboxes, then maybe "Create tags from the template?" | no dialog. Name, both languages (fold opens), units, 936, 250 mL fill. Template tags turn on. A missing tag shows as a selected badge marked **new** under its type (a new type as a new heading). A note lists what Create adds |
| Pantry › Add Item › Create | creates the item; a failed tag create gave the item fewer tags | creates the new tag types and tags, then the item. A failed tag create stops before the item; the dialog keeps every value; Create again makes only what is missing |
| Phone, Add Item | short dialog | the body scrolls; Cancel and Create stay at the bottom |
| Item › Info tab › pick a template | the apply dialog, "current → template" rows | the fields fill as unsaved changes; "Was: milk", "Was: 1 pack" under the changed fields; Save as today (the converted amounts dialog when the tracked unit changed) |
| Tag, tag type and vendor pages | the apply dialog (names only) | the name fills; "Was: …" under it |
| New Tag, New Tag Type, New Vendor, Add Tag dialogs | the apply dialog | the name fills and the Other languages fold opens with the other name |
| Household `member` | no template list | unchanged |

## i18n keys

Every TW text is a draft until the owner checks it on the screen (D23). In TW a vendor is
供應商 (not used by these keys).

**Added (16 leaf keys):**

| Key | EN | TW (draft) | Task |
|---|---|---|---|
| `common.templateFill.was` | `Was: {{value}}` | `原本：{{value}}` | F.4 |
| `common.templateFill.newTag` | `new` | `新` | F.3 |
| `common.templateFill.nameSeparator` | `, ` | `、` | F.10 |
| `items.addDialog.infoHeading` | `Item info` | `品項資訊` | F.9 |
| `items.addDialog.tagsHeading` | `Tags` | `標籤` | F.9 |
| `items.addDialog.tagsLoadFailed` | `The tags could not be loaded, so none are offered.` | `無法載入標籤，所以不提供標籤。` | F.9 |
| `items.addDialog.newRowsNote` | `When you press Create, these are added to the household too:` | `按下「建立」時，也會在家庭中新增：` | F.10 |
| `items.addDialog.newTags_one` / `_other` | `Tag: {{names}}` / `Tags: {{names}}` | `標籤：{{names}}` (both) | F.10 |
| `items.addDialog.newParentTags_one` / `_other` | `Parent tag: {{names}}` / `Parent tags: {{names}}` | `上層標籤：{{names}}` (both) | F.10 |
| `items.addDialog.newTagTypes_one` / `_other` | `Tag type: {{names}}` / `Tag types: {{names}}` | `標籤類型：{{names}}` (both) | F.10 |
| `items.addDialog.tagsCreateFailed` | `Some tags could not be created, so the item was not created. Press Create to try again.` | `有些標籤無法建立，所以品項也未建立。請再按一次「建立」。` | F.10 |

**Removed (29 leaf keys), all in task F.11:** `common.templateApply.*` (18: `title`,
`description`, `namesHeading`, `tagsHeading`, `unitsLabel`, `empty`, `change`, `line`,
`alreadySet`, `alreadyAdded`, `missingTag`, `tagsLoadFailed`, `linkedNote`,
`unitsLinkedNote`, `apply`, `appliedSummary`, `listSeparator`, `nameSeparator`),
`common.templateTags.*` (9: `title`, `description`, `tagsHeading`, `alsoHeading`,
`parentTag`, `tagType`, `confirm`, `cancel`, `createFailed`),
`items.addDialog.packageUnitLabel` and `items.addDialog.packageUnitPlaceholder` (task F.9
stops using them; F.11 deletes them). Before deleting, check each key has no user left:
`git grep -n "templateApply\.\|templateTags\.\|packageUnitLabel\|packageUnitPlaceholder" -- apps/web/src e2e`.

**Reused:** `items.form.stockSettingsHeading`, `items.form.*` labels and hints,
`items.form.advancedStockSettingsHeading` (Info tab only), `common.templateSuggestions`,
`common.otherLanguages`.

## Tests that change or are deleted

Checked against the code on 2026-12-04 (`git grep` for the dialogs, the rule and the keys).

| File | Change | Task |
|---|---|---|
| `components/item/ApplyTemplateDialog/` (`ApplyTemplateDialog.test.tsx`, `ApplyItemTemplateDialog.test.tsx`, `ApplyTemplateDialog.stories.tsx`, `.stories.test.tsx`, 2 components, `index.ts`) | deleted | F.11 |
| `components/item/CreateTemplateTagsDialog/` (component, stories, smoke test, `index.ts`) | deleted | F.11 |
| `lib/applyTemplate.test.ts` (38 tests) | new tests for `templateFill`, `wasText`, `isCreateDefault`, `rememberFill` (F.4); the row, choice and D26 tests deleted with their functions (F.11); `matchTemplateTags` tests kept | F.4, F.11 |
| `lib/templateTagCreate.test.ts` (12 tests) | + a run with `made` skips those rows; + a failure returns what it made | F.4 |
| `components/shared/LocalizedNameField/LocalizedNameField.test.tsx`, stories | + `description`, + `foldOpen` | F.1 |
| new: `components/item/MeasurementFields/` test, stories, smoke test | — | F.2 |
| new: `components/tag/TagTypeSection/` test, stories, smoke test | — | F.3 |
| `routes/items/$id/tags.test.tsx` and its stories | must stay green unchanged (the move is a refactor) | F.3 |
| `components/item/StockSettingsFields/StockSettingsFields.test.tsx`, stories | + `was` | F.5 |
| `components/tag/TagInfoForm`, `TagTypeInfoForm`, `components/vendor/VendorInfoForm` tests | + fill and "Was" | F.6 |
| `routes/templateSuggestions.fields.test.tsx` (18 tests) | the P.2 test "a pick keeps the name" becomes "a pick fills the name"; the P.3 block (7 tests) rewritten without the dialog, "Was" checked on the edit pages | F.6, F.7, F.8 |
| `components/shared/AddNameDialog/AddNameDialog.templates.test.tsx` | the apply dialog tests (pick opens dialog, Apply, Cancel, focus after Escape) rewritten: a pick fills and opens the fold (T12); T23 | F.7 |
| `components/vendor/NewVendorDialog/NewVendorDialog.templates.test.tsx` | the same | F.7 |
| `components/item/ItemForm/ItemForm.templates.test.tsx` ("ItemForm apply dialog", 4 tests) | rewritten: a pick fills; "Was" per T1, T4, T5, B8; non-consumable (T9) | F.8 |
| `components/item/NewItemDialog/NewItemDialog.templates.test.tsx` (15 tests) | the P.2 block mostly kept ("a pick does not change the name" becomes "a pick fills the form"); the P.3 block rewritten in F.9; the P.4 block rewritten in F.10 | F.9, F.10 |
| `components/item/NewItemDialog/NewItemDialog.test.tsx`, `.cloud.test.tsx`, `.readOnly.test.tsx`, stories, smoke test | the sections, `consumable` sent on create, T21 classes, T14 | F.9 |
| `components/catalogNames.create.test.tsx` | the package unit label `items.addDialog.packageUnitLabel` becomes `items.form.packageUnit.label` | F.9 |
| `lib/catalogNameReads.guard.test.ts` | `NewItemDialog.tsx` counts measured again (F.9, F.10); a `MeasurementFields.tsx` entry if its `ids.measurementUnit` counts as a unit read (F.2); the `ApplyTemplateDialog.tsx` entry removed (F.11: the guard fails on an entry whose file is gone) | F.2, F.9, F.11 |
| `i18n/locales/locales.test.ts` | no edit; it checks EN/TW key parity on every key change | all |
| `e2e/tests/catalog-names.spec.ts` | *user can apply a template to a new item*, *user can create missing template tags*, the two cloud axe scans: rewritten; *user can type a package unit in the Add item dialog and press Create*: label `'Package unit'` → `'Package Unit'` | F.9 (label), F.12 |
| `e2e/tests/a11y.spec.ts` | `scanTemplateDialogs` (and its 2 callers) scans the filled Add Item and the Info tab with "Was" lines | F.12 |

## Every task

- Work only in the worktree. Absolute paths or `cd` into it in every Bash call.
- **Measure your own baseline first** (`pnpm test` on the unmodified tree). Do not quote a
  count from any doc, this plan included.
- TDD: write the failing test, see it RED for the reason you expect, write the code, see it
  green.
- Run each mutation check named in the task: copy the green file aside first
  (`cp file /tmp/green-<name>`), break the named line, run the named test, see it RED,
  restore from the copy, see it green. Never `git checkout -- <file>` with uncommitted work.
- Stories: every new component gets a `.stories.tsx` and a `.stories.test.tsx`
  (`composeStories`); a smoke test asserts a real element (role, text, a field value),
  never `container.firstChild`. No exported fixture in a story file. A story renders the
  component, never its own markup.
- Gate at the end of each task (root `CLAUDE.md`, *Verification Gate*): root `pnpm lint`,
  root `pnpm build 2>&1 | tee /tmp/p1i-build.log`, `(cd apps/web && pnpm build-storybook)`,
  root `pnpm check`, the `TS6385` grep, root `pnpm test`. Do not run the suite while a build
  or E2E runs.
- E2E: only the spec files the task names, by path, one project at a time, e.g.
  `pnpm test:e2e --project=local e2e/tests/catalog-names.spec.ts`. Never `--grep`. Check the
  four ports are free first (`e2e/CLAUDE.md`). Copy `test-results/` aside before a re-run.
  The full `pnpm test:e2e:all` is task F.12's last step, run by the main session.
- Commit by path, scope in the message, plain English, body lines ≤100 characters, ending
  `Co-Authored-By: …`. Then `git show <sha> -- <file>` to check the commit holds your change
  (`lint-staged` rewrites staged files).
- Report in the shape of root `CLAUDE.md`, *Pull Requests and Agent Reports*, with *What
  the plan got wrong*.

---

## F.1 `LocalizedNameField`: a description line and a controlled fold

**Goal.** Two optional props, no behaviour change for today's callers.

**Files.** `apps/web/src/components/shared/LocalizedNameField/LocalizedNameField.tsx`,
`.test.tsx`, `.stories.tsx`, `.stories.test.tsx`.

**Steps.**

1. Failing tests in `LocalizedNameField.test.tsx`:
   - `shows the description under the input and names it in aria-describedby` —
     `description="Was: milk"`: a `<p id="name-was">` with the text; the input's
     `aria-describedby` is `name-was`.
   - `names the description before the error` — with `error` too:
     `aria-describedby` is `"name-was name-error"` (order matters, design section 9).
   - `keeps inputProps aria-describedby first` — `inputProps={{ 'aria-describedby': 'hint' }}`
     plus a description: `"hint name-was"`.
   - `opens the fold when foldOpen turns true` — rerender with `foldOpen` false then true:
     the `<details>` has `open`.
   - `tells the caller when the person toggles the fold` — `onFoldOpenChange` called with
     `true` on a summary click.
   - `works as today with no foldOpen` — a summary click opens it (uncontrolled).
2. Code: render `description` in `<p id={`${id}-was`} className="text-xs text-foreground-muted">`
   under the input, before the error. Join the ids: `inputProps['aria-describedby']`, the
   was id, the error id. `foldOpen` → `<details open={foldOpen} onToggle=…>`; with
   `foldOpen` undefined the element stays uncontrolled.
3. Stories: `WithWasLine`, `FoldOpenFromParent`. Smoke tests read the line's text and the
   `open` attribute.

**Mutation checks.** Put the description id after the error id → *names the description
before the error* RED. Drop `open={foldOpen}` → *opens the fold when foldOpen turns true* RED.

**E2E touched.** None (no caller passes the props yet).

**Docs.** `apps/web/src/components/CLAUDE.md`, the `LocalizedNameField` section: the two props.

**Commit.** `feat(names): add a description line and a controlled fold to LocalizedNameField`

## F.2 Extract `MeasurementFields` from `ItemForm` (no behaviour change)

**Goal.** The Track in measurement switch, Measurement Unit and Amount per Package become
one stateless component, used by `ItemForm`. Expiration stays in `ItemForm`.

**Files.** New `apps/web/src/components/item/MeasurementFields/` (`MeasurementFields.tsx`,
`index.ts`, `.test.tsx`, `.stories.tsx`, `.stories.test.tsx`). Change
`components/item/ItemForm/ItemForm.tsx` (the JSX after the *Advanced Stock Settings*
heading, from the `Switch id="targetUnit"` to the end of the Amount per Package `div`).

**Props** (design section 5): `ids: { targetUnit, measurementUnit, amountPerPackage }`,
`targetUnit`, `onTargetUnitChange(checked)`, `measurementUnitNames`,
`onMeasurementUnitNamesChange`, `amountPerPackage` (text), `onAmountPerPackageChange`,
`measurementUnitError`, `amountPerPackageError`, `readOnly`. The component calls
`useUnitSuggestions` itself, like `StockSettingsFields`. (`was` comes in F.5.)

**Steps.**

1. Failing tests in `MeasurementFields.test.tsx` (the component does not exist yet):
   - `user can turn Track in measurement on` — the switch calls `onTargetUnitChange(true)`.
   - `the unit and amount fields are disabled while tracked in packages`.
   - `shows the errors only while tracked in a measurement unit`.
   - `user can pick a measurement unit from the list` — "m" typed, pick `mL · 毫升`:
     `onMeasurementUnitNamesChange({ en: 'mL', tw: '毫升' })`.
   - `the label shows the unit` — "Amount per Package (mL)".
2. Move the JSX. `ItemForm` passes `ids={{ targetUnit: 'targetUnit', measurementUnit:
   'measurementUnit', amountPerPackage: 'amountPerPackage' }}`, so `#measurementUnit` and
   `#amountPerPackage` (read by E2E) do not change. `ItemForm` keeps
   `handleTargetUnitChange` and passes it.
3. `ItemForm.test.tsx`, `ItemForm.stories.test.tsx` and
   `routes/templateSuggestions.fields.test.tsx` must pass unchanged.
4. Stories: `Packages`, `Measurement`, `MeasurementWithErrors`, `ReadOnly`.
5. If `catalogNameReads.guard.test.ts` fails on the new file (an `ids.measurementUnit`
   read), add an entry with the reason "the element id, not a unit value", like
   `StockSettingsFields.tsx`. Measure; do not guess.

**Mutation checks.** In `MeasurementFields`, drop `disabled={targetUnit !== 'measurement'}`
on the amount input → *the unit and amount fields are disabled while tracked in packages*
RED.

**E2E touched (run, local project):** `e2e/tests/catalog-names.spec.ts`,
`e2e/tests/consumable-items.spec.ts`, `e2e/tests/item-management.spec.ts` (they read
`#measurementUnit` and `#amountPerPackage`).

**Docs.** `components/CLAUDE.md`: a `MeasurementFields` section next to `StockSettingsFields`.

**Commit.** `refactor(items): extract MeasurementFields from ItemForm`

## F.3 Move `TagTypeSection` into a shared component, with "new" rows

**Goal.** The private `TagTypeSection` of `routes/items/$id/tags.tsx` becomes
`components/tag/TagTypeSection/` with two exports. The Tags tab behaves exactly as today.
The new props (`plannedRows`, `isNew`, heading level, `describedBy`) are ready for F.10.

**Files.** New `apps/web/src/components/tag/TagTypeSection/` (`TagTypeSection.tsx`,
`index.ts`, `.test.tsx`, `.stories.tsx`, `.stories.test.tsx`). Change
`routes/items/$id/tags.tsx` (delete the private function, import the shared one).
`en.json`/`tw.json`: `common.templateFill.newTag`.

**API** (design section 5):

- `TagTypeBadges({ heading: { names, color, isNew? }, headingLevel?: 2 | 3, rows: { id,
  names, depth, isNew? }[], shownIds, onToggle, onAddTag?, readOnly?, saving?,
  describedBy? })` — draws the given rows. A row with `isNew` shows the visible text
  `common.templateFill.newTag` inside the badge (so its name is "Vegetarian new") and gets
  `aria-describedby={describedBy}`. A heading with `isNew` shows the same mark.
- `TagTypeSection({ tagType, plannedRows?, …the rest })` — reads `useTagsWithDepth(tagType.id)`,
  merges `plannedRows` (each placed after its parent; a row whose parent is planned too goes
  after that planned row; depth = parent depth + 1), then draws `TagTypeBadges`.
  `headingLevel` defaults to 2 (the Tags tab).

**Steps.**

1. Failing tests in `TagTypeSection.test.tsx`:
   - `user can toggle a tag badge` (Enter and Space too).
   - `a read-only badge is aria-disabled and not in the Tab order`.
   - `places a planned row after its parent, one level deeper`.
   - `a new badge says "new" in its name` — `getByRole('button', { name: 'Vegetarian new' })`.
   - `a new badge names the note in aria-describedby`.
   - `a new tag type heading shows the mark` — `getByRole('heading', { level: 3, name: /Diet new/ })`.
   - `shows no New Tag button without onAddTag`.
2. Move the code; keep the classes (the `-mb-1` on New Tag, the connector lines).
3. `routes/items/$id/tags.test.tsx`, `tags.stories.test.tsx` and
   `e2e`-facing markup must stay the same. Run them unchanged.
4. Stories: `Default`, `WithSelection`, `WithPlannedRows`, `NewTagType`, `ReadOnly`.

**Mutation checks.** Drop the `isNew` text → *a new badge says "new" in its name* RED.
Put planned rows at the end instead of after the parent → *places a planned row after its
parent* RED.

**E2E touched (run, local):** `e2e/tests/item-relations-save.spec.ts`,
`e2e/tests/settings/tags.spec.ts`, `e2e/tests/a11y.spec.ts` (the item Tags tab scans).

**Docs.** `components/CLAUDE.md`: `TagTypeSection` section. `routes/items/CLAUDE.md`: the
Tags tab uses the shared component.

**Commit.** `refactor(tags): share TagTypeSection between the item Tags tab and Add Item`

## F.4 The pure rule: `templateFill`, `wasText`, `rememberFill`, and `made` for the tag run

**Goal.** Pure functions, no UI. The old functions of `lib/applyTemplate.ts` stay until F.11
(the dialogs still use them).

**Files.** `apps/web/src/lib/applyTemplate.ts` (+ `.test.ts`),
`lib/templateTagCreate.ts` (+ `.test.ts`). `en.json`/`tw.json`: `common.templateFill.was`.

**API.**

```ts
// What a template sets (T9). Names always; units only when the template has them;
// consumeAmount and targetUnit only for a consumable item. Never `consumable`.
export interface TemplateFill {
  names: Required<LocalizedNames>
  packageUnitNames?: Required<LocalizedNames>
  measurementUnitNames?: Required<LocalizedNames>
  amountPerPackage?: number
  consumeAmount?: number
  targetUnit?: 'package' | 'measurement'
  tagKeys: string[]          // [] for a tag, tag type or vendor entry
}
export function templateFill(entry: TemplateSuggestion, opts: { consumable: boolean }): TemplateFill

export type FillField = 'names' | 'packageUnitNames' | 'measurementUnitNames'
  | 'amountPerPackage' | 'consumeAmount'
// The "old value" of each field a pick set since the last save (T1, T4, T5).
export type FillMemory = Partial<Record<FillField, unknown>>
// Adds the fields of a fill; a field already remembered keeps its first old value (T5).
export function rememberFill(memory: FillMemory, fields: FillField[], oldValues: Partial<Record<FillField, unknown>>): FillMemory

// The text for {{value}} of "Was: {{value}}", or undefined: old empty (B8), old a create
// default in a create form (T3), or old equal to now (T4).
export function wasText(field: FillField, old: unknown, now: unknown, opts: {
  language: NameLanguage; createForm: boolean; unitLabel?: (names: LocalizedNames) => string
}): string | undefined
export function isCreateDefault(field: FillField, value: unknown): boolean
```

`consumeAmount`'s old value is `{ amount, targetUnit, unitNames }` so the text is
"1 pack" / "250 mL" (T8). Names and units show like a suggestion row: the app-language
value, then the other one ("bottle · 瓶"); one value when equal or only one exists (T7; reuse
`suggestionText` from `lib/templateSuggestions.ts`). Numbers as typed (`'500'`).
`amountPerPackage` `''`, `undefined` and `0` count as empty.

`runTemplateTagPlan(plan, actions, made = { tagTypes: {}, tags: {} })`: a plan row whose key
is in `made` is not created again; its id is used. The result returns `made` merged with
what this run made (design section 6).

**Steps (TDD, each test first).** In `applyTemplate.test.ts`, new `describe`s:

- `templateFill`: `Milk sets both names, both units, 936, 250 and measurement`;
  `a template with no package unit leaves it out`; `a non-consumable item gets names and
  units only` (T9); `a tag entry fills names only`; `never sets consumable`.
- `rememberFill`: `remembers the old value of each filled field`; `a second fill keeps the
  first old value` (T5).
- `wasText`: `no line when the old name was empty` (B8); `no line when the old value equals
  the new one` (T4); `"milk · 牛奶" style for a name map`; `"1 pack" for a consume amount in
  packages`; `no line for a create default in a create form` (T3: 1 pack, `'package'`);
  `a line for the same value in an edit form` (the saved "1 pack" counts there);
  `amount per package 0 counts as empty`.

In `templateTagCreate.test.ts`: `a rerun with made creates only the missing rows`;
`a rerun uses the made parent id for a child`; `a failure returns the made ids so far,
types and tags`.

**Mutation checks.** Remove the create-default check in `wasText` → *no line for a create
default in a create form* RED (this is the design's "delete the T3 guard"). Ignore `made` in
`runTemplateTagPlan` → *a rerun with made creates only the missing rows* RED (the design's
"drop `made` from the retry").

**E2E touched.** None.

**Docs.** None yet (F.11 rewrites the `lib` notes in `components/CLAUDE.md`).

**Commit.** `feat(templates): add the fill rule and the "Was" text, and let a tag run resume`

## F.5 "Was" slots on the stock setting fields

**Goal.** `StockSettingsFields` and `MeasurementFields` can show a "Was" line under the
Package Unit, Amount per Consume, Measurement Unit and Amount per Package fields. No caller
passes it yet.

**Files.** `components/item/StockSettingsFields/*`, `components/item/MeasurementFields/*`.

**Props.** `was?: { packageUnit?: string; consumeAmount?: string }` and
`was?: { measurementUnit?: string; amountPerPackage?: string }` — the ready text (the caller
runs `wasText` and `t('common.templateFill.was', …)`). Unit fields pass it as
`LocalizedNameField`'s `description`. The two number inputs get a `<p id="<id>-was">` under
them, joined into their `aria-describedby` (after the hint, before an error). No line under
the Track in measurement switch (T8).

**Steps.** Tests first: `shows "Was: bottle · 瓶" under Package Unit and names it`,
`shows the consume line under the stepper and names it on the input`, the same two in
`MeasurementFields`, `no line without was`. Stories `WithWasLines` on both; smoke tests read
the text.

**Mutation checks.** Drop the `aria-describedby` join on the consume input → the
"names it on the input" test RED.

**E2E touched.** None.

**Commit.** `feat(items): show the "Was" line under the stock setting fields`

## F.6 Tag, tag type and vendor forms: a pick fills

**Goal.** `TagInfoForm`, `TagTypeInfoForm` and `VendorInfoForm` stop opening
`ApplyTemplateDialog`. A pick sets the name map (T6). Edit mode: "Was" under the name (T1:
the saved map, `committedNames` / `stored`; T4; T5), gone after Save. Create mode (Add Tag
is `TagInfoForm` with `fold={false}`; New Tag Type is `TagTypeInfoForm` with no
`tagType`): the fold turns on and opens after a pick (T12); no "Was" (the saved row is empty).

**Files.** `components/tag/TagInfoForm/TagInfoForm.tsx`, `components/tag/TagTypeInfoForm/TagTypeInfoForm.tsx`,
`components/vendor/VendorInfoForm/VendorInfoForm.tsx`, their tests and stories,
`routes/templateSuggestions.fields.test.tsx` (the tag, tag type and vendor tests of the
P.3 block).

**Steps.**

1. Failing tests (in each form's test file, or `routes/templateSuggestions.fields.test.tsx`
   where the route wiring matters):
   - `user picks a vendor template on the vendor Info page and sees the old name under it`
     ("Was: costco" style), then Save writes both names and the line goes.
   - `typing the old name back removes the line` (T4).
   - `a second pick still shows the saved name` (T5).
   - `no line when the saved name equals the template` (T4).
   - `the fold opens after a pick when the other name changed` (T12, edit).
   - `user picks a tag template in the Add Tag dialog and sees both names in the open fold`
     (T12, create), and the create sends both names.
   - `user picks a tag type template when creating a tag type` — the same for New Tag Type.
   - `a household member gets no list` stays green.
2. Code: delete `pickedTemplate` and the `ApplyTemplateDialog` element. `onPick` →
   `setNames(fill.names)`, `rememberFill`, open the fold (`foldOpen` state), and in create
   mode turn the fold on. Clear the memory where the form resets its saved baseline.
   Delete `nameInputRef` if nothing else needs it (it was only for `returnFocusRef`).
3. Stories: add `AfterTemplatePick` to each form's stories if the form has stories; smoke
   test reads the "Was" text.

**Mutation checks.** Use the CURRENT name instead of the saved one as the old value →
*user picks a vendor template … sees the old name* RED (it would read "Was: cos", the search
text). Drop the `fold` switch in create mode → *… sees both names in the open fold* RED.

**E2E touched (run, local and cloud):** `e2e/tests/settings/tags.spec.ts`,
`e2e/tests/settings/vendors.spec.ts`, `e2e/tests/catalog-names.spec.ts`.

**Docs.** `components/CLAUDE.md` (the three forms' template notes);
`routes/settings/household/tags/CLAUDE.md`, `.../vendors/CLAUDE.md` if they mention the
apply dialog (grep first).

**Commit.** `feat(templates): fill the tag, tag type and vendor forms on a pick`

## F.7 `AddNameDialog` and `NewVendorDialog`: a pick fills and opens the fold

**Goal.** The two create dialogs stop opening `ApplyTemplateDialog`. A pick sets the name
map, turns the fold on and opens it (T12, B11). After a pick, editing the app-language name
keeps the other language (T23).

**Files.** `components/shared/AddNameDialog/AddNameDialog.tsx` and its tests and stories;
its 3 template callers: `routes/items/$id/tags.tsx` (New Tag, New Tag Type),
`routes/items/$id/vendors.tsx` (New Vendor); `components/vendor/NewVendorDialog/NewVendorDialog.tsx`
and tests; `routes/templateSuggestions.fields.test.tsx` (the 2 dialog tests of P.3);
`lib/nameField.ts` only if a helper is needed (do not change `fieldNames`: the location and
recipe dialogs still use it with no template).

**API change.** `AddNameTemplateSuggestions` becomes `{ kind, names: LocalizedNames,
onNamesChange: (names) => void }`: the caller keeps the whole map after a pick
(`{}` before one). Rename, because the meaning changes: it is no longer "what Apply gave",
it is the field's map once a pick happened. The callers create with that map (normalised)
when it has a name, else with `namesFromField(text, language)` as today.

**Steps.**

1. Failing tests in `AddNameDialog.templates.test.tsx` (replacing *a pick opens the apply
   dialog*, *user can apply a template*, *Cancel in the apply dialog changes nothing*,
   *focus goes back to the name after Escape*):
   - `user picks a tag template and sees both names, the fold open`.
   - `the add sends both names`.
   - `editing the name after a pick keeps the other name` (T23).
   - `the focus stays in the name after a pick`.
   - kept: `Enter with no highlighted row still adds`, `shows no list when the caller passes none`.
   The same set in `NewVendorDialog.templates.test.tsx`.
2. Code: delete the dialog element and `nameInputRef` if unused; `fold={picked}` and
   `foldOpen`.
3. `NewItemDialog.templates.test.tsx`'s *an edited name after Apply drops the template other
   name* is NOT touched here (Add Item changes in F.9).

**If the owner answers "drop" to the design's open question 1:** keep T12 but, when the
app-language text changes after a pick, remove the other languages from the map (today's
`fieldNames` rule) and close the fold. Only this task and F.9 change.

**Mutation checks.** Pass the typed text only to the create (ignore the map) → *the add
sends both names* RED. Rebuild the map from the text on every keystroke →
*editing the name after a pick keeps the other name* RED.

**E2E touched (run, local and cloud):** `e2e/tests/item-relations-save.spec.ts`,
`e2e/tests/settings/vendors.spec.ts`, `e2e/tests/item-management.spec.ts` (New Vendor from
the item Vendors tab).

**Docs.** `components/CLAUDE.md` (`AddNameDialog`, `NewVendorDialog`).

**Commit.** `feat(templates): fill the create name dialogs on a pick and show both names`

## F.8 `ItemForm` (the item Info tab): a pick fills, "Was" lines

**Goal.** No apply dialog. A pick runs `templateFill(entry, { consumable })` and sets every
field it has (B5, T6, T9) as unsaved changes. Under each field the pick changed: "Was: …"
from the SAVED value (`baseValues`, T1), per T4 and T5. The memory clears when `savedAt`
moves. A `targetUnit` change goes through Save's converted amounts dialog as today (T11).
No tags (T13). The fold of the name opens when the other name changed (T12).

**Files.** `components/item/ItemForm/ItemForm.tsx`, `ItemForm.templates.test.tsx`,
`ItemForm.stories.tsx` (+ smoke test), `routes/templateSuggestions.fields.test.tsx` (the
two item tests of P.3 and the P.2 test *a pick keeps the name*).

**Steps.**

1. Failing tests in `ItemForm.templates.test.tsx` (replacing the "ItemForm apply dialog"
   block):
   - `user picks Milk and the fields fill as unsaved changes` — names, bottle, mL, 936, 250,
     the switch on; Save sends them.
   - `user sees "Was: milk" under the name and "Was: 1 pack" under the consume amount`.
   - `no line under Package Unit when the saved unit was the same` (T4).
   - `no line under Amount per Package when the saved value was empty` (B8).
   - `a second pick keeps the saved value in the line` (T5).
   - `typing the saved value back removes the line; another edit keeps it` (T4).
   - `the lines go after Save` (bump `savedAt`).
   - `a non-consumable item keeps its consume amount and tracked unit` (T9).
   - kept: the three "template list guards" tests.
   In `routes/templateSuggestions.fields.test.tsx`: *user can apply an item template on the
   item Info tab, then save* and *a template that changes the tracked unit takes the unit
   switch path* rewritten without the dialog (the second still expects the converted
   amounts dialog).
2. Code: delete `pickedTemplate`, `templateCurrent`, `applyTemplate`, the dialog element and
   the `ApplyCurrent` import. Add `fillMemory` state; pass `was` to `StockSettingsFields`,
   `MeasurementFields` and the name's `description`.
3. Story `AfterTemplatePick` (a `play` that types and picks, or initial values plus a
   memory prop is NOT allowed: do not add a test-only prop). If a `play` is too heavy, keep
   the coverage in the test file and say so in the report.

**Mutation checks.** Delete the T4 equality check in `wasText`'s caller (show the line
whenever the field was filled) → *no line under Package Unit when the saved unit was the
same* RED. Use `currentValues` instead of `baseValues` as the old value → *user sees "Was:
milk"* RED.

**E2E touched (run, local and cloud):** `e2e/tests/catalog-names.spec.ts` (Info tab tests),
`e2e/tests/consumable-items.spec.ts`, `e2e/tests/item-management.spec.ts`.

**Docs.** `routes/items/CLAUDE.md` line about *Template suggestions on the name* (the apply
dialog sentence becomes the fill and the "Was" lines).

**Commit.** `feat(items): fill the item Info tab from a template and show the old values`

## F.9 Add Item, part 1: the sections, the fill, and the existing template tags

**Goal.** `NewItemDialog` gets Item info, Stock Settings and Tags (B2, T14), the phone
layout (T21), sends `consumable` (T15), and a pick fills every field (B5, B6, T6) with
"Was" lines only per T2 and T3. Template tags the household HAS turn on (T19). Template tags
it lacks are not offered yet (F.10); between F.9 and F.10 they are simply left out.
`ApplyItemTemplateDialog` is no longer used.

**Files.** `components/item/NewItemDialog/NewItemDialog.tsx` and all its test files and
stories; `components/catalogNames.create.test.tsx`; `lib/catalogNameReads.guard.test.ts`
(the `NewItemDialog.tsx` counts); `en.json`/`tw.json` (`items.addDialog.infoHeading`,
`tagsHeading`, `tagsLoadFailed`); `e2e/tests/catalog-names.spec.ts` (only the label
`'Package unit'` → `'Package Unit'` in *user can type a package unit…*, so the spec still
runs).

**State model** (replaces `appliedNames`, `applied`, `NOTHING_APPLIED`, `pickedTemplate`):

| State | Holds |
|---|---|
| `name` | the search text (today) |
| `names` | the name map after a pick (`{}` before one, T23) |
| `consumable`, `packageUnitNames`, `consumeAmount`, `targetUnit`, `measurementUnitNames`, `amountPerPackage` (text) | the Stock Settings fields; defaults per T15 |
| `selectedTagIds` | existing tags that are on |
| `offeredTagKeys`, `selectedTagKeys` | template tag keys from every pick, and the ones on (T25; F.10 draws them) |
| `fillMemory` | old values for the "Was" lines (create form: the value before the first pick that changed the field) |
| `foldOpen` | the name fold |

**Steps.**

1. Failing tests (`NewItemDialog.test.tsx` unless named):
   - `user sees Item info, Stock Settings and Tags before typing` (T14, editor).
   - `a household member sees no sections` (`NewItemDialog.readOnly.test.tsx`).
   - `the sections hide when the name matches an item` (T14: no Create).
   - `user can create a not consumable item` — the switch off, Create sends `consumable: false`
     (T15), the measurement fields hide.
   - `a create with no template sends the defaults` — consume 1, `'package'`, no units.
   - `user can turn an existing tag on and the item gets it`.
   - `the dialog body scrolls and the footer does not` — `DialogContent` has
     `max-h-[calc(100%-2rem)]` and `flex flex-col`; `DialogMain` has `overflow-y-auto`; the
     footer is outside `DialogMain` (T21).
   - In `NewItemDialog.templates.test.tsx` (P.3 block rewritten):
     `user picks Milk and every field fills` (names, fold open with 牛奶, bottle, mL, 936,
     250, the switch on); `the Create sends every filled value`;
     `no "Was" line under the name` (T2); `no "Was" line for a create default` (T3);
     `a typed package unit shows "Was: bag"`; `a later pick sets every field again` (B5);
     `the template turns on a tag the household has` (T19);
     `editing the name after a pick keeps the other name` (T23; replaces *an edited name
     after Apply drops the template other name*);
     `picking an existing item ignores the sections` (copy-on-add, unchanged);
     `the tags fail to load: the note shows and no tag turns on` (T24, `useTags` error).
   - `catalogNames.create.test.tsx`: the label becomes `items.form.packageUnit.label`; the
     stored unit stays `{ tw: 'bottle' }` in a TW app.
2. Code: the three sections as `h3` headings with the divider style of `ItemForm`; Stock
   Settings = `StockSettingsFields` (ids `new-item-consumable`, `new-item-package-unit`,
   `new-item-consume-amount`) + `MeasurementFields` (ids `new-item-target-unit`,
   `new-item-measurement-unit`, `new-item-amount-per-package`; `onTargetUnitChange` is a
   plain setter: a new item has no stock to convert) shown only while `consumable`; Tags =
   one `TagTypeSection` per tag type, `headingLevel={3}`, no `onAddTag` (B13); hidden when
   there is no tag type (T27). The consume amount input uses the same numeric draft rule as
   `ItemForm` (copy the small `numericInputProps` logic for one field, or reuse it if it can
   be moved without a behaviour change; say which in the report).
3. The create sends names (`names` when it has a name, else `namesFromField`), units,
   `consumable`, `consumeAmount`, `targetUnit`, `amountPerPackage`, `tagIds: selectedTagIds`.
4. Delete the "From the template: …" summary and its code. Stop using
   `items.addDialog.packageUnitLabel` / `packageUnitPlaceholder`.
5. Stories: `Empty`, `AfterTemplatePick` (if a `play` is reasonable), `NotConsumable`,
   `PhoneHeight` (a short viewport). Smoke tests assert the three headings and a field value.
6. Update the guard counts after measuring.

**Mutation checks.** Remove the T2 guard (show a "Was" line under the Add Item name) →
*no "Was" line under the name* RED. Remove the T3 guard → *no "Was" line for a create
default* RED. Drop `consumable` from the create → *user can create a not consumable item*
RED. Drop `overflow-y-auto` → the scroll test RED.

**E2E touched (run, local and cloud):** `e2e/tests/catalog-names.spec.ts` (the label fix;
its two template tests WILL fail until F.12 rewrites them: run them, record the failure
text, and say so in the report), `e2e/tests/item-management.spec.ts`,
`e2e/tests/item-logs.spec.ts`, `e2e/tests/settings/tags.spec.ts`,
`e2e/tests/settings/vendors.spec.ts`, `e2e/tests/settings/recipes.spec.ts` (all open Add
Item through `PantryPage.clickAddItem` or `ItemPage.save`).

**Docs.** `components/CLAUDE.md`, the `NewItemDialog` section (sections, state, T14, T15,
T21).

**Commit.** `feat(items): give Add Item the stock settings and tag sections, filled by a template`

## F.10 Add Item, part 2: "new" badges, the note, and the create order

**Goal.** Template tags the household lacks show as "new" badges (B3, T20), new tag types
as new headings, the note lists what Create adds (B4), and Create makes them first (T16,
T17, B9).

**Files.** `NewItemDialog.tsx`, `NewItemDialog.templates.test.tsx` (the P.4 block
rewritten), stories; `en.json`/`tw.json` (`newRowsNote`, `newTags_*`, `newParentTags_*`,
`newTagTypes_*`, `tagsCreateFailed`, `common.templateFill.nameSeparator`).

**How the badges are drawn (T25).** On each render: `matchTemplateTags(offeredTagKeys,
tags, tagTypes)`. A matched key adds its tag id to the selection at pick time (F.9). An
unmatched key goes into `displayPlan = templateTagPlan(unmatchedOfferedKeys, tags,
tagTypes)`; each planned tag is a `plannedRows` entry of its type's `TagTypeSection` (an
existing type) or a row of a `TagTypeBadges` with `heading.isNew` (a planned type). A
planned parent that no template listed is shown off (T20). The badge id is
`template:<key>`; a press toggles the key in `selectedTagKeys`. The note (a `<p>` with an
id, named by every new badge's `aria-describedby`) lists `createPlan =
templateTagPlan(selectedTagKeys, …)`: the chosen tags, the parents only they need
(`chosen: false`), the new types. No note when `createPlan` is empty.

**Create (design section 7).** `running` ref (T17) → run `createPlan` with `made` (state,
kept across tries) → on error: `role="alert"` line `items.addDialog.tagsCreateFailed`
(a `FORBIDDEN` still goes through `showSaveError(…, { catalog: true })` if that gives the
read-only text; check what it shows today), keep every value, stop → else create the item
with `selectedTagIds` + the made ids of the selected keys (not of an unselected parent) →
on error `items.addDialog.createFailed` as today, `made` kept.

**Steps.** Failing tests first (`NewItemDialog.templates.test.tsx`):

- `user sees a missing template tag as a selected new badge under its type`.
- `a missing tag type shows as a new heading`.
- `a parent no template listed shows as a new badge, off` (T20).
- `the note names the tags, parent tags and tag types Create adds`.
- `turning a new badge off removes it from the note and it is not created` (B4).
- `user can create missing template tags with the item` — types first, parent before child,
  both names; the item gets the chosen ones, not the parent.
- `a second pick keeps the first template's tags on` (T19, B10).
- `a tag create failure stops before the item and keeps the values` (T16, B9) — the first
  `createTag` rejects: no item, the alert shows, every field still filled.
- `Create again creates only what is still missing, then the item`.
- `two presses create each tag once` (T17: two `click()`s in one `act`).
- `a tag the household gets after the pick is used, not created` (T25: the tag list
  changes between pick and Create).
- `a household member sees no badges` (unchanged rule, T14).

**Mutation checks** (the design's list):

| Mutation | RED |
|---|---|
| create the item after a tag failure (old behaviour) | *a tag create failure stops before the item* |
| drop `made` from the retry | *Create again creates only what is still missing* (a tag created twice) |
| the `submitting` state instead of the `running` ref | *two presses create each tag once* |
| give the item every made id (parents too) | *user can create missing template tags with the item* |
| work out matches at pick time only (no T25) | *a tag the household gets after the pick is used* |

**E2E touched (run, local and cloud):** `e2e/tests/catalog-names.spec.ts` (still red on the
two template tests until F.12), `e2e/tests/item-management.spec.ts`.

**Docs.** `components/CLAUDE.md` `NewItemDialog` section: the badges, the note, the create
order.

**Commit.** `feat(items): offer missing template tags as new badges and create them with the item`

## F.11 Delete the dialogs, the old rule and the dead keys

**Goal.** Nothing uses the three dialogs any more. Delete them, the old functions of
`lib/applyTemplate.ts`, and the 29 keys.

**Files.** Delete `components/item/ApplyTemplateDialog/` and
`components/item/CreateTemplateTagsDialog/`. In `lib/applyTemplate.ts` delete
`templateRows`, `defaultChoices`, `withUnitsChoice`, `withConsumeChoice`, `applyChoices`,
`chosenMissingTags`, the D29 code, and the types `RowStatus`, `NameRow`, `TagRow`,
`TagRowStatus`, `UnitField`, `UnitLine`, `UnitGroup`, `ConsumeRow`, `TemplateRows`,
`ApplyChoices`, `ApplyCurrent` (keep `ItemSettings` only if something still uses it;
grep), and their tests. Keep `matchTemplateTags`, `unitNames`, `TemplateTagMatch`.
`en.json`/`tw.json`: remove the 29 keys. `lib/catalogNameReads.guard.test.ts`: remove the
`ApplyTemplateDialog.tsx` entry. Rewrite the file header comment of `lib/applyTemplate.ts`
and of `lib/templateTagCreate.ts` (they describe the dialogs).

**Steps.**

1. `git grep -n "ApplyTemplateDialog\|ApplyItemTemplateDialog\|CreateTemplateTagsDialog\|ApplyCurrent\|templateRows\|applyChoices\|templateApply\.\|templateTags\.\|packageUnitLabel\|packageUnitPlaceholder" -- apps/web/src e2e`
   must list only the files you delete, docs and E2E text you fix in F.12.
2. Delete; run `pnpm test` (the `locales.test.ts` parity test, the guards, the build).
3. Check Storybook's `index.json` no longer has `components-item-applytemplatedialog*` or
   `…createtemplatetagsdialog*` entries (root `CLAUDE.md`, *Never export a fixture*, has
   the `node -e` command).

**Mutation check.** Not a behaviour change. Proof instead: the grep above prints only the
expected files, and the test count drops by exactly the deleted tests (measure before and
after; name the numbers in the report).

**E2E touched.** None new.

**Docs.** `components/CLAUDE.md`: remove the `ApplyTemplateDialog` and
`CreateTemplateTagsDialog` sections (line 144 and around), replace with a short "A template
fills the form" section pointing at this design. `i18n/CLAUDE.md` if it lists the keys.

**Commit.** `refactor(templates): delete the apply and create tags dialogs and their keys`

## F.12 E2E, a11y, docs and the final gate

**Goal.** The E2E specs follow the new flow; axe scans the filled Add Item and the Info tab
with "Was" lines; docs are complete.

**Files.** `e2e/tests/catalog-names.spec.ts`, `e2e/tests/a11y.spec.ts`,
`e2e/pages/PantryPage.ts` (helpers for the Add Item sections, if useful), `e2e/CLAUDE.md`
(the PR 6 template section), the design doc (*As built*), `docs/INDEX.md`, root
`CLAUDE.md` (*Catalog names* table: the PR 6 row says "A pick opens `ApplyTemplateDialog`").

**Steps.**

1. `catalog-names.spec.ts`:
   - `pickTemplateInAddDialog` returns the Add Item dialog, not an apply dialog.
   - *user can apply a template to a new item* (TW app): after the pick, read the fields in
     Add Item (瓶, 毫升, 936, 250, the switch on, the fold shows Milk); turn the two new
     badges off; Create; the backend check stays (`tagIds: []`).
   - *user can create missing template tags* (EN app): the badges `Refrigerated new` and
     `Drinks new` are pressed, `Food & Dining new` is off, the note names them; Create; the
     backend check stays.
   - New: *user sees the old values under the fields after picking a template on the Info
     tab* (both projects): seed an item "milk" with bottle and consume 1; pick Milk; "Was:
     milk" and "Was: 1 pack" show; Save, the converted amounts dialog, Apply; the lines go;
     the backend has the new values.
   - New: *user can reach Create in a long Add Item on a phone* (390×844): pick Milk, the
     Create button is in the viewport without scrolling the page; click it normally.
   - The two cloud axe scans: Add Item with the list, then Add Item after the pick (fold
     open, a new type, the note), with `checkDialogA11y`.
   - *user can type a package unit…* keeps a normal click on Create (the unit list must not
     cover the footer; the footer is outside the scroll now).
2. `a11y.spec.ts`: `scanTemplateDialogs` → `scanTemplateFill`: Add Item with the list,
   Add Item after the pick (fold, new heading, note), then the item Info tab with "Was"
   lines (seed an item first). Light and dark callers keep their names or are renamed to
   "user can view the template fill without accessibility violations…". Watch the
   `opacity-90` contrast defect (`checkDialogA11y`) and the tag badge palette defect
   (`checkA11yAllowingKnownTagBadgeDefects`) — the Add Item Tags section has tag badges.
3. Mutation checks (each run alone, `local`, restored from a copy):

   | Mutation | RED |
   |---|---|
   | `NewItemDialog` create drops `amountPerPackage` | *user can apply a template to a new item* (`readTemplateItem` poll) |
   | the made tag ids not added to `tagIds` | *user can create missing template tags* |
   | `ItemForm` uses the current value as the old one | *user sees the old values under the fields…* |
   | the footer inside `DialogMain` | *user can reach Create in a long Add Item on a phone* |
   | a new badge without its visible "new" text | the Add Item scan is NOT expected to go red (no WCAG rule); record it as a negative control |

4. Run each touched spec alone in `local`, then `cloud`:
   `e2e/tests/catalog-names.spec.ts`, `e2e/tests/a11y.spec.ts` (local and pwa only),
   `e2e/tests/item-management.spec.ts`, `e2e/tests/settings/tags.spec.ts`,
   `e2e/tests/settings/vendors.spec.ts`, `e2e/tests/item-relations-save.spec.ts`.
5. Docs: `e2e/CLAUDE.md` PR 6 template section (the two tests, the scans, the new tests);
   root `CLAUDE.md` *Catalog names* PR 6 row and E2E row (one line each: "replaced by the
   template fill form, see …"); the catalog names design's *The apply dialog* and *Tags
   that do not exist yet* sections get a note at the top pointing at this design;
   `routes/items/CLAUDE.md`; the design doc gets *As built*; `docs/INDEX.md` row →
   ✅ with the PR number once merged (🔲 → "implemented, PR open" before).
6. Gate, then **the main session** runs `pnpm test:e2e:all` (four rows). Any red row is a
   hard stop.

**Commit(s).** `test(e2e): follow the template fill form in the catalog names and a11y specs`;
`docs(items): record the template fill form as built`.

---

## Risks

| Risk | Where | What to do |
|---|---|---|
| E2E locators name the old dialogs | `catalog-names.spec.ts` (`'Use template: Milk · 牛奶'`, `'套用範本：牛奶 · Milk'`, `'Create tags from the template?'`, `'要從範本建立標籤嗎？'`, `'不要建立'`, `'Create tags'`, the checkbox names), `a11y.spec.ts` `scanTemplateDialogs` | rewritten in F.12. Between F.9 and F.12 these tests are red; the task reports say so |
| The Add Item package unit label changes | `catalog-names.spec.ts` (`getByRole('combobox', { name: 'Package unit', exact: true })`), `catalogNames.create.test.tsx` | `'Package Unit'` / `items.form.packageUnit.label`, fixed in F.9 |
| More comboboxes and buttons in Add Item | `getByRole('dialog').getByRole('combobox').first()` (catalog-names, a11y) still finds the name first; `ItemPage.save` clicks `getByRole('button', { name: /create/i })` in the dialog | after F.9, check no tag or stepper name matches `/create/i` in the seeded data; the name field must stay the FIRST combobox |
| `getByLabel('Name', { exact: true })` in `ItemPage.fillName` | Add Item after a pick has a fold input named "Name (Traditional Chinese)"-style | the exact match still finds one; check in F.9 |
| TW template tests | `catalog-names.spec.ts` *user can apply a template to a new item* runs in a TW app | the new badge text is 新 and the note is TW; use the TW strings |
| `scanTemplateDialogs` hits the tag badge contrast defect | the Add Item Tags section draws tag badges in light mode | use `checkA11yAllowingKnownTagBadgeDefects` or its dialog form; do not widen the exclusion |
| Guard counts | `lib/catalogNameReads.guard.test.ts` (`NewItemDialog.tsx` 3 names; a new `MeasurementFields.tsx` entry), `i18n/hardcodedText.guard.test.ts` (no English in JSX: "new" must be a key) | measure after each task; never guess a count |
| The page height rule | `lib/pageHeightRule.test.ts` refuses a viewport unit | use `max-h-[calc(100%-2rem)]` (T21), not `dvh` |
| A long Add Item with the phone keyboard open | iOS Safari | an owner check after merge (below); E2E checks the viewport only |
| Two PRs' worth of change in one PR | the diff deletes ~1500 lines and adds the sections | keep F.1–F.5 as pure refactors or additions, so a reviewer can read the behaviour change in F.6–F.10 only |
| `useCreateTag` in cloud does not wait for its refetch (PR 6 gap) | Add Item retry | `made` (T16) and the per-render match (T25) cover one dialog session; a second Add Item right after may briefly show a "new" badge for a tag just made (design, *Known gaps*) |

## Owner checks after merge

1. Add Item in a TW app and an EN app: pick 牛奶 / Milk; read the three section headings,
   the "new" badges (新), the note and the alert texts. Every new TW text is a draft (D23).
2. Add Item on an iPhone in Safari, with the keyboard open: the Create button stays
   reachable (T21).
3. The item Info tab: pick a template on an existing item; read the "Was" lines; Save shows
   the converted amounts dialog when the tracked unit changes.
4. A tag, tag type and vendor page: pick a template; "Was" under the name; the fold opens.
5. New Tag, New Tag Type, New Vendor, Add Tag: a pick fills the name and opens the fold
   with the other name. Then edit the name: the other name stays (T23, if the owner chose
   "keep").
6. As a household `member`: no template list, no Add Item sections.
7. Cloud: Create with a missing template tag while offline, then online again: the alert,
   then Create makes each tag once.

## As built / corrections

Written in task F.12 from the commits of each task. "As planned" means no difference was
found in the commit. Commits: F.1 `a70024fa`, F.2 `617cbf63`, F.3 `dfee17b8`, F.4
`be781d6c`, F.5 `80797575`, F.6 `c0aa062e`, F.7 `d02de1b8`, F.8 `7cc5dc7d`, F.9 `f744c650`,
F.10 `da48b257`, F.11 to F.12: see the PR.

| Task | As built, and what differs from this plan |
|---|---|
| F.1 | As planned. The line's id is `${id}-was`; the input names it in `aria-describedby` after the `inputProps` id and before the error id. Stories `WithWasLine`, `FoldOpenFromParent` |
| F.2 | As planned. `MeasurementFields` calls `useUnitSuggestions` itself. The guard lists one unit read in it: the element id `ids.measurementUnit` |
| F.3 | Two exports, not one: `TagTypeBadges` draws given rows and reads no data (Add Item needs it for a NEW tag type, which has no id), `TagTypeSection` reads the tags of a stored type. `mergePlannedRows` is exported and pure. The key `common.templateFill.newTag` was added here, not in F.10 |
| F.4 | `made` is `{ tagTypes, tags }` (two maps, by key), as design section 6 says. Until F.11 `ApplyItemTemplateDialog` read `result.made.tags` |
| F.5 | `was` is destructured in both components, so the catalog name read guard does not count `was.packageUnit` or `was.measurementUnit` as unit reads |
| F.6 | The pick logic is ONE shared hook, `useNameTemplateFill` (`components/shared/TemplateSuggestions/`), not code in each form. **Correction:** step 2 said "clear the memory where the form resets its saved baseline"; the hook cleared it in an effect whenever the saved map changed. That gave two gaps (a failed save in `TagInfoForm` lost the line; a Save that kept the name kept the memory). Both fixed in F.12 (see below) |
| F.7 | As planned, with one helper added: `namesForCreate(text, language, names)` in `lib/nameField.ts` (the map when it has a name, else the typed text under the app language). The item Tags and Vendors tabs use it |
| F.8 | As planned. The "Was" lines read `baseValues`; Save (`savedAt`) and a reset clear them. Only the name fold opens after a pick; the unit folds stay closed (see F.12, gap 4) |
| F.9 | Two additions: Create is off while a field has an error (the checks of `ItemForm`: consume amount above 0, and the measurement unit and amount per package while tracked in a measurement unit); and the consume amount's typed draft is a COPY of `ItemForm`'s `numericInputProps` rule for one field, not a moved helper. **Gap left:** Create while the tag lists load dropped the template tags (fixed in F.12) |
| F.10 | A `FORBIDDEN` tag create shows `settings.catalogReadOnlyItem`, not `items.addDialog.tagsCreateFailed` (pressing Create again would not help). Stories `NewTemplateTags`. The test file holds a `tagsGate` to make the tag lists fail or stay stale |
| F.11 | As planned. 29 keys removed (18 + 9 + 2). Web tests 5703 / 498 files before, 5638 / 494 after: 29 tests in the two dialog folders, 36 in `lib/applyTemplate.test.ts` (20 left: 2 `matchTemplateTags`, 18 for the fill rule). `ItemSettings` had no user outside the old tests, so it went too |
| F.12 | The 8 E2E tests rewritten, 2 new E2E tests (*user sees the old values under the fields after picking a template on the Info tab*, *user can reach Create in a long Add Item on a phone*), the cloud and `a11y.spec.ts` scans now cover Add Item after a pick and the Info tab with a "Was" line. Gaps 1 to 3 of the earlier tasks are fixed, with tests; gap 4 is a known gap in the design. One new key, `items.addDialog.tagsLoading`. **Corrections:** the plan's Info tab test said "seed milk with bottle and consume 1" and expected "Was: 1 pack"; with a bottle unit the line reads "Was: 1 bottle", so the seed has no package unit. The plan's risk table said the scan of Add Item's tag badges needs `checkA11yAllowingKnownTagBadgeDefects` or a dialog form of it. Not needed: with plain `checkDialogA11y` (no tag badge exclusion) the light scan passes, because the Milk template's new tag types get template colours that pass. Measured by running the light scan with no exclusion |

