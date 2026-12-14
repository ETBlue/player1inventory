# Brainstorming: a description and links on each cart

Date: 2026-12-14. Owner: ETBlue. Design:
[`2026-12-14-cart-description-design.md`](2026-12-14-cart-description-design.md).
Plan: [`2026-12-14-cart-description-plan.md`](2026-12-14-cart-description-plan.md).
Earlier: [`2026-12-12-brainstorming-notes-descriptions-everywhere.md`](2026-12-12-brainstorming-notes-descriptions-everywhere.md)
(descriptions in the notes panel), [`2026-12-07-brainstorming-notes.md`](2026-12-07-brainstorming-notes.md)
(the notes feature).

## The request

The owner's words (2026-12-14):

> give each location based cart a description. because for the same chained vendor
> different locations map to different branch, and have different addresses. currently I
> put the addresses in cart note, which is wierd because the address is long last data and
> don't fit the design intent for notes

In short:

- One vendor is often a chain (for example Costco). Each location shops at a different
  branch, with a different address.
- Today the owner writes the address in the cart note (the location × vendor note).
- A note is for short, changing messages. An address does not change. So it is the wrong
  place.

## Questions and answers

| # | Question | Options offered | Owner's answer |
|---|---|---|---|
| 1 | What is the new thing? | A new "branch" entity (a vendor has branches, a location picks one). Or a description on the cart | **The description and link logic on the cart**, "just like how we do it to vendor/item/recipe". No branch entity |
| 2 | Who may edit it? | Location participants; location organizers; household managers | **As suggested**: the location's organizer and household managers |
| 3 | Is it in the checkout confirm, and does checkout clear it? | Show it next to the cart note in the checkout confirm, with a clear option. Or keep it out | "the cart description is long last data, so should not appear in checkout confirm, as it shouldn't be cleared on checkout." **Not in the checkout confirm. Checkout never clears it** |
| 4 | Where is it shown? | On the cart page; in the notes panel | **As suggested**: in the cart's notes panel on Shopping, in the descriptions part, under the vendor's description |
| 5 | Where is it edited? | On the cart page; on the vendor Settings page | **As suggested**: on the vendor Settings page, in each location row of the Notes tab |
| 6 | The same branch is used by two locations. One shared text, or one per location? | Shared (needs a branch row); one per location | **As suggested**: one per location. The same branch at two locations is entered twice |
| 7 | Move the address notes into the new field by a migration? | A migration; by hand | **As suggested**: the owner moves them by hand. No migration of notes |

The owner also asked: "since cart is a real entity in our database (is it?)". **Yes.**
`Cart` is a Prisma model (`apps/server/prisma/schema.prisma`, `model Cart`), with
`id = ${locationId}:${vendorId | 'no-vendor'}`, a `locationId` column and
`lastPurchasedAt`. A Dexie cart has the same key and is permanent since Dexie v13.
Checkout empties a cart's items and never deletes the cart row.

## Decisions

| # | Decision | Why |
|---|---|---|
| 1 | `description` and `links` on `Cart`, with the vendor's rules (`descriptionForWrite`, `linksForWrite`). No branch entity, no new table | Owner answer 1. The rules and the UI parts already exist for vendors |
| 2 | Edit: location `organizer`, or household `manager` / `owner` | Owner answer 2 |
| 3 | Shown only in the cart's notes panel on Shopping, under the vendor's description. Not in the checkout confirm. Checkout never clears it | Owner answers 3 and 4 |
| 4 | Edited on Settings › Vendors › a vendor › Notes, in each location row | Owner answer 5 |
| 5 | One text per location × vendor. The same branch at two locations is entered twice | Owner answer 6 |
| 6 | No migration of existing notes | Owner answer 7 |

## Proposed, then confirmed by the owner

These came up while writing the design (section 8). The owner answered on 2026-12-14: "Q1: no, Q2: yes, Q3: no, Q4: as your proposal, Q5: no". Every answer agrees with the proposal.

| # | Proposal | Why |
|---|---|---|
| Q1 | No description on the "no vendor" cart | It is not a shop, so it has no branch and no address |
| Q2 | Saving a description creates a missing cart row | The server has no cart row for a vendor nobody used at that location yet |
| Q3 | Not shown in the Pantry vendor view's notes panel (only on the Shopping cart page) | The owner named Shopping. The Pantry vendor view shows the same note, so it could show the text too |
| Q4 | Cart links use the vendor's link kinds; no new `map` kind | Fewer kinds to keep. A map link can be a Custom link titled "Map" |
| Q5 | A household manager needs some role at the location (`viewer` at least) to edit there | The reads need `viewer`, and the Notes tab lists only locations with a role |
