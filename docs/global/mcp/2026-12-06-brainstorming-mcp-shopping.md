# Brainstorming: MCP for shopping, and "last checked" stock status

Date: 2026-12-06. Owner: ETBlue. Design: `2026-12-06-mcp-shopping-design.md` (same folder).

## The request

The owner's husband is a fullstack developer. He is a `manager` of the household and an
`organizer` of a location. He wants his AI agent to read the carts and what to buy
through MCP, so he does not need to open the app when he passes a supermarket on his
way home. His agent should suggest what to buy.

He also needs to know **when** each stock status was last updated. The owner does not
update stock every day. Only statuses updated within 1 day are reliable for shopping
suggestions.

## Questions and answers

| # | Question | Owner's answer |
|---|---|---|
| 1 | Read-only, or may his agent also tick items off and add to carts? | Read-only |
| 2 | Carts only, or also what is running low? | Carts and shopping needs |
| 3 | Is he a member of the household? | Yes: household `manager`, location `organizer` |
| 4 | Where does the token page go? | In each person's own account settings |
| 5 | What counts as "the stock status was updated"? Options: the last quantity change (inventory log); quantity change plus a new "checked" record; any change to the stock row (`ItemStock.updatedAt`) | **Quantity change + "checked"** |
| 6 | How does the owner mark "checked, still the same"? Options: any stock save; check a whole shelf; bulk edit selection; a per-item button | **Bulk edit selection**, and: "in quick edit dialog, when there's no change, render 'stock status checked' instead of 'update' as the submit button" |
| 7 | Should the app show the last check time? Options: not now; item Stock tab only; item cards too | **Stock tab and item cards**, and "add 'last checked' to the item sort dropdown menu" |
| 8 | How does the MCP decide what is fresh? Options: 1 day, changeable; fixed 1 day; times only | **1 day, changeable** (the agent may pass another number of hours) |
| 9 | How does an old status look on an item card? Options: a small label; fade the bar and numbers; both | **A small label**, "render in the same row as current labels (expiration info, relation count… etc.)" |
| 10 | Is the app's 1-day limit fixed or a setting? Options: fixed; household setting; personal setting | **Household setting** |
| 11 | How long does a personal access token work? Options: picked at creation; never expires; fixed 90 days | **Picked at creation** (30 days, 90 days, 1 year, never) |
| 12 | Who makes the official MCP SDK? | Anthropic created MCP and `@modelcontextprotocol/sdk`. It is open source under the `modelcontextprotocol` GitHub organization. From memory: in late 2025 the project moved to the Linux Foundation's Agentic AI Foundation. **To check (owner, license, version) before the package is added.** |
| 13 | Do the first 3 tools (`list_locations`, `get_carts`, `get_shopping_needs`) serve "what do I buy at this vendor"? | No, not well: no vendor list, no vendor filter, and items with no vendor are not marked. Owner: **add** `list_vendors`, a `vendorId` filter on `get_carts` and `get_shopping_needs`, vendor grouping in `get_shopping_needs`, and a `locationId` argument on every tool |

## Decisions

- The MCP is read-only and cloud-only. It is an endpoint on our own server (`/mcp`), not
  a program he runs. Rejected: a local MCP that calls GraphQL (same token, more to
  install), Clerk OAuth for MCP (an extra library and much more setup; can come later),
  no MCP (the agent would have to learn our GraphQL schema).
- A personal access token signs the agent in. The token acts as its owner, so the existing
  role checks in `apps/server/src/lib/authz.ts` decide what it sees.
- New stock field `ItemStock.lastCheckedAt`. It is written on every quantity change, on a
  quick edit save with no change, and by "Mark as checked" in Pantry select mode. Existing
  rows are filled from the last inventory log of that item at that location.
- New household setting: how many days a stock status stays fresh (default 1).
- The app shows the last check time on the Stock tab, as a label on stale item cards, and
  as a sort option. Local mode gets all of this too; only the MCP is cloud-only.
- Five tools: `list_locations`, `list_vendors`, `get_carts`, `get_shopping_needs`, and the
  vendor filter and grouping described in the design.
- Server first: release 1 is the server (stock field, setting, tokens, MCP); release 2 is
  the web.
