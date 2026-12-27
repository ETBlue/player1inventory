# Interchangeable groups: brainstorming log

Design: [`2026-12-26-interchangeable-groups-design.md`](2026-12-26-interchangeable-groups-design.md).

## The request (owner, 2026-12-26)

"some items are interchangable, like 大白菜 / 高麗菜 / 各種葉菜. is it possible to track stock
status of the interchangable groups?"

## First round: the main option (chat, 2026-12-26)

| Option | Result | Reason |
|---|---|---|
| a new group row with its own target and refill level; each member counts as some amount of the group | **chosen** | one place for the group target; members in different units add up |
| reuse tags | rejected | tags have many uses; a tag's items do not add up when their units differ |
| substitute links between items | rejected | hard to follow with 3 or more items; no place for a group target |

## Second round: Q1 to Q14 (design draft, PR #730; owner answers 2026-12-26)

| # | Question | Options | Recommended | Owner answer | Reason |
|---|---|---|---|---|---|
| Q1 | the name | A 可互換群組 / B 替代組 / C 同類 | A | **可互替群組**; EN "Interchangeable group" | the owner's own word |
| Q2 | members' own targets | A both stay, "Move the targets to the group" by default / B the group silences members / C members cannot have targets | A | A | no hidden rule |
| Q3 | the group unit | A own unit (份) + "counts as" / B 1 for 1 / C one member's unit | A | A | A covers B; C breaks when that member leaves |
| Q4 | an item in two groups | A one at most / B many | A | A | no double counting; B is easy to add later |
| Q5 | the Pantry list | A a folding group line / B group line plus member lines / C badge and a group-by view | A | A | the group status is the point of the feature |
| Q6 | the Shopping list | A a group line, the person ticks members / B a preferred member / C status only | A | A | buy what is cheap or fresh today |
| Q7 | amount for a picked member | A fill to the target / B just above refill / C always 1 package | A | **C** | owner choice: simple and predictable; the person changes the amount in the cart |
| Q8 | recipes and cooking | A swap at cooking time / B a recipe line may name a group / C no change | A first, B later | **B** | owner choice: a recipe can ask for "葉菜, 1 份" from the start |
| Q9 | non-consumable items | A consumable only / B any item | A | A | the request is about food |
| Q10 | templates | A none at first / B ship four groups / C never | A | A | try the shape on real data first |
| Q11 | group target | A per location / B one per household | A | A | same as items; the go bag needs none |
| Q12 | two editors | A last save wins / B one write per member change | B | **"the same race guard as other entities"** | see below |
| Q13 | MCP | A `groupNeeds` only / B + `suggest_names` / C + a group suggestion tool | A | A | B and C can come with template groups |
| Q14 | when | A after the web PRs / B server now / C before vendor categories | B | **the safer version of B** | see below |

## Final decisions

- **Q8 B (recipe group lines).** A new table `RecipeGroupLine`, so `RecipeItem` and old recipe
  writers stay as they are. Cooking picks the member by expiry, then the largest amount, then
  the name; the person may change it. The amount is divided by "counts as" and rounded up to
  the member's consume step. `consumeRecipes` needs no change. This work moved from "later"
  into the first web release (PR G6).
- **Q12 (race guard).** The app has two real guards today (issue #676): notes
  (`baseUpdatedAt`, `NOTE_CHANGED`) and checkout (`CART_CHANGED`). Groups copy the notes
  guard: every save of a group, member or group stock row sends `baseUpdatedAt`; the server
  writes with a conditional update and refuses a stale save with `ITEM_GROUP_CHANGED`. Adding
  and removing members are per-entry writes. Recipe group lines follow today's Recipe › Items
  tab (latest list plus the person's changes).
- **Q14 (when).** The group server PRs are written right after sub-locations W1b is merged and
  before W2 starts, so the new migration never sits unmerged in the shared local E2E database
  while a web PR is tested. The group web PRs come after the sub-locations and vendor
  categories web PRs.

## Third round: Q15 (owner answer 2026-12-26)

| # | Question | Options | Recommended | Owner answer | Reason |
|---|---|---|---|---|---|
| Q15 | a recipe group line needs more than the chosen member has | A take the rest from the next member / B only the chosen member, down to 0 / C ask for a second member | A | **B** | owner choice: the cook uses only the member the line names; the line shows the gap, and the person may pick another member before Done |

## Fourth round: plan questions (plan PR #731, owner answers 2026-12-26)

| # | Question | Options | Recommended | Owner answer | Reason |
|---|---|---|---|---|---|
| GQ1 | "Move the targets to the group" when the manager has no stock role at some locations | A move only where allowed, list the rest / B refuse the whole add / C a catalog manager moves targets at every location | A | **C** | owner: "the substitute group is household wide, editing it should have the same effect as other catalog entries (item info, vendor, recipe, tags...). so the solution should be C. it's not breaking rules, it's managing the household wide settings." Every group write is a catalog write (`manager`) and applies at every location |
| GQ2 | may sub-locations W2 start beside G2 (no migration) | A yes, once G1b is merged / B no, wait for G2 | A | **A** | only G1a has a migration |
| GQ3 | who sets the group's own target, refill level and "Active at" at one location | A the location rule (`participant` there), like an item target today / B the catalog rule (`manager`) / C either | A | **A** | same as item targets today |

No question is open.


