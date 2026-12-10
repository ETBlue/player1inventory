# Bug: an IME Escape closes dialogs, and search fields differ

Date: 2026-12-10. Branch: `fix/ime-and-search-consistency`. Owner request: "check the IME
and search behaviour consistency across the app and add the rule to the design guide".
Rules: design guide *Patterns › Search* and *Accessibility › Keyboard Navigation*.

Earlier work: `docs/global/bugs/2026-12-09-bug-cooking-ime-and-create-item-names.md`
(#581, #584) guarded Enter in the search and create fields; #594 added
`lib/submitShortcut.ts` (`isComposingKey`). Both left the Escape gaps below open.

## Bug description

The family types Chinese with Zhuyin. While an input method (IME) composes, Enter picks
characters and Escape cancels the composition. These keys must never act on the app.

| # | Where | What happened |
|---|---|---|
| 1 | every Radix `Dialog`, `AlertDialog` and `Popover` with a text field (Add Item, the create dialogs, the typed-name confirm, the entity switcher) | an Escape that only cancelled a composition closed the dialog or popover, and dropped what was typed |
| 2 | the onboarding items and vendors pickers | an IME Escape cleared the search |
| 3 | a Pantry list in Select mode | Safari's IME Escape (`keyCode` 229, no `isComposing`) ended Select mode |
| 4 | the notes panel | closed on any Escape from inside it (only the note editor guarded its own) |
| 5 | Cooking, the Pantry lists, the onboarding pickers, the entity switcher | the list filtered on half-composed symbols (ㄆㄧ), so it emptied out and came back while the person typed |
| 6 | the Pantry list, a cart, the four Settings Items tabs | the search did not trim the query: "milk " found nothing in the list, while the search tail under it found Milk |
| 7 | every search | a full-width query (ｍｉｌｋ, typed by a Zhuyin keyboard in full-width mode) found nothing |
| 8 | Cooking | each letter typed in the search added a history entry, so Back walked back one letter at a time (the Pantry search replaces the entry) |
| 9 | the entity switcher | Escape closed the popover even with text in the search (every other search clears first), and it had no × button |

## Root cause

1. Radix `DismissableLayer` listens for Escape on the `document` in the capture phase,
   before the focused field, and the `components/ui` wrappers passed `onEscapeKeyDown`
   through unchanged. No field-level guard can run before it.
2. The two pickers had `if (e.key === 'Escape') setSearch('')` with no IME check.
3. `usePantryBulkEdit` checked `event.isComposing` only. Safari sets `keyCode` 229 and
   `isComposing: false` on the key that ends a composition.
4. `NotesPanel`'s own `onKeyDown` had no IME check.
5. Every search field passed each `onChange` straight to the filter. React fires
   `onChange` for each composition update.
6. `namesInclude` lowered the case and did nothing else; only some callers trimmed.
7. `namesInclude` compared code points, so ｍ (U+FF4D) is not m.
8. `CookingControlBar`'s `navigate` had no `replace: true`.
9. The switcher used a plain `<input>`, and Radix's Escape closes the popover first.

## Fix applied

| # | Fix |
|---|---|
| 1 | `ignoreEscapeWhileComposing(handler)` (`lib/submitShortcut.ts`) wraps the `onEscapeKeyDown` of `DialogContent`, `AlertDialogContent` and `PopoverContent`: an IME Escape is marked as used (`preventDefault`), so Radix does not close; the caller's handler gets only a plain Escape. `isComposingKey` now also reads a native key event |
| 2, 5, 9 | one shared `SearchInput` (`components/shared/SearchInput`) for all five search fields: it keeps its own draft while an IME composes and reports only committed text; Escape with text is taken in a `window` capture listener (before Radix), clears and marks the key as used; a × button; the label is the accessible name |
| 3, 4 | `isComposingKey` in `usePantryBulkEdit` and `NotesPanel` |
| 6, 7 | `searchText` (`@p1i/types`: NFKC, trim, lower case), used by `namesInclude` and so by every name search; the switcher's label fallback uses it too |
| 8 | `replace: true` when the Cooking search writes `q`; the Cooking highlight trims the query too |

`DropdownMenu` and `Select` got no wrapper guard: their content holds no text field.

## Tests added

| Test | Covers |
|---|---|
| `components/ui/imeEscape.test.tsx` (10) | 1, for each wrapper, with `isComposing` and with `keyCode` 229; a plain Escape still closes (negative control); a dialog's own handler gets only the plain Escape |
| `lib/submitShortcut.test.tsx` (+3) | `isComposingKey` on a native event; `ignoreEscapeWhileComposing` |
| `components/shared/SearchInput/SearchInput.test.tsx` (13) | 2, 5, 9 in the shared field |
| `components/onboarding/onboardingSearch.test.tsx` (5) | 2 and 7 in the pickers |
| `hooks/usePantryBulkEdit.test.tsx` (+1), `NotesPanel.test.tsx` (+1) | 3 and 4 |
| `lib/catalogNames.test.ts` (+3) | 6 and 7 |
| `routes/cooking.test.tsx` (+2) | 5 and 8 on the real page |
| `EntitySwitcher.test.tsx` (+6) | 9, 1 in the popover, 7 for the label fallback |
| E2E `entity-switcher.spec.ts` (+2), `cooking.spec.ts` (+1) | 9 and 7 in a real browser, 8 with a real Back |

Every fix was mutation-checked; the list is in the PR's test plan.

## PR / commit

PR #598 (`fix/ime-and-search-consistency`). Fix commits: `ef09ca5c` (dialog, alert dialog and popover guard), `30e96830` (the header fix), `384637e0` (`searchText`), `e5294220` (Select mode, notes panel), `bbb1583e` (`SearchInput`).

## Follow-up: the known gaps

Owner instruction (2026-12-10): "Fix the gaps in one or more follow-up PRs, and leave the
right implementation alone (e.g. the onboarding pickers)." Branch `fix/search-gaps`. The
onboarding pickers keep their empty list with no message, and no search moved into the
URL.

| # | Gap | Root cause | Fix | Tests |
|---|---|---|---|---|
| G1 | the Add Item matches, the template name suggestions and the unit suggestions filtered while an IME composed | these lists sit under a controlled name field, not a `SearchInput`, so they read the field's text, which React updates on every composition update | `useCommittedText(text)` (`hooks/useCommittedText.ts`): the text stays the value from before `compositionstart` until `compositionend`; the three lists filter on it. The IME Enter and Escape guards are unchanged | `useCommittedText.test.tsx` (3: no IME, Chrome order, Safari order); one composition test each in `NewItemDialog.test.tsx`, `TemplateSuggestions.test.tsx`, `UnitSuggestions.test.tsx` |
| G2 | Cooking showed nothing for a search with no match; a cart said "No items match the current filters" for a search; the Settings Items tabs showed nothing for a search | each page had its own empty state, and only the Pantry views told a search from a filter | `SearchNoMatch` (`components/shared/SearchNoMatch`): "Nothing matches “{query}”", a second line, and **Clear the search**, which also puts the focus back in the field. Used by Cooking, a cart, the four Settings Items tabs, the Pantry list and the shelf, vendor and recipe views. A filter keeps its filter message. New rule in the design guide, *Patterns › Search*, *When nothing matches*. `pantry.emptySearch.*` is replaced by `common.searchNoMatch.*` | `cooking.test.tsx`, `shopping/$vendorId.test.tsx`, `settings/household/itemsTabSearchNoMatch.test.tsx` (4 tabs), `SearchNoMatch.test.tsx`, the updated no-match tests in `routes/index.test.tsx`; E2E `cooking.spec.ts`, `shopping.spec.ts`, `a11y.spec.ts` (light and dark) |
| G3 | an exact match did not fold width: ｍｉｌｋ was offered **Create** next to Milk | `namesEqual` (`@p1i/types`) lowered the case and trimmed, but did not use `searchText` | `namesEqual` compares `searchText(value) === searchText(text)`. Every caller follows: `rowNameEquals` (Add Item, Cooking's Create, the search tail's exact match, the four Settings Items tabs), the template tag match (`applyTemplate`, `templateTagCreate`) and the import name conflict (`importData`). The server does not use it, so no server rule changed | `catalogNames.test.ts` (full width, trailing space, a stored name with spaces); `NewItemDialog.test.tsx`; E2E `item-management.spec.ts` |
| G4 | Cooking's mark did not show a full-width match | `highlight` searched the raw text with `toLowerCase().indexOf` | `searchMatchRange(text, query)` (`lib/searchMatchRange.ts`) folds the text one base character and its marks at a time and maps the match back to the original characters (NFKC can change the length: ㍿ is 株式会社, e + ◌́ is é) | `searchMatchRange.test.ts` (7), `cooking.test.tsx`; E2E `cooking.spec.ts` |

Not changed: `sameUnitNames` (`packages/types/src/trackingUnit.ts`) and the unit label clash
check in `TrackingUnitFilterDropdown` still compare case only. They do not decide whether to
offer Create.

PR #599 (`fix/search-gaps`). Fix commits: `24384ff6` (exact match), `19b09459` (the mark), `d46fd945` (`useCommittedText`), `40d97db4` (`SearchNoMatch`).
