# Bug: ImportCard TW conflict test fails under load

## Bug description

The web test `apps/web/src/components/settings/ImportCard/index.test.tsx` ›
*user in a TW app sees the TW name of a conflicting item* failed now and then:

```
TestingLibraryElementError: Unable to find role="dialog"
```

- It failed 2 of 5 full web runs, and once in a pre-push hook. Each time the machine
  load was 14 to 17.
- It passed alone 5 times in a row (and 8 of 8 in an earlier check, see the
  *Known gaps* of `docs/features/items/2026-11-28-catalog-name-i18n-design.md`).

No app code was wrong. Only the tests were.

## Root cause

The test BEFORE it left a real import running.

1. *user in local mode clears and imports with one press, with no name to type* (the
   test just before, in the same file) presses **Clear & import**. That runs the real
   `importLocalData(payload, 'clear')` against fake-indexeddb.
2. The test only waited until `importLocalData` **was called**, then ended. The import
   is about 25 Dexie transactions in a row. In `clear` it first empties 12 tables, one
   transaction each; `db.items.clear()` is the 10th.
3. Alone, the import finishes during the test's own `user.click` waits (measured: it
   ends about 1 ms before the test body ends). Under load it can still be running when
   the next test starts. Test code runs on timers (`setTimeout`), fake-indexeddb runs on
   `setImmediate`. When the event loop is slow, timers are always due, so fewer Dexie
   steps run between the test's steps.
4. The TW test stores item `item-1`, then picks a backup that also has `item-1`. If
   the old import's `db.items.clear()` runs between that store and the conflict check
   (`fetchExistingData`), the check finds no item. `detectConflicts` reports nothing,
   the card imports with `skip`, and **no dialog opens**. That is exactly the error.

What the TW test itself waits for is small: `file.text()`, 9 Dexie reads in
`fetchExistingData` (about 1 ms) and the render of the Radix dialog (about 7 ms).
Measured alone: the dialog is there 8 to 9 ms after the upload. So the 1 s default wait
of `findByRole` was not the problem, and it was not raised.

Checked and ruled out:

| Suspect | Finding |
|---|---|
| A missing `await` in the TW test | None. The seed `db.items.put` is awaited. |
| A fixed delay | None in the test or in `ImportCard.handleFileChange`. |
| A read before the seed write commits | No. The put is awaited, and IndexedDB orders the later read after it. |
| Slow work in the dialog chain | No. About 9 ms alone. |

## Fix applied

Test-only change in `index.test.tsx`. A new helper `localImportFinished()` waits until
`importLocalData` was called, then awaits the promise that call returned (from
`vi.mocked(importLocalData).mock.results`). There is no timeout in that second wait: the
test waits for the import itself, not for a time.

The three tests in the file that run the REAL local import now use it:

- *user restoring a legacy backup sees it in the location they are in* (it waited only
  for the first `itemStocks` row; the import went on with carts and more)
- *user importing a backup file in local mode keeps the file’s own home location rule*
  (it waited only for the call)
- *user in local mode clears and imports with one press, with no name to type* (the one
  that broke the TW test)

The cloud tests in the file were checked too. They use a mocked `importCloudData` that
resolves at once, and the ones whose follow-up writes something (the location switch)
already wait for that write. They were not changed.

## Test added

No new test. The proof is a delay put into the source on purpose:

- Mutation: in `importLocalData`, `clear` branch, wait 6 ms just before
  `await db.items.clear()` (this puts the leftover clear into the TW test's window).
- Old test file: **4 of 20** runs failed with `Unable to find role="dialog"`.
- New test file: **0 of 20** runs failed. Also 0 failures with delays of 1, 2, 3, 4, 5,
  7, 8, 10, 20 and 1500 ms. With 1500 ms the file took 2131 ms instead of about 550 ms,
  which shows the test really waits for the import.
- The source was restored from a copy afterwards.

## PR / commit

- Fix: `test(import): wait for the real local import to finish in ImportCard tests`
  on branch `fix/importcard-flaky-test`.
- PR: *TBD*
