# Brainstorming: a settings link on item tabs, and one Back rule

Date: 2026-11-30. Owner: ETBlue.

## The request

User story: "As a user I want to be able to edit tags, vendors and recipes from the item
tabs, so that I don't need to click around when there is something to fix."

Possible solution from the owner: in the item Tags, Vendors and Recipes tabs, add a link
to the settings pages. Back must return to the item tab when the user entered settings
through that link.

## What was found in the code first

- On the item Tags, Vendors and Recipes tabs a badge click already selects or unselects the
  row (a draft, saved with Save). So a link cannot be the badge itself.
- The settings DETAIL pages (one tag, vendor, recipe, shelf) use `useAppNavigation`'s
  `goBack`: the newest history entry that is not the same page. So they already return to
  the page before.
- The settings LIST pages have a Back in their toolbar on mobile only (`goBack`). On
  desktop the household sidebar's Back uses `useBackToAppPage`, which goes to the last
  Pantry, Shopping or Cooking page (`lastAppPage`, households plan decision P9). It skips
  an item page, so on desktop it would not return to the item tab.
- `lastAppPage` does not prune the history. If it returned to an item page, the item
  page's own Back would go to the settings page again: a loop.

## Questions and answers

| # | Question | Answer |
|---|---|---|
| 1 | What kind of link: an edit mode, an icon on each badge, or one link per tab? | One link per tab. The owner then proposed: a **settings icon in the top bar**, going to the settings pages |
| 2 | What does the icon do on the Info, Stock and Log tabs? | **Hide it** |
| 3 | Desktop sidebar Back after the icon: may an item page count as a place to return to? | **Yes, item pages count too**, for every way into settings |
| 4 | (Owner, after seeing the design) Can mobile and desktop have the same Back? | **Yes.** "Always let the user go back to where she comes from, except for same-level or lower-level pages. Settings pages are lower than other pages, because entering settings feels like diving deep into the infrastructure" |
| 5 | An item page opened from a settings page (a tag's Items tab): Back skips the settings page by the rule. Is that wanted? | **No: return to the tag page.** Exception: the page that opened this one directly |
| 6 | Mobile: the `/settings` menu and the lists at the same level would make a list's Back skip the menu. Menu above the lists? | **Menu above the lists** |
| 7 | (After the draft) The owner tried "Pantry → item → Tags list → Vendors list" in production and got Pantry. | Correct for today: without the gear the path passes Pantry, and the desktop sidebar Back goes to the last Pantry, Shopping or Cooking page. The draft's mobile row was impossible: mobile has no sidebar link from list to list |
| 8 | Change 2 (mobile list Back skips same-level lists) and change 3 (cart Back keeps the Shopping URL and its sort)? | **Both wanted** |
| 9 | Should the browser's own Back cut the app's history too? | **Yes** |
| 10 | (After the plan) The location page's Back is a plain link to the Locations list. Should it use the rule too? | **Yes**: level 6, fallback the Locations list |
| 11 | (After the plan) After an in-app Back, the browser's Back, then the app's Back can skip the page the in-app Back returned to. Fix it or accept it? | **Accepted** |
| 12 | (After the plan) Which Back buttons stay out of scope? | The pantry group views (same page `/`), the onboarding steps (one page), the user sidebar's Back (closes a panel). The plan's check also found the Activity no-access link and the dialog Cancel "Back" buttons; both stay |
| 13 | (After the plan) "Add the back behavior to design guide please" | **A design guide page**, *Patterns › Back Navigation*, for designers: levels, rule, history cut, examples, the Backs outside the rule. A static page; a live demo is not worth its cost |
| 14 | (During B.5) On desktop, Tags list → tag "Dairy" → sidebar Vendors → Back returns to the tag "Dairy" (the opener is lower, so the exception of answer 5 applies). Keep it? | **Kept as built**; revisit after user feedback. No code change |

## Decision

See the design doc beside this log:
`2026-11-30-settings-link-back-levels-design.md`.
