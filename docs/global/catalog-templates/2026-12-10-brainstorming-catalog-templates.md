# Brainstorming: catalog templates, missing names and AI suggestions

Date: 2026-12-10. Design: [`2026-12-10-catalog-templates-design.md`](2026-12-10-catalog-templates-design.md).

## The request

> "As a multi-language family, I want an AI agent to auto-fill item names in the other
> language."

## Questions and answers

The owner's words are quoted where they were given. Other answers are short summaries of
what the owner chose.

| # | Question | Owner answer | Decision |
|---|---|---|---|
| 1 | May item names be sent to an AI service? Whose account pays? | Sending names is OK, but people use their OWN Claude account: the household owner or the user connects their AI agent to the app. | No AI key in the app for now. The person's own agent talks to the app through the MCP endpoint. |
| 2 | Is the current template (85 items) enough to fill names without AI? | Build a more comprehensive item template based on common Taiwan shopping lists. | Template v2: about 400 to 600 common Taiwan items, both names. |
| 3 | Is a bulk "fill missing names" page what is needed today? | It is exactly what they need today. | A "Missing names" page, in both modes, fed by the template first and by AI later. |
| 4 | Should the AI parts work in local mode too? | AI parts are cloud only (local mode is meant to be offline). | MCP suggestions are cloud only. |
| 5 | Only items, or every entity with two languages? | Every entity with two languages: items, tags, tag types, vendors, recipes, shelves, units (`packageUnitNames`, `measurementUnitNames`). | The page and the suggestion table cover all six catalog kinds and both unit fields. |
| 6 | Route: MCP suggestions, or an API key in Settings? | **"Option 1 now, option 2 later"**. | MCP suggestions now. The API-key route later, writing into the same review list. |
| 7 | Who may send suggestions, and who may approve them? | **Anyone sends, manager approves.** | Any household role's agent may send. Only owner or manager approves (the same right as editing a name). A member sees the list read only. |
| 8a | (after "your design looks good") Data for health questions | Add a Wikidata URL (or a similar source) to each template item, so an agent can answer "what's good for my digestive health among the low-stock goods?" without web searches. Set up tags on template items, especially the composition tags the owner keeps by hand. | Template items carry source links and composition tags. The MCP answers return tags and source links. |
| 8b | Composition: a built-in tag type, or a new entity? | "I want to know if an ingredient has anti-inflammation chemicals like omega-9 in olive oil, but that kind of information may not be officially written in the nutrition facts. How to achieve this?" | A tag type (see *Composition* below). |
| 8c | Stores in the template | Include common Taiwan supermarkets and stores, and link items to stores and composition, so households do not build the relations themselves. | `TemplateVendor` gets a kind; items link to stores by kind. |
| 8d | Later work | AI-assisted item creation that fills vendor and composition relations and names for a new item. | Phase 3, through the same review list. |
| 8e | The field name | "Shall we rename the wikidata url field, as it might be URLs to other sources?" | Yes: `wikidataUrl` becomes a list, `sourceUrls` (see the design, section 5). Owner to confirm the shape. |
| 9 | How should store links work? | **"Pick your stores"**: "Add from template" asks which stores the household uses, then links items by kind (food to the chosen supermarkets, personal care to the chosen drug stores, ready meals to the chosen convenience stores), plus a few fixed links where it really matters (for example Costco bulk items). | As answered. |
| 10 | Is "Add from template" cloud only too? | "Add from template" (no AI) works in **both modes** (the template ships in the app); AI parts are cloud only. | As answered. |
| 11 | Which composition tags? | **Read the owner's existing tags AND propose a list.** | The main session read the owner's dev database (read only). The list is below. The design proposes a list that keeps these tags and adds a few. |
| 12 | (after reading the first list) | "For the composition list, can you find data from some other trustworthy sources and replace my hand-made tags with them?" | The design's section 6.4 now holds 34 tags with standard names (FAO INFOODS tagnames, FDC nutrient ids, TFDA terms) and an inclusion rule per tag, from the TFDA claims rule, EU Regulation 1924/2006, Codex CXS 243-2003 and EFSA, or marked as a proposal. Section 6.4.5 maps each hand-made tag; section 6.4.6 adds a replace step that changes nothing until a manager confirms. |

## Second round: answers to the design's open questions (2026-12-10)

The owner read the first design (PR #597) and answered its open questions. The owner's words
are quoted as given.

| # | Question (short) | Owner answer | Decision |
|---|---|---|---|
| Q1 | `sourceUrls` replaces `wikidataUrl`? | "yes your proposal is great" | Approved, then changed for Q4: vendors need links whose kind cannot be read from the host. One link shape for every entity, `{ url, kind? }` (design section 5.1). The expand and contract steps stay |
| Q2 | The inclusion rules | The owner did not understand the question. The main session explained it: are the official per-100 g "as sold" levels OK (for example yoghurt, 121 mg calcium, misses Taiwan's 180 mg), and is one level ("source of") enough or is a second "high in" level wanted? | Then answered (below, "Q2 answered") |
| Q3 | The list of 34 | "the tag list looks good" | It is the initial NUTRIENT list (same 34, same rules and sources) |
| Q4 | The store list | "義美 has physical stores in multiple places, also an online shopping platform. For online/physical compound stores like 義美 / Costco / Nitori…, can we add the URL of its official online shopping platform as well as its 門市據點 list to the template? So when the user wants to check product detail, find the nearest store, or decide whether to buy online or in a store, the AI agent can start from the links and save web searches. Would you add more 麵包店 like 一之軒 or Yamazaki to the built-in vendor list?" Also: "**Exclude Chinese-funding-related stores (e.g. Shopee) from the template.** The user adds such a vendor themselves if they want it." | Vendor links with a kind: `website`, `online-shop`, `store-list`. A researched store list with links and an ownership check; a "left out" table with reasons and sources (design section 6.6). Bakeries added, with a `bread` shopping kind |
| Q5 | "Add from template" stocks items at the active location? | "allow the user to choose whether to also stock them at the active location" | A checkbox, off by default. On: 0 stock, with the template's target and refill level |
| Q6 | Rejected suggestions kept 30 days | "ok. but where will the user see them?" | A "Rejected" filter next to "Waiting" on the Missing names page, with Restore; deleted after 30 days. The owner then said "ok" to this |
| Q7 | A backup with an `http://` link | "drop the link, because I didn't actually use the link field." | Dropped on restore; the batch is not refused |
| Q8 | Source links on tags | "it would be great to have source links for the nutrient tags in the template, since the data comes from a trusted source; the source is worth saving so the AI agent can start from there. But do you still think nutrients as tags is a good fit, considering the 功效 below? The nutrient tag now carries more meaning than a tag." | Nutrients and effects become their own entities (N1 below) |
| Q9 | One activity row per approve click | "ok" | As designed |
| Q10 | Suggestions in the other language | "can we have suggestions for any non-active language? If I'm in EN the app suggests TW and vice versa." | The design already suggests whichever language is EMPTY, in both directions, whatever the app language. Now said explicitly. A TW text equal to the EN text is accepted only for vendors |
| Q11 | Rename matching tags by default | "yes, but let the user choose whether to rename existing tags" | A per-row choice in the preview ("Use the template names" / "Keep my name"), with one "for all" toggle |
| Q12 | Where the `‼️` marks go | "the functionality of ‼️ is actually covered by 功效. Since I have leaky gut syndrome, I always look for anti-inflammation nutrients when deciding what to cook or eat. The ‼️ marks are all for nutrients that may enhance inflammation. Another user with a different health issue may want to look into other 功效 when choosing their food." | No personal "My food choices" tag type for the marks. The effect filter replaces them. The owner's health context is recorded here only as the product reason |
| Q13 | A `mergeTags` mutation | "yes, performance matters!" | Server mutations that merge and convert in ONE transaction: `mergeTags`, `mergeNutrients`, `convertTagsToNutrients` |

### Q2 answered

After the plain explanation, the owner answered:

> "Can we provide the raw value and the cited limit as a suggestion, and let the user choose
> to accept the limit or not? The 'high in' level could also be a suggestion. So both
> 'contains or not' and 'high in' become suggestions that the user can view and choose to
> adopt."

Decision (design section 10.3.5):

- The template never links an item to a nutrient on its own. For each template item and
  nutrient it carries the raw amount per 100 g or 100 mL as sold, with its data source link.
  Each template nutrient carries its cited limits ("contains" and, where one exists, "high
  in"), with the rule source.
- The app shows the amount next to the limits and SUGGESTS a link: "contains", or "high in"
  when the amount passes that level. The person accepts or declines each one.
- "High in" is a level on the Item → Nutrient link (`level: contains | high`), not a second
  nutrient. A declined suggestion is stored as `level: declined` so it does not come back.
- The suggestions are reviewed in "Add from template" (a "Nutrients" step for new items, and
  a section for the household's existing items that match the template) and on the item's
  Nutrients tab.
- The raw amount is stored in the template AND on the accepted link, so the AI agent reads
  it without the template. The limits are copied to the household's nutrient rows.

### New request: effects (功效)

> "can we have a list of 功效 linked to nutrient tags? For example 多酚 has the effect 抗發炎,
> 膳食纖維 促進排便, 組織胺 促進發炎. The user can filter items by 功效 via the item list
> toolbar, and can ask the AI agent for a shopping list based on one or more 功效. Users get
> their own food choices based on the effect of the nutrients of a product."

The main session asked two questions. The owner decided:

| # | Decision |
|---|---|
| N1 | **Nutrients (成分) and Effects (功效) are their own entities**, not tags. Nutrient: EN and TW names, a standard id (INFOODS, FDC), links, the inclusion rule. Effect: EN and TW names, a short description. A Nutrient → Effect link with a **direction** and its own source links. An Item → Nutrient link. The composition tags are CONVERTED into nutrient links by a step with a preview, which reads the household's real tags when it runs, in one server transaction |
| N2 | **One effect, two directions.** For example one effect "Inflammation 發炎"; each nutrient link says lowers ↓ or raises ↑. The toolbar gets an effect filter: "發炎 ↓" lists the items with a nutrient that lowers it and MARKS the items with a nutrient that raises it. An item's effects are DERIVED from its nutrients, never stored on the item |

The design then decided (for the owner to check, open questions Q16 to Q21):

- The direction set is only `lowers` and `raises`. Each effect is named so that one of the
  two fits (design section 10.4 explains why no third direction is needed).
- Each link has an evidence level: `authorised` (EU Regulation 432/2012 or a TFDA 健康食品
  function), `review` (a systematic review or meta-analysis), `mixed` (the studies disagree or
  are weak), `household` (added by the household).
- The data is per household, copied from the template with a `templateKey`, like the
  catalog. A household may add its own effects and links.
- A visible caution line: effects are what the sources report, not medical advice.

### Phases, re-cut

Phase 0 links (items and vendors); phase 1 template v2, "Add from template", Missing names;
phase 2 MCP name suggestions; phase 3 nutrients and effects; later AI item creation and the
API-key route. The phase 3 server can start right after phase 0 if the owner wants the effect
filter sooner (open question Q19).

## Third round: answers to Q1 and Q14 to Q21 (2026-12-10)

The owner's answers, given on 2026-12-10, and what the design now says. Design sections in
brackets.

| # | Owner answer (2026-12-10) | Decision |
|---|---|---|
| Store list | Search the web for the common chain bakeries in Taiwan, including 馬可先生. No official URL: leave the url empty, never invent one. Use the official sites the owner found: 一之軒 https://www.ijysheng.com, Yamazaki https://www.yamazaki-bc.com.tw, 愛買 https://www.fe-amart.com.tw, 楓康 https://www.supermarket.com.tw | Added 馬可先生, 統一多拿滋 (Mister Donut), 多那之, 樂田麵包 (no URL), 起士公爵 (no URL); 85度C and IKEA moved in. Left out 可頌坊 (Shanghai headquarters), 原麥山丘 (no Taiwan store found), 不二家 (not one chain in Taiwan). The owner's four URLs are used, with the store lists and online shops found on those sites (6.5, 6.6) |
| Q17 | "Chinese funded" rule: Hong Kong after 1997 counts as China. A company run from Hong Kong for Asia whose GLOBAL headquarters is not in China (for example IKEA) is judged by its global headquarters. Re-check every store | Watsons out (Hong Kong parent and head office). city'super out. IKEA in (owner's example). 85度C in (run from Taiwan; no China owner found). The 統一 group in. 楓康's Shopee shop link left empty. A table gives the result per store (6.6.0) |
| Q1 | "Should the link shape be more general, not limited to stores?" | Yes: one `{ url, kind? }` shape for every entity with links, and one kind list per entity in `LINK_KINDS`. Recommended: no free label, no field per source, no links on tags; recipe links later (Q26) (5.1.1) |
| Q14 | 3 vendor link kinds are enough for now. Write how to add a kind later, safe for old web bundles: an unknown kind shows as a plain link | `kind` is a string, not an enum. Readers show an unknown kind as a plain link; a write keeps a kind it did not change; imports keep it as text (5.1.2) |
| Q15 | "In onboarding, does the user already have an active location chosen?" Find out from the code, both modes | Local: always ("My Home", seeded on populate). Cloud: the first location once the list has loaded, but a person with no location can reach onboarding. Today's onboarding already stocks every picked item at "My Home". The box is on by default in onboarding when an active location exists and the person may write stock there; hidden otherwise (7.3.1) |
| Q16 | Built-in nutrient and effect data is evidence based and can never be changed by a user. A household can have its OWN version of a row (an override) for new science the app does not follow, and can restore the built-in value at any time | Built-in data moves to code (`packages/types/src/reference/`), the same in every household. One `ReferenceOverride` table holds household versions; restore deletes the row. A built-in change since the household version was made is flagged, never applied on its own. Managers edit; the MCP gives both values (10.2) |
| Q18 | "Is there an official professional name to follow for 'Inflammation markers' vs 'Inflammation'?" Research MeSH, EFSA / FDA, TFDA | No food law names it. MeSH "Inflammation" is a disease process; EFSA's own words are "inflammatory markers" and "markers of inflammation"; PubMed uses "inflammatory markers" almost ten times more than "inflammation markers". Recommended EN "Inflammatory markers", TW 「發炎指標」. FDA wording not checked (10.4.3) |
| Q19 | Yes, ship the phase 3 server early | Release G right after A, in parallel with C (4, 12) |
| Q20 | When a list is filtered by "inflammation ↓", items that RAISE inflammation are hidden. Write the exact rule, including an item with both | "E ↓" keeps items with a lowering link and no raising link. An item with both is hidden, but counted under the filter with "Show them". This last part is a recommendation, open question Q22 (10.11.1) |
| Q21 | Yes, mixed evidence counts, but the UI tells the user the evidence coverage (a mark or a count per level) and lets them judge | Each badge shows the strongest level as a word; a line counts the items per level; a "minimum evidence" choice in the filter menu; the MCP gives the same counts (10.11.2) |

**New open questions** (design section 15): Q22 (the "both ways" item), Q23 (a cloud `member`
in onboarding), Q24 (IKEA's Hong Kong franchisee), Q25 (楓康's Shopee link), Q26 (recipe
links), Q27 (names in a household version).

**Rejected in the third round:**

| Option | Why rejected |
|---|---|
| Each household gets an editable copy of the nutrient and effect data (the second round's design) | The owner: built-in data is never changed by a user. A copy also never gets later fixes |
| A household version silently replaced when the built-in data changes | It would undo a household's choice with no notice. The change is flagged instead, and the person chooses |
| A "net" score for an item that lowers and raises the same effect | A count of nutrients is not evidence |
| A GraphQL enum for link kinds | An old bundle would fail on a kind it does not know |

## Fourth round: answers to Q22 to Q27 (2026-12-10)

| # | Owner answer (2026-12-10) | Decision |
|---|---|---|
| Q22 | An item that both lowers and raises the filtered effect is NOT simply hidden. Show it in a different visual style or in a separate section of the list, with an explanation of why it is there (which nutrient lowers, which raises). Design it concretely | Three groups per pick: main list, "Both ways", hidden. A flat list gets a "Both ways" section at the end, with a heading and an intro. A grouped list keeps the item in its group, at the end, with a "Both ways" label strip and a group line. Every such card has the line "Lowers: … Raises: …" (TW 「降低：…。提高：…。」) with the evidence levels. The filter line counts the section on its own. `minEvidence` applies to both directions. The MCP answers `main` and `bothWays` (design 10.11.1, 10.11.2, 10.14) |
| Q23 | As recommended | A cloud `member` in onboarding skips the template steps, sees "Only a household owner or manager can add items from the template." and "Continue" (design 7.3.1) |
| Q24 | As recommended | IKEA is in, also with a Hong Kong franchisee; rule part 2 judges the brand's global headquarters (design 6.1, 6.6.0) |
| Q25 | As recommended | 楓康's online-shop link stays empty (its only online ordering is a Shopee shop) (design 6.6.0) |
| Q26 | As recommended | Recipe links later, in a small design of their own, kinds `source` and `video` (design 5.1) |
| Q27 | As recommended | A household version may replace the names of a built-in nutrient or effect, as display names; the built-in names stay and the MCP gives both (design 10.2.2, 10.8) |

**No open question is left** after this round.

**Rejected in the fourth round:**

| Option | Why rejected |
|---|---|
| Hide "both ways" items with a count and "Show them" (the third round's recommendation) | The owner: not simply hidden |
| Only a different style in place | A colour alone fails a11y and gives no reason; the owner asked for an explanation |
| A separate section also in grouped lists | It would pull items out of their shelf or vendor group |
| A collapsed section, closed by default | Too close to hidden |

## Fifth request: emergency supplies (防災物資) (2026-12-10)

**The request** (owner's words): "feature request related to the catalog template: there's
another scenario when preparing for EDC / bail out bag or home emergency supplies in case a
natural disaster (typhoon, lost of power, flood, fire... etc.) or a war occurs. would you
search on the internet for the 防災物資 recommendation for Taiwanese? I remember our
government has provided a website, and other 民防 related organizations like 黑熊學院 also
provide some checklist. it would be great to have those 防災物資 in our template"

Design: [`2026-12-10-emergency-supplies-addendum.md`](2026-12-10-emergency-supplies-addendum.md).

**What the research found** (2026-12-10):

| Source | Found |
|---|---|
| 國防部全民防衛動員署, 《臺灣全民安全指引》, https://prepare.mnd.gov.tw | Two official checklists, on the web and in a printable PDF: 日常居家儲備 (household, at least 7 days, water at least 3 L per person per day) and 緊急避難包 (per person, at least 1 to 3 days, water 2 × 600 mL). Check every 6 months. The zh page says keep disaster supplies apart from daily ones; the English guide says "rolling stockpile" |
| 內政部消防署 | The 「緊急避難包必需品」 text and poster, read on a 新北市林口區公所 copy: 3 days of food, 3 L of water per person, 5 groups plus shoes, check at least every 6 months. Not found on nfa.gov.tw itself |
| 黑熊學院 (Kuma Academy) | No free checklist found (its site gave no text to a fetch). Only a paid kit, 「防災必BEAR盒 LIGHT版」, NT$1,380, 11 items, read through a news report (NOWnews, 2025-06-17) |
| 壯闊台灣 (Forward Alliance) | No list found |
| Ready.gov (foreign) | Basic kit and additional items; 1 gallon per person per day |
| 農林水産省 (Japan, foreign) | The stock guide (2019-03) exists; its chapters gave HTTP 403, so not used |

A news report (TVBS, 2025-11-28) said "2 L per person per day" for the guide; the guide's own
page says 3 L. The addendum uses 3 L.

**Result:** 98 rows in 10 groups (88 new, 10 already in the template), each with its sources,
packs, sourced amounts, whether it expires and whether it is food.

**Recommendations, for the owner (Q30 to Q41 in the addendum, section 6):**

| Topic | Recommendation |
|---|---|
| Where the stock lives | A go bag is always its own Location. The home stockpile asks: a new location (default) or the active location |
| How it is added | A "pack" step in Settings › Add from template: it creates the location, ticks the pack's rows, computes targets for the number of people (and days), and stocks every row at the new location |
| Targets | Computed once from sourced amounts (water); 1 package per person for food rows with no sourced amount; tools 1 per bag, not consumable |
| Expiry | `expirationMode: 'date'` and a 90-day warning on rows that expire; the person types the printed date per location |
| Tags | A new category branch "Emergency supplies 防災用品" with 6 child tags for the non-food groups |
| Plan | New format fields in T1a (task T1a.7), the rows as a T1b "emergency" batch, the pack flow as a new PR T4 after T2. No server change |

**Rejected options:**

| Option | Why rejected |
|---|---|
| Tags only, stock at the active location | A tag belongs to the item, not the place: the bag's water and the kitchen's water would be one stock row with one date |
| One bag location for the whole household | The sources say one bag per person, carried by its owner |
| Live scaling of targets by household size | The app has no household size. Cloud members are not all the people, and local mode has no members |
| A new `shopping` kind for emergency goods | Today's kinds (`food`, `personal-care`, `household`) already cover every row |
| Kuma's kit items as amounts | A news report about a product is not a recommendation with amounts |

## Sixth round: sub-locations (bags inside bags) (2026-12-11)

Design: [`2026-12-10-emergency-supplies-addendum.md`](2026-12-10-emergency-supplies-addendum.md),
section 8.

**The problem** (owner's words, shortened): a modular go bag holds mini bags grouped by
category (power, first aid, …), like the 京品源 ATLAS kit. The owner forgets what is in each
mini bag and opens each one to check. Mini bags need their own stock status, but a full
location with its own members for each mini bag is too much. The owner also needs to know
which mini bag is in which backpack, and a backpack moves (house → car).

**What it replaces:** the main session's earlier idea "one location per bag; the go bag is a
location; the home stockpile is a location or rolling stock" (addendum 4.2, option 3).

**Decision: a sub-location is a location with a parent.** It has no members of its own;
access comes from its top location. Its stock, expiry, log and notes stay with it. Moving a
bag (or a backpack with its mini bags) changes its parent, and the whole tree moves.

| Option | Result | Why |
|---|---|---|
| A. Sub-location (a location with a parent) | **Chosen** | All per-location stock code works as it is |
| B. A new "container" entity with its own contents list | Rejected | A new table, new screens, and most of the stock code changed |

**Questions and owner answers:**

| # | Question | Owner answer | Why |
|---|---|---|---|
| Q42 | How do the switcher and Settings › Locations show the tree? | A foldable, indented tree, folded by default, in both. Drag still reorders. Moving INTO another location is "Move to…", not drag | Drag-into is easy to get wrong on a phone, and it changes access |
| Q43 | Depth limit? | A household setting, default 4 levels under a top location, range 1 to 8, changed by the owner or a manager. It cannot go lower than the deepest tree; the setting names that tree ("Go bag is 3 levels deep") | Households differ; a limit keeps the tree readable |
| Q44 | How is stock counted with bags inside? | Each person picks, per location, "including bags inside" (total) or "this location only", a view preference saved per person (like `LocationPreference`). The total view shows the total, and per bag when the item is opened. Targets live on the bag; the parent's status is "all bags OK" | One target per place, no double counting |
| Q45 | Can a bag move to another top location? | Yes, only for an `organizer` at both. The dialog shows who gains and who loses access | Access comes from the top location, so a move changes access |
| Q46 | Where is "Move to…"? | A quick action on the location page, two taps | A bag moves often (house → car) |
| Q47 | Promote a sub-location, or put a top location inside another? | Both allowed. On promotion a dialog shows the members it had through its parent and lets the person change them | A promoted location needs members of its own |
| Q51 | Category icons? | Built-in emergency categories get a fixed icon, always next to the name (tags, filters, the by-bag view, onboarding). People may pick an icon for their own tags. Option A: a hand-picked set of about 80 to 120 lucide icons, grouped and searchable in EN and TW; the stored value is the icon name | lucide is already in the repo; no new package. The name lets a bigger set come later |

**Rejected for Q51:**

| Option | Why rejected |
|---|---|
| The full lucide set (about 1500) | Hundreds of KB more to download; EN-only search |
| Free emoji | Looks different on each platform; does not match the line icons |

**New questions:** Q52 to Q61, in the addendum, section 8.5 (answered in the seventh round) (carts, the active location,
Shopping and Cooking in a bag, checkout on the total view, expiry roll-up, the by-bag view,
notes, deleting a parent, live updates, local mode).

**Plan:** sub-locations are a separate feature with their own design and plan, not written
yet. The catalog templates plan has a "not planned yet" note.

## Seventh round: answers to Q30 to Q41 and Q52 to Q61 (2026-12-11)

Design: [`2026-12-10-emergency-supplies-addendum.md`](2026-12-10-emergency-supplies-addendum.md),
sections 6, 4.5 and 8.4 to 8.7. Q48 to Q50 and Q62 were about delete and close icons; they
are recorded in the design guide (#614, #615).

| # | Question (short) | Owner answer | Decision and why |
|---|---|---|---|
| Q30 | Go bag its own location; home stockpile "new or active location"? (owner yes in the eighth round) | "with the sub-location feature, this question doesn't matter anymore. right?" | **Proposed by the main session, waiting for the owner:** it still matters a little, because a pack still needs a "where" step. The pack asks: a new location (default for a go bag), a new sub-location inside an existing location (for example a go bag inside House), or the active location (a home stockpile option) |
| Q31 | One location per bag? | "one location or sub-location per bag" | Each bag is a location or a sub-location |
| Q32 | Home stockpile: 7 days by default | as suggested | 7 days, the person may change it |
| Q33 | Water 3 L per person per day; home water in litres | as suggested | as suggested |
| Q34 | Food: 1 package per person | as suggested | as suggested |
| Q35 | A 90-day warning | "can we let user configure the warning themselves? just use the existing warning settings for each item. just that for emergency supplies (go bag location or sub-location), the warning can be configured to be rendered along with the location name (e.g. a ! icon in the household list view when a go bag item is expiring or the stock is unchecked for a long period of time)" | No fixed 90 days: the existing per-item setting (`expirationThreshold`). New per-location option "show warnings with the location name": a `!` beside the location name when an item there is expiring or its stock has not been checked for a long time (the `lastCheckedAt` idea of `isStockStale`). Open: Q63 to Q65 |
| Q36 | Care groups off by default | as suggested | as suggested |
| Q37 | The "Emergency supplies 防災用品" tag branch | as suggested | as suggested |
| Q38 | Packs only in Settings | as suggested | as suggested |
| Q39 | A 6-month reminder and "move to kitchen": later | "I'm considering 'move to another location' feature for item stock. let's document it and talk about it later." | A later idea: move an item's stock from one location to another (for example go bag → kitchen, for rotation). Not designed yet |
| Q40 | Research outdoor and hardware stores in the batch | as suggested | as suggested |
| Q41 | Leave out foreign-only and unverified items | as suggested | as suggested |
| Q52 | A cart when its location becomes a sub-location | as suggested | The cart stays with its location |
| Q53 | The active location after a move | as suggested | It stays active while the person has access; else another location, said once |
| Q54 | Shopping and Cooking inside a sub-location | "yes, but on a parent's total view, it's a configurable preference for user to see sub-location info in pantry/shopping/cooking" | Yes. A per-person view preference on the parent's total view: show or hide the sub-location name on each line in Pantry, Shopping and Cooking. **Corrected in the eighth round:** it hides or shows the bag items, the Q44 switch |
| Q55 | Checkout on the total view | as suggested | Stock goes to the bag with the target; the person picks if several |
| Q56 | Expiry roll-up | "let user choose if she wants to show warning from sub-locations" | A per-person preference on the parent: include the warnings of its sub-locations, or not |
| Q57 | A "by bag" view | "for the first iteration, we can let user simply switch to sub-location to see the 'by bag' view, instead of creating a new view in the app. if it turns out that the standard sub-location view is not enough, we can consider adding the 'by bag' view in parent location later" | No "by bag" view in the first version. The person opens a bag to see what is in it. A "by bag" view on the parent is a later idea |
| Q58 | Notes on a sub-location | as suggested | Everyone with access to the top location; notes move with the bag |
| Q59 | Deleting a parent | as suggested | The confirm lists the bags; default: move them up one level |
| Q60 | Live updates and roles | as suggested | The top location's members; a bag's `STOCK` event refetches the parent's total views |
| Q61 | Local mode | as suggested | Same tree and views; moves only move the location |

**New questions** (addendum section 8.7): Q63 (does a pack fill `expirationThreshold`?), Q64
(who sets "show warnings with the location name"?), Q65 (how many days count as "not
checked"?), Q66 (does a parent's `!` include its bags?).

## Eighth round: Q30, Q63 to Q66, and refined Q35 and Q54 (2026-12-11)

Design: the addendum, sections 4.5, 6, 8.5 to 8.7.

| # | Owner answer | Decision and why |
|---|---|---|
| Q30 | as proposed | The pack's "where" step: a new location (default for a go bag), a new sub-location inside an existing location, or the active location |
| Q63 | as suggested | A pack fills no new `expirationThreshold`; only a value the template already has |
| Q64 | as suggested | The warning switches are set once per location, by an `organizer` (local mode: anyone) |
| Q65 | as suggested | "Not checked" uses the location's own days: default 180, range 1 to 365 |
| Q66 | as suggested | A parent's `!` includes bag warnings only when the person includes them (Q56); for all three switches |
| Q35 (refined) | "for each location or sub-location, user can turn on/off warnings for expiring / not checked / low stock. (added: low stock warning)" | Three switches per location. Low stock uses the app's rule `getStockStatus` (`packages/types/src/quantity.ts`): `error`, below the refill level, shows the `!`; exactly at the level (`warning`) does not, because the owner said "below" |
| Q54 (corrected) | "I mean user can configure if sub-location items are rendered along with parent location items. it's about hiding sub-location items from the whole location view, not just toggling the bag names." | The main session: yes, and it is the same switch as Q44, the per-person, per-location "Include bags inside" / "This location only". With "This location only", items stocked only in bags do not appear in the parent's Pantry, Shopping and Cooking, and the counts are the parent's own. With "Include bags inside", bag items appear, counted in the totals, and each line names its bag. Q44 and Q54 are one preference |

**When the two choices conflict:** with "This location only" and bag warnings on (Q56), the bag
warnings still show as the `!` beside the parent's name, because the person chose them; the bag
items stay hidden from the lists. Not a new question. **Changed in the ninth round:** bag
warnings are hidden too.

No question is open after this round.

## Ninth round: bag warnings follow the bag items (2026-12-11)

Design: the addendum, sections 4.5, 8.5 (Q56), 8.6 and 8.7 (Q66).

The owner's words: "for location preference: if user chooses 'this location only', the
warnings and the items from sub-locations are all hidden. because the warnings come from
items, so if items are hidden, warnings should be hidden too".

| Choice on the parent (Q44, Q54) | Bag items | Bag warnings (lines and the parent's `!`, Q66) |
|---|---|---|
| This location only | hidden | hidden |
| Include bags inside | shown | the person's Q56 choice: shown or hidden |

**Decision:** this replaces the eighth round's "when the two choices conflict" note. Q56 stays,
as a choice that applies only with "Include bags inside". It is still useful there: a person may
want to see the bag items in the lists but not have the parent marked with a `!` for them. So
no new question.

No question is open after this round.

## The owner's tags, as read on 2026-12-10

> **Read from the DEVELOPMENT database, not production.** The real tags may differ. So the
> mapping in the design (section 6.4.5) is only a default. The replace step (section 6.4.6)
> reads the household's own tags when it runs, in the mode and household it runs in.

Names as stored. `‼️` marks things the owner wants to limit. None of the `composition` tags
have a TW name yet.

| Tag type | Count | Tags |
|---|---|---|
| `composition` | 17 | Natural antioxidants; fatty acids; proteins; Carbohydrates; ‼️biogenic amines; Omega-3; Omega-9; ‼️Animal proteins; polyphenols & Flavonoids; ‼️Omega-6; Plant-based Proteins; Tocopherols (Vitamin E); Ascorbic Acid (Vitamin C); Carotenoids; Whole-Food Plant Carbohydrates; ‼️Refined Carbs; TEST (ignore) |
| `Usage` | 29 | vegetables - Root / Leafy / fruit / Stem; Emergency supplies; Pandemic prevention; first aid; prepared (shelf stable); cooked (ready to eat, fresh); nuts; Legumes; plus the template category tags (Food & Dining 飲食, Health & Beauty 個人衛生與保健, household 家庭日用, snacks 零食, Sweets 甜點, Oral health 口腔保健, seasonings 調味料, produce 生鮮, cleansing 個人清潔, cleaning & sanitizing 環境清潔, kitchen supplies 廚房用品, personal care 個人保養, Supplements 保健食品, meat 肉類, mushrooms 菇類, grains 穀物主食, Fruits 水果, Drinks 飲料) |
| `food and drink` | 1 | dairy |
| `preservation` 保存方式 | 3 | refrigerated 冷藏, frozen 冷凍, room temperature 常溫 |

Two facts from this list shape the design:

- The owner renamed the template type "Category" to `Usage` and lower-cased some tags. So
  matching by name must ignore case, and a tag can match even when its type has another
  name.
- The `‼️` mark is the owner's own judgment. It is not a fact about the food. The template
  must not copy it, and matching must ignore it.

## Composition: why a tag type (first round; replaced by N1)

The owner asked how to know that olive oil has omega-9 when the nutrition label does not say
so. The answer has two parts.

1. **Store facts, not health claims.** "Olive oil contains oleic acid (omega-9)" is a fact
   that a food composition database lists. "Olive oil is anti-inflammatory" is a health
   claim, and it depends on the amount, the person and the study. The app stores the first
   kind only.
2. **Take the facts from food composition databases, not from labels.** A label lists only
   what the law asks for. These databases list much more:

   | Source | What it gives |
   |---|---|
   | USDA FoodData Central | the full fatty acid profile (for example 18:1 oleic acid, which is omega-9), vitamin E, vitamin C, carotenoids, fiber |
   | Taiwan TFDA food composition database (食品營養成分資料庫) | the same kind of data for local foods |
   | Phenol-Explorer, FooDB | polyphenols and flavonoids |
   | Wikidata | links to the entries above by id, and the names in many languages |

The item stores the tag (a fact at the compound level) and a link to the source. An AI agent
reads both and does the reasoning ("which of these helps digestion?"), and it can cite the
source. The owner's tags already work this way, so a tag type fits. A new entity is needed
only if the app ever stores amounts per item (grams per 100 g), and nobody asked for that.

## Decisions

- **Phases** (first round): 0 source links; 1 template v2 and the "Missing names" page (both
  modes); 2 MCP suggestions (cloud); 3 AI-assisted item creation (later); 4 the API-key route
  (later). Re-cut in the second round (above): 3 is now nutrients and effects.
- **The review list is the one place** where every suggestion waits for a manager: from the
  template, from the MCP, later from an API key.
- **A suggestion fills only an empty language.** It never replaces a name a person wrote.
- **Matching existing tags and vendors** ignores case, surrounding spaces and a leading
  emoji like `‼️`, in either language. It never creates a duplicate. The person sees the
  matched and new rows before anything is written.
- **Template items are generic** (milk, not one brand of milk). Every nutrient on a
  template item must point to a source. No guesses.

## Rejected options

| Option | Why rejected |
|---|---|
| An API key for an AI service, stored in the app, now | The owner wants each person to use their own Claude account. It stays as phase 4. |
| AI names in local mode | Local mode is meant to work offline (answer 4). |
| A suggestion overwrites a set name | A person's own name must win. The review list fills empty languages only. |
| Composition as a new entity with amounts | No one needs amounts. (First round. In the second round nutrients DID become an entity, for the effects, but still without amounts.) |
| Composition as a tag type (first round's choice) | Replaced by N1: with effects, a nutrient carries names, ids, links and directed effect links, more than a tag can hold. |
| A personal "My food choices" tag type for the `‼️` marks | Replaced by the effect filter (Q12). |
| A plain list of URLs for links | A vendor's online shop and store list are often on the same domain, so the kind cannot be read from the host (Q4). |
| Stores with PRC funding in the template (for example Shopee) | Owner rule (Q4). A household adds such a store itself. |
| Health claims ("anti-inflammatory") as tags | They are not facts about the food. The agent reasons from facts and cites the source. |
| Keep `wikidataUrl` and add more URL fields | Each new source would need a new field. One list serves every source. |

## Facts checked against the code while writing the design

| The brief said | What the code shows (2026-12-10, `develop` at `f516452b`) |
|---|---|
| The template has 136 entries and no vendors | `apps/web/src/data/template.ts` has 2 tag types, 28 tags, 85 items and 19 vendors (134 rows). Onboarding already offers the vendors (`TemplateVendorsBrowser`), but it does not link items to them |
| Name suggestions from the template, "in the forms while typing", are new | They exist since catalog names PR 6 and the template fill form (`lib/templateSuggestions.ts`, `TemplateSuggestions`). Only the bulk page is new |
| Approval writes the activity log "through the normal writers" | A single catalog name edit records no activity today. Only imports record one (`IMPORT`). The design adds one row per approve call (`NAMES_FILLED`) |
| `suggest_names` can be an MCP tool like the others | The read tools run GraphQL queries through `runQuery`. The household pin holds only for a query (`lib/mcp/context.ts`), so `suggest_names` calls a server function instead of a GraphQL mutation |

## Composition tags from sources (answer 12)

| Finding | Source | Effect on the design |
|---|---|---|
| Taiwan allows "source of" and "high" claims for only 23 nutrients. DHA and oleic acid are not among them | TFDA claims Q&A, A4.2, A5.13, A5.17 | This is why an olive oil label never says "omega-9". Fatty acid tags use the EU rules instead |
| Taiwan's "source of" level (表四) gives absolute numbers per 100 g and per 100 mL, for example fibre 3 g, vitamin C 15 mg, calcium 180 mg | TFDA claims rule, draft tables (2023) and Q&A (2024-09-26) | The rules of the 23 nutrients. The final text must be checked in the plan |
| A probiotic needs a named strain with a shown benefit; a fermented food is not one by itself | ISAPP 2014 and 2021 | The tag is "Live cultures", with the Codex count for yoghurt (10^7 cfu/g) |
| No legal level exists for polyphenols, lycopene, lutein, glucosinolates, biogenic amines or caffeine | none found | Rules for these are proposals, marked in the table |
| The owner's `‼️` marks and the two carbohydrate judgment tags are not facts | – | Kept by default: the mark stays in the name; the two judgment tags move to a personal tag type. Nothing is deleted without the owner's choice |

## Research for the second round (2026-12-10)

Two research passes, read by the design (sections 6.6 and 10.4). The sources are listed there.

| Finding | Effect on the design |
|---|---|
| 家樂福 Carrefour became 萬家福 / 樂家康 on 2026-07-01 (統一 group); 大潤發 RT-Mart became 大全聯 (PX Mart, 2022); 愛買 was NOT sold to PX Mart; Jasons became Mia C'bon; 頂好 went to Carrefour; OK mart belongs to 三商家購 since 2026-03-27 | The store list uses today's names. The old names are in the "left out" table with the reason |
| Tencent held 17.6% of Sea Ltd (Shopee's parent) on 2025-03-31, with 0% voting power since 2022 (Sea Form 20-F) | Shopee left out, as the owner asked |
| city'super's Hong Kong parent is 65% owned by a group led by China Resources (a PRC state-owned group) since 2021 | Left out by default; the owner decides |
| Watsons (CK Hutchison, Hong Kong) and IKEA Taiwan (run by DFI Retail, Hong Kong based) have no mainland PRC owner found | The owner decides whether a Hong Kong owner counts (open question Q17) |
| No official site found for 一之軒, 山崎麵包 Taiwan, 愛買, LOPIA Taiwan, 楓康 | Kept, with empty links until found. yamazaki.com.tw is another company |
| No food claim on inflammation is authorised in the EU or in Taiwan | Every inflammation link is `review` or `mixed`, never `authorised` |
| Taiwan's 健康食品 functions are approvals for one product, not for a nutrient (14 since 2025-07-03). The TW list of allowed sentences per nutrient is 附件二 of the 認定準則 (2024-05-08) | The TW citation for `authorised` is 附件二 |
| Caffeine has no authorised claim (on hold; a version rejected by Reg. (EU) 2016/1411) | Caffeine → Alertness is `review` |
| Reviews found no rise in inflammation markers from omega-6 or from red meat; polyphenol reviews disagree; food histamine is linked to intolerance reactions, not to inflammation markers | No inflammation link for omega-6 or animal protein (a line in the description instead). Polyphenol links are `mixed`. Histamine ↑ "Food intolerance reactions" |
| A Cochrane review found fish oil "probably ineffective" for keeping Crohn's disease in remission | Written in the EPA and DHA link; the caution line says study results may not apply to one person |

## 2026-12-17: item nutrients come from the template

After the review of PR #666 (the item Nutrients tab and the "Nutrients" step) the owner changed
the plan.

**The owner's words:** "nutrients only apply for food / drink / suppliment items, not all items.
it's an additional side feature for a home asset management app, and it's meaningful to AI
agents more than to human users." The owner listed four changes: show nutrients only for food,
drink and supplement items; show them as extra references on the item Info tab, folded by
default; a person receives an item's nutrients from the template (or later from AI suggestions)
as a whole and does not edit them one by one; a picked template item gets its nutrients with it,
like its tags.

| # | Question | Answer |
|---|---|---|
| 1 | When does the section show? A tag rule? | Only when the item HAS nutrients. No tag rule: only the template's food, drink and supplement items get nutrients |
| 2 | What can a person edit? | Nothing. No Nutrients tab, no Accept or Decline, no declined list, no Add nutrient, no Remove, no Contains / High in choice. Read only: the nutrients with amounts and folded sources, then the derived effects under the caution line |
| 3 | How do nutrients arrive? | A picked item ("Add from template", or a template item in Add Item) brings its template nutrients, as a whole, like its tags. The Nutrients step and its toggles go |
| 4 | Items the household already has? | "Add from template" lists those that can get nutrients, with ONE action, "Add nutrients". Nothing is written before a person chooses |
| 5 | When the template changes? | Items follow the template: items that got their nutrients from it show the current values, as a whole. The stored rows must change too (MCP and `itemsByEffect` read them on the server) |
| 6 | Plan scope? | Keep Settings › Nutrients and Effects (#664), N4 (tag conversion) and N5 (effect filter). Drop N3c (household link versions, Hide, Add link, the Items tab of a nutrient, the item count) |

**Decisions made while building (PR #666):**

- A template nutrient under both limits gets no row: a row needs a level, and every level counts
  for the effects.
- "Follows the template" means: the item matches a template item by name, and at least one of
  its rows has an amount (only the template writes amounts now). A renamed item keeps its rows. A
  row from a tag conversion (no amount) is left alone.
- The update runs on the web, with no server change: at app start, for a person who may write
  the catalog, when a hash of the template's nutrients and the built-in limits differs from the
  one stored on this device. A member's device waits for a manager or owner.

