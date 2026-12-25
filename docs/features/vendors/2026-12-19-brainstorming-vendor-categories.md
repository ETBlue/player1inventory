# Brainstorming: vendor categories

Date: 2026-12-19. Design: [`2026-12-19-vendor-categories-design.md`](2026-12-19-vendor-categories-design.md).
Plan: [`2026-12-25-vendor-categories-plan.md`](2026-12-25-vendor-categories-plan.md).

## The request (owner, 2026-12-19)

> render pill-form vendor list with vendor category e.g. 超市, 量販, 超商, 戶外, ... etc, or
> find some other way to make vendors easier to find. with the vendor list grows, it becomes
> harder and harder to find a specific vendor in the list, especially in pill form. but
> changing the inline layout of the pills make the list occupy large vertical height. any
> good idea?

## Questions asked, and the owner's answers

The questions were asked one at a time, in this order.

| # | Question | Options offered | Owner's answer |
|---|---|---|---|
| 1 | How do we make vendors easier to find? | (1) a category on each vendor, with inline group labels in the list; (2) a one-line category filter row above the list; (3) a search box. Recommended 1 + 2 | Category on each vendor (option 1). The display form was settled in question 4 |
| 2 | Who owns the list of categories? | A: a fixed list built into the app; B: categories the household makes | **A, fixed, built-in** |
| 3 | How many categories can one vendor have? | one (recommended); several | **Several**: "several, if the store belongs to several groups. that's the reality we can't change" |
| 4 | How does a list show the categories? | A: a filter row; B: groups with labels (a vendor with several categories shows in each of its groups); C: both. Recommended A | **B**: "B, as the option could apply to all form of vendor lists: 1. pills 2. vendor switcher of top bar in settings 3. vendor list page in settings". The Pantry vendors view and the Shopping vendor list were added as the default; the owner did not object |
| 5 | Which categories? | 15 proposed first. The owner asked: "would you search on the interntet and find missing categories?" 10 more were found (sources below) | **Keep all 25** |
| 6 | How do existing vendors get their categories? | A: a person sets them by hand; B: the app proposes them from a matching template store; C: B, plus AI agents suggest categories through MCP | **C**: "app proposes plus AI agents suggest categories" |
| 7 | Is the design summary right, and when is it built? | the summary in the design doc, sections 3 to 7 | **Approved**: "design is good. the vendor feature comes after all WIP plans are done." |

## Sources for the category list (question 5)

No official Taiwan classification of store types was found. The list is put together from
these sources and from the stores people use:

- Bnext, Taiwan retail structure: https://www.bnext.com.tw/article/85588/taiwan-retail-industry-product-structure-and-trends
- 104 blog: https://blog.104.com.tw/?p=264441
- Bnext, retail format map: https://www.bnext.com.tw/article/66800/retail-industry-commodity-composition-analysis
- USDA, Taiwan Retail Foods: https://www.fas.usda.gov/data/taiwan-retail-foods
- AmCham Taiwan: https://topics.amcham.com.tw/2018/09/shrinking-supermarkets-a-recipe-for-success/

The 25 categories, their order and examples are in the design, section 3.

## Final decisions

| Topic | Decision | Why |
|---|---|---|
| what a vendor gets | one or more categories from a fixed list of 25 | the owner wants a list that works the same in every household; a real store often fits several groups (question 3) |
| who sets them | a household owner or manager; a member sees them read only | the same rule as every other catalog field |
| how lists show them | groups with a small inline label, in the built-in order; a vendor shows in each of its groups | one form for every vendor list (question 4); an inline label adds little height, which was the owner's concern |
| where | vendor pills, the Settings top-bar vendor switcher, the Settings vendor list page, the Pantry vendors view, the Shopping vendor list | the owner named the first three; the other two list vendors too |
| no category | a last group, "Uncategorized" / 未分類 | old vendors keep working before anyone fills them |
| the template | uses the same keys as the app, from one list in `packages/types`; a template store may have several | one list, so a template store's categories copy straight to a vendor |
| filling old vendors | the app proposes the categories of a matching template store; an AI agent suggests categories through a new MCP tool; a manager accepts or rejects; a rejection is kept | question 6; the same review idea as names and links, so there is no new kind of rule |
| order | built after all work-in-progress plans are done | question 7 |

## Rejected ideas

| Idea | Why not |
|---|---|
| a filter row above the list | it helps only after a tap, and it does not fit the switcher or the Settings list in the same way. The owner picked groups (question 4) |
| a search box | the owner picked categories. A search box can still come later; nothing in this design blocks it |
| categories the household makes | the owner picked a fixed list (question 2). A fixed list also lets the template and AI agents use the same keys |
| one category per vendor | not true for many stores (question 3) |
| hiding a vendor's extra copies | a vendor with several categories would be hard to find in the other groups (question 4) |
