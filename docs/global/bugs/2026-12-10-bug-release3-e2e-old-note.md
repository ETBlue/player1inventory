# Bug: the release 3 gate fails one cloud E2E test (old item note)

Date: 2026-12-10. Area: notes (release 3). Found by: the release gate,
`pnpm gate --base origin/main` on `develop` at `7bbb6c2d`.

## What happened

`pnpm test:e2e:all`: `local` 349 passed, `cloud-neon` 48 passed, `pwa` 96 passed.
`cloud` had 1 failure:

- `e2e/tests/descriptions.spec.ts` › *user sees an item's old note as its Description*
- Error: `Field "note" is not defined by type "UpdateItemInput". Did you mean "name"?`
  (`GRAPHQL_VALIDATION_FAILED`)

## Root cause

The test is out of date. The app is correct.

- The cloud half of the test played an old app copy: it sent
  `updateItem(input: { note: … })`, then expected the server to copy the text into
  `description`.
- Notes PR 8 (#589) removed `Item.note`, the `note` item inputs and that copy, on purpose.
  A request that sends `note` now fails validation.
- #589 ran the 3 spec files the plan named (`item-management`, `import-export-cloud`,
  `import-export-local`). The plan did not name `descriptions.spec.ts`, so the old test
  was not run before the merge.

The local half still applies. A Dexie row an old app left with `note` and no
`description` is still read as the description (`description ?? note`).

## Fix applied

- The test now skips in `cloud`, with the reason in the skip.
- The local half is unchanged.
- The file's header comment now says test 3 is local only, and why.

The server refusal of `note` is already covered by the #589 server tests: "selects
Item.note fails validation" and the 2 "sends note is refused" tests.

## Test added

None. The fix removes a case that can no longer happen.

## PR

Fix branch `fix/notes8-descriptions-e2e`, commit `99603501`. E2E after the fix: `local` 4 passed, 3 skipped (cloud only); `cloud` 6 passed, 1 skipped (this test).
