# Brainstorming: vendor links (the "map" kind and AI link suggestions)

Date: 2026-12-17. Design: [`2026-12-17-vendor-links-design.md`](2026-12-17-vendor-links-design.md).
Plan: [`2026-12-17-vendor-links-plan.md`](2026-12-17-vendor-links-plan.md).

## The request

> feature:
> * add link kind "map" to vendor description, for google maps urls or open streed map urls
> * allow AI agent to fill in or propose vendor links

## Questions asked, and the owner's answers

| # | Question | Options offered | Owner's answer |
|---|---|---|---|
| 1 | Where does the "map" kind go? | vendors only; vendors and carts | **Vendors and carts** (recommended). They share one kind list today, and a cart is one vendor at one location (its branch and address), where a map pin fits best |
| 2 | How does an AI agent add vendor links? | the agent writes links directly; the agent proposes and people review | **Propose, people review** (recommended). Like name suggestions: an owner or manager accepts or rejects each one; nothing changes until a person accepts |
| 3 | When is it built? | now; after PR N3b of the catalog templates plan | **After N3b** (recommended): after N3b is merged, before L3 and N4. Only the docs are written now |

## Decisions made while writing the design

| Topic | Decision | Why |
|---|---|---|
| map host | suggested by the web form, not checked by the server | vendor kinds were never read from the host; a map link on another service must stay possible |
| release of the kind | server first, with the kind kept out of the form until the web release | `@p1i/types` is shared, and one release deploys the web and the server together; an older server refuses an unknown kind (`LINK_KIND_INVALID`) |
| `CLIENT_API_LEVEL` | no bump | `kind` is a `String`; only new values, types, queries and mutations are added |
| the write tool | a new `suggest_links`, not a wider `suggest_names` | different input, skip reasons and model; one shape per tool is easier for an agent |
| the model | a new `LinkSuggestion`, one row per vendor and address | `NameSuggestion`'s columns (field, language, text, `pendingSlot`) do not fit a link |
| accept | a server mutation that appends to the vendor's links | the review page has no vendor form; appending never overwrites the stored list |
| review place | one Suggested links page (cloud), plus a line on the vendor Info tab | an agent may propose links for many stores at once (question Q3 in the design) |
| carts | AI proposals for cart links are a later step | a cart link is location data with its own role rule and review place |
| `emptyHouseholdWhere` | left out on purpose, like `NameSuggestion` | a suggestion always belongs to a vendor, which already makes the household non-empty |

## Second round: the design questions (owner answers, ETBlue, 2026-12-17)

The owner picked the recommended answer for each. No question is open.

| # | Question | Owner's answer |
|---|---|---|
| Q1 | Should Apple Maps (`maps.apple.com`) also pick "Map" in the form? | **Yes** |
| Q2 | Should "Map" get its own icon? | **No icon** |
| Q3 | One Suggested links page for all vendors, plus a line on each vendor's Info tab? | **One page + vendor line** |
| Q4 | Rejected link suggestions in backups? | **No** |
| Q5 | Is the gap between release S (server) and release W (web) fine? | **Fine** |
