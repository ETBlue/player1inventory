# Brainstorming: hide the bottom bar on pages with a Back button (mobile)

Date: 2026-12-05. Owner: ETBlue.

## The request

"ux improvement - mobile: in pages with a back button in the top bar, hide bottom nav
bar. add the rule to design guide."

## What was found in the code first

- One function decides when the bottom bar and the sidebar are hidden:
  `isFullscreenPage(pathname, { desktop })` in `apps/web/src/lib/layoutRules.ts`.
  `Layout`, `Sidebar` and `Navigation` call it.
- On a phone the bottom bar is already hidden on `/settings` and every page below it,
  on item pages (`/items/…`), on household detail pages, on `/onboarding` and on
  `/join/…`. All of these have a Back button in their top bar (or are a flow of their own).
- Two kinds of page have a Back button in the top bar and still show the bottom bar on a
  phone:
  1. the cart page, `/shopping/<vendorId>`;
  2. the Pantry shelf, vendor and recipe views: `/` with `groupBy=shelf|vendor|recipe`
     and an `id` in the search string. The rule reads only the pathname today, so it
     cannot see these.

## Question and answer

| # | Question | Options | Answer |
|---|---|---|---|
| 1 | How should the app decide which pages hide the bottom bar? | **Route rule (Recommended):** extend `isFullscreenPage` with the cart path and the pantry views (it must read the search params too). Decided from the router location while the page renders, so the bar is never drawn and then removed. **Back button hides it:** a shared `BackButton` tells the layout it is on screen. The bar would show for one frame, then hide, and a Back button built by hand would not follow the rule | **Route rule** |

## Decision

Extend `isFullscreenPage`. On a phone (`desktop: false`) it also returns `true` for the
cart page and for the pantry shelf, vendor and recipe views. Desktop does not change: the
sidebar stays on those pages. The search params become a required input, the same way
`desktop` is required, so no caller can forget them.

## Why

- The rule stays in one place, and the three callers already use it.
- The answer comes from the router location during render, so there is no flash.
- A rule that follows a component would depend on every page using that component.
