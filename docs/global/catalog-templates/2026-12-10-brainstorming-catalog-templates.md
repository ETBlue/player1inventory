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

## Composition: why a tag type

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

- **Phases:** 0 source links; 1 template v2 and the "Missing names" page (both modes); 2 MCP
  suggestions (cloud); 3 AI-assisted item creation (later); 4 the API-key route (later).
- **The review list is the one place** where every suggestion waits for a manager: from the
  template, from the MCP, later from an API key.
- **A suggestion fills only an empty language.** It never replaces a name a person wrote.
- **Matching existing tags and vendors** ignores case, surrounding spaces and a leading
  emoji like `‼️`, in either language. It never creates a duplicate. The person sees the
  matched and new rows before anything is written.
- **Template items are generic** (milk, not one brand of milk). Every composition tag on a
  template item must point to a source. No guesses.

## Rejected options

| Option | Why rejected |
|---|---|
| An API key for an AI service, stored in the app, now | The owner wants each person to use their own Claude account. It stays as phase 4. |
| AI names in local mode | Local mode is meant to work offline (answer 4). |
| A suggestion overwrites a set name | A person's own name must win. The review list fills empty languages only. |
| Composition as a new entity with amounts | No one needs amounts. Tags plus source links answer the questions asked. |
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

