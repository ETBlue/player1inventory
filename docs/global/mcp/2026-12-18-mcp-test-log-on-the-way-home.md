# MCP test log: a household member on the way home (2026-12-07 to 2026-12-18)

The owner played a second household member (called "the member" below) and asked an AI
agent (Claude Code with the production `/mcp` endpoint) what to buy on the way home from
work. The same kind of question was asked six times, each after an MCP or data update.
This log records what the agent could and could not answer, which findings were fixed, and
which are still open.

Design: [`2026-12-06-mcp-shopping-design.md`](2026-12-06-mcp-shopping-design.md).
As built: [`2026-12-07-mcp-endpoint-as-built.md`](2026-12-07-mcp-endpoint-as-built.md).

## Setup

- One household, one home location (the default location).
- **The member is set up as a vendor** with their own name, and a vendor description that
  says "things to buy on the way home from work". The owner puts what the member should buy
  in that vendor's cart. The cart note says that items in the cart come first.
- Tools used: `list_locations`, `list_vendors`, `get_carts`, `get_shopping_needs` (with
  and without `vendorId`).

## The rounds

| Date | Question (as the member) | What the agent could answer | Main gap found |
|---|---|---|---|
| 2026-12-07 | "What store should I go to on my way home for the low stock items?" | A count of which vendor sells the most low items (one supermarket chain, 10 of 15). | The agent did not know the member's vendor is a person, and guessed it was a test vendor. No route, no addresses. |
| 2026-12-07 | "My partner made a cart for me. What is in it?" | The 2 items of the member's cart. | `lowSoldHereNotInCart` held an item with `inCart: 1` (it was in another vendor's cart), which looked like a contradiction. No package size. |
| 2026-12-10 | "What do I need to buy on my way home today?" | The member's cart was empty. The agent listed every cart instead, with who added each line and when. | With an empty personal cart, the agent could not tell which shop is on the way. The same item was in two carts. |
| 2026-12-12 | "My office is near <a station>. On my way home, what should I buy?" | A route (MRT with one transfer) from the location description and the cart notes. | The cart note said "ticked items first", but the cart was empty, and "ticked" is not a word the MCP uses. Almost nothing counted as fresh. |
| 2026-12-16 | The same question, in TW Mandarin | A bakery at the transfer station, from its cart note with an address and a map link. | Some notes gave a walking time with no start point (data, not code). |
| 2026-12-18 | The same question, in TW Mandarin | All 4 items of the member's cart, all sold at one supermarket, with the branch address. | The branch address was found only with an extra call (open finding 1). |

## Fixed during the test

| Finding | Fix |
|---|---|
| `inCart` counted every cart, but the group name `lowSoldHereNotInCart` means "not in this cart" | Each need lists `carts[]`: the vendor and quantity of every cart that holds it |
| A cart line had no size, so the agent could only say "1" | `packageSize` on needs and cart lines |
| The agent could not say who asked for an item, or when | `addedBy`, `addedAt`, `updatedAt` on cart lines |
| The agent could not plan a route or rule out online shops | Descriptions on the household, locations and vendors; location and cart notes; cart descriptions and links (map links) |
| "Ticked" in the member's cart note was unclear | The owner reworded it to say "ticked (put in the app cart)" |

## Open findings

### 1. `get_carts` does not list an empty cart that has a description

On 2026-12-18 a supermarket's cart at the home location had no items, but it had a
`cartDescription` (the branch and its address) and a map link. `get_carts` returned only
carts with items, so that cart and its address were missing. The agent found the address
only by also calling `get_shopping_needs(vendorId: <that supermarket>)`. On 2026-12-12 an
empty cart with a note was still listed, so this changed when the branch text moved from
the cart note to the cart `description`.

An agent that does not think of the extra call loses the address. Possible fixes:

- `get_carts` also lists an empty cart that has a note, a description or links.
- Or `get_shopping_needs` without `vendorId` includes each vendor's cart description.

### 2. The same item in two carts

On 2026-12-10 the mushrooms and tofu were in two supermarkets' carts. On 2026-12-18 a
drink concentrate was in both the member's cart and a supermarket's cart. `carts[]` shows
it, but nothing tells the agent whether the carts are alternatives ("buy it at either") or
a split ("buy some at each"). The agent can only guess from the stock numbers. Also, after
the member buys the item, nothing reminds anyone to remove the other cart line, so it may
be bought twice.

### 3. The 24-hour fresh setting marks almost everything as not fresh

With `freshWithinHours: 24`, an item counted 2 days earlier is `fresh: false`. On
2026-12-12 every low item was `fresh: false`, so the agent had to tell the member to check
everything with the owner. This is a household setting, not a code bug, but the default
may be too strict for a household that counts stock every few days.

## Not recorded here

Two findings were about the household's own data, not the MCP, and are left out on
purpose: cart lines from before `addedAt` existed show `null`, and two cart notes give a
walking time with no start point.
