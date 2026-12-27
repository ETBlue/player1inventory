# Bug: the notes panel closes by itself on a slow network

**Date:** 2026-12-27
**Issue:** #724
**Branch:** `fix/notes-panel-slow-network` (from `develop` at `e79842827`)
**Area:** the notes panel (`useNotesPanel`) on the Cooking recipe cards and on the cart page.
Two causes.

## Bug description

Found by the full Neon E2E run of release R2 (develop `e79842827`). Three tests in
`e2e/tests/notes.spec.ts` failed on `cloud-neon` and passed on the local database:

| Test | What failed |
|---|---|
| `user sees the vendor description and links in the cart page notes, …` | the panel showed only "About Costco": no note cards, no "About My Home" |
| `user sees the recipe description on the Cooking recipe card notes` | the recipe's notes panel was closed right after the click |
| `user can use the notes without accessibility violations (dark)` | the recipe's notes panel closed right after a save |

A person sees the same: they open the notes, and the panel closes again on its own.

## Root cause

### 1. Cooking: the recipe card was mounted again

`routes/cooking.tsx` rendered the stocked recipes, the "Not stocked at {location}" divider and
the other recipes as two separate arrays. The items load after the recipes on a slow network.
Until they arrive, every recipe counts as "not stocked" and sits in the second array. When
the items arrive, the recipe moves to the first array. React then unmounts the card and mounts
a new one, because a key only keeps a child inside ONE array. The open state of the notes
panel lives in the card (`NotesPlaces`), so the panel closed.

Shown with debug logs: with every GraphQL answer delayed by 800 ms (Playwright route delay,
local cloud project), the card's panel unmounted and mounted again about 0.9 s after the
first render, and three Cooking notes tests failed.

### 2. Cart page and every top bar panel: opened before the location was known

On a cold cloud load the active location id is the `'local'` sentinel until the location
list arrives (`ActiveLocationProvider`). The notes button already works then. A click stored
`openAt = 'local'`. When the list arrived, the provider moved to the real id, and
`useNotesPanel` closed the panel, because "the active location changed". That rule is right
for a real switch (a draft must never be saved at another location), but this was no switch.

Shown with `GetLocations` alone delayed by 3 s: the panel opened with only the vendor's
description, and closed by itself when the list arrived.

### What the test did wrong too

The cart test read the panel order once (`expect(await notes.order(panel))`) right after
"About Costco" showed. The note cards and "About My Home" need the location and the roles,
which come later. So the test also needs to wait for the whole order. The same one-shot read
was in `location viewer with no note sees the vendor description in the notes`.

## Fix

1. `cooking.tsx` renders both sections and the divider as ONE keyed array. A recipe that
   moves keeps its card and its open panel.
2. `useNotesPanel` remembers whether the location was known when the panel was opened. A
   panel opened at an UNKNOWN location follows the provider's move to the real id and stays
   open, if no draft is open. A panel opened at a known location still closes on a change,
   as before.
3. `notes.spec.ts` waits for the full order with `expect.poll` in the two tests.

## Tests

| Test | Guards |
|---|---|
| `useNotesPanel.test.tsx`: `user who opens the notes before the location has loaded keeps the panel open` | fix 2 |
| `useNotesPanel.test.tsx`: `user who switches from a loaded location still gets the panel closed` | the old rule still holds |
| `cooking.notes.test.tsx`: `user keeps the recipe notes open when the recipe moves up to the stocked recipes` | fix 1 |

Mutations (each went red, then green after restore):

- `useNotesPanel.tsx`, the follow branch replaced by `false` (always close): the first test
  went red.
- the same branch replaced by `true` (always follow): the switch test went red.
- `cooking.tsx` back to two arrays: the Cooking test went red.
