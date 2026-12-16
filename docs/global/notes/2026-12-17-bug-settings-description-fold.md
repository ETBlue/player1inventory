# Bug: every description shows "Show more", also on Settings (2026-12-17)

Branch `fix/settings-description-no-fold`.

## The owner's report

> for descriptions in info notes tab, never truncate. currently every description has a
> "show more..." button even it's only 1 line. as a user I would like to see full content
> without extra click, as I'm in the settings page already, what I want to do is to deal
> with the settings

Two problems:

1. **A 1-line description has Show more.** This is a bug.
2. **The Settings Notes tab folds a description at all.** This is a change of the design
   rule: Settings now never folds.

## Symptom

`NoteAbout` (`apps/web/src/components/notes/NoteAbout/NoteAbout.tsx`) clamps a description
at 3 lines and shows **Show more** when the text is longer. In Safari with a page zoom
other than 100 %, every description, even 1 line, has Show more. This happens in the notes
panel on Pantry, Shopping and Cooking, and on the vendor Settings Notes tab.

## Root cause

The fold was measured as `scrollHeight > clientHeight`. Both values are whole pixels, and
the browser rounds them apart. Safari (WebKit) at a page zoom of 110 % measures one line of
`text-sm` as `scrollHeight` 20 and `clientHeight` 19. So one hidden pixel of rounding
counted as a hidden line.

Measured in Playwright WebKit and Chromium at 390 px, with CSS `zoom` on `<html>`:

| Browser | Zoom | 1-line text (`scrollHeight`, `clientHeight`) |
|---|---|---|
| WebKit | 1, 1.25 | 20, 20 (or 40, 40 for 2 lines) |
| WebKit | 1.1 | 20, 19 (2 lines: 39, 38) |
| WebKit | 1.1, with a root font size of 15 px or 14 px | 19, 18 / 18, 17 |
| Chromium | 1, 1.1, 1.25 and others | equal |

Chromium did not show the difference in these runs, so a test in Chromium alone could not
find the bug.

## Fix

1. **The false overflow.** `hidesALine(el)` counts a text as longer only when MORE than half
   a line is hidden: `scrollHeight - clientHeight > lineHeight / 2`. A real 4th line hides
   a whole line (20 px); rounding hides at most 1 or 2 px. When there is no line height
   (jsdom), the slack is 1 px.
2. **Settings never folds.** `NoteAbout` has a new prop `fold` (default `true`).
   `TargetNotesList`, which only the Settings Notes tabs use, passes `fold={false}`: no
   `line-clamp-3`, no measuring, no button. The notes panel keeps the fold.

The design rule is in the design guide, *Notes › The Notes tab in Settings* and the
description bullets of the notes panel.

## Tests

- `NoteAbout.test.tsx`: `fold={false}` shows a long text whole with no button; a text that
  measures 20 and 19 has no Show more; with a line height of 20 px, 10 px hidden gives no
  button and 11 px gives one.
- `TargetNotesList.cart.test.tsx`: on the Notes tab a text that measures longer than 3
  lines is not clamped and has no Show more.
- `NoteAbout.stories.tsx`: the new story `NotFolded`.
- jsdom has no layout, so the unit tests set `scrollHeight` and `clientHeight` by hand. The
  rounding itself was proved in Playwright WebKit (a scratch spec, not committed): before
  the fix the Settings tab, the Pantry panel and the Shopping panel showed Show more on
  every 1-line text at zoom 110 %; after the fix none did, and a long text in the panel
  still folds.
