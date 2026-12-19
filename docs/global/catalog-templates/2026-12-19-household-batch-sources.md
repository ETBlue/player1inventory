# Household goods batch: rows, names and sources (plan PR T1b)

Date: 2026-12-19. Branch: `feature/templates-t1b-household`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.4
and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #697. Status: 🚧 waiting for the owner's review (Q28). Changed after the owner's first
review (2026-12-19): 衛生紙 split in two, 14 more rows, a Worship Supplies tag, and the
`household` item kind also links drugstores and warehouse stores. See *Owner review of
2026-12-19*.

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 65 (51, then 14 the owner asked for) | `apps/web/src/data/template/items/household.ts` |
| New tags | 2: Laundry 洗衣用品 (icon `washing-machine`) and Worship Supplies 祭祀用品 (icon `flame`), children of Household | `tags.ts`, `tagIcons.ts` |
| Older rows changed | 衛生紙 became two rows: 衛生紙（抽取式） and 衛生紙（捲筒式） | `household.ts` |
| Store rule changed | `household` items also link the picked drugstores and warehouse stores; a new item kind `worship` (supermarket, hypermarket) | `lib/addFromTemplate.ts` (`SHOPPING_STORE_KINDS`), design 6.2 |
| New stores, units | none | |
| Template after the batch | 342 items (276 + 51 + 14 + 1 from the split), 37 tags | |

## Rules used

- **Names** (design 6.3.1 rules 3, 4, 7 and 8; design guide *Voice & Tone › Copy
  Guidelines › Item names*). Each TW name is the word a Taiwanese shop or dictionary uses for
  the thing, with no brand. An item has its own name (洗衣膠囊, 液體電蚊香, 濾水壺濾芯). Only
  one row has a variant in brackets: 充電電池（3號）, like the older 電池（3號）. One row, one
  thing. No general category as an item, so no row needs a description.
- **Sources** (design 6.3.1 rule 5). Every TW name was found on a page that was read on
  2026-12-19 (table below). Most come from the category pages of Costco Taiwan, a template
  store: the generic word inside a product name (for example "科克蘭 超濃縮清新香洗衣精" gives
  洗衣精). Words in 萌典 cite it too.
- **Store kinds.** Every row is `shopping: 'household'`, so "Pick your stores" links it to
  the picked supermarket, hypermarket, home-goods, drugstore and warehouse stores (design
  6.2; the last two since the owner's review of 2026-12-19). This holds for the older
  household rows too (the emergency batch has many).
- **Tools** (`consumable: false`): things that are counted, not used up: hangers,
  clothespins, mop, broom, dustpan, toilet brush, food containers, rechargeable batteries,
  extension cord, storage boxes, compression bags. Things that wear out and are thrown away
  (sponges, cloths, light bulbs) stay consumable.
- **Expiry.** `expirationMode: 'disabled'` on every row, except the four 環境用藥 rows
  (殺蟲劑, 蚊香, 液體電蚊香, 蟑螂藥), and (owner answer 2026-12-19) 酒精（75%）, 電池（4號） and
  鈕扣電池: `'date'`. A search result (not opened: the law pages refused the
  fetch) quotes 環境用藥管理法: a product past its 有效期限 is a 劣質環境用藥, so the label
  prints the date. No row sets `expirationThreshold` (owner answers Q35, Q63).
- **Units.** From the unit table (`data/units.ts`, 58 units). A pack of countable things
  is counted in the piece unit (`targetUnit: 'measurement'`), so "consume" takes one piece:
  sponges, pods, tablets, sheets, bags, hangers. A liquid or a powder is counted by the
  package (`consumeAmount` 0.1). The template test allows a measurement unit only with a
  measurement target (75% alcohol is the one exception), so these rows follow it. The
  pack sizes (3 sponges, 30 tablets, 6 rolls…) are common sizes, not a source: a person
  changes them on the item page.
- **Tags.** Laundry rows go under the new Laundry tag; bleach has Cleaning & Sanitizing
  and Laundry. Cleaners and cleaning tools: Cleaning & Sanitizing. Kitchen paper, wraps,
  bags, containers and gloves: Kitchen Supplies. The rest: Household Supplies. Every row
  also has Room Temperature, like the older household rows.
- **No nutrients, no links, no descriptions.** Non-food rows; no item link was needed.
- **No duplicates.** The template already has 洗碗精, 衛生紙, 酒精（75%）, 電池（4號）,
  電池（3號）, 夾鏈袋, 保鮮膜, 塑膠袋, 布膠帶, 濕紙巾, 面紙, 肥皂, 打火機, 工作手套. The batch
  adds none of them again.

## Sources

All read on 2026-12-19.

| Letter | Page |
|---|---|
| C1 | Costco Taiwan, 洗碗精: https://www.costco.com.tw/c/91501 |
| C2 | Costco Taiwan, 洗衣精: https://www.costco.com.tw/c/91502 |
| C3 | Costco Taiwan, 清潔劑: https://www.costco.com.tw/c/91503 |
| C4 | Costco Taiwan, 清潔工具: https://www.costco.com.tw/c/91504 |
| C7 | Costco Taiwan, 除蟲、除濕: https://www.costco.com.tw/c/91507 |
| CP | Costco Taiwan, 衛生紙、紙巾: https://www.costco.com.tw/c/91401 |
| CW | Costco Taiwan, 保鮮膜、保鮮袋: https://www.costco.com.tw/c/60106 |
| CK | Costco Taiwan, 餐廚用品: https://www.costco.com.tw/c/601 |
| CB | Costco Taiwan, 保鮮盒、便當盒: https://www.costco.com.tw/c/60101 |
| CH | Costco Taiwan, 五金修繕: https://www.costco.com.tw/c/605 |
| CL | Costco Taiwan, 燈具照明: https://www.costco.com.tw/c/60505 |
| CS | Costco Taiwan, 收納、掛勾: https://www.costco.com.tw/c/60602 |
| M | 萌典 (MOE dictionary), `https://www.moedict.tw/<word>`: 菜瓜布, 抹布, 洗衣粉, 衣架, 檸檬酸, 拖把, 掃把, 畚箕, 樟腦丸, 殺蟲劑, 蚊香, 保鮮盒, 牙籤, 延長線, 橡皮筋 |
| H | TVBS 健康2.0, 大掃除 cleaners (過碳酸鈉, 小蘇打粉, 檸檬酸, 漂白水): https://health.tvbs.com.tw/life/343473 |
| T | TVBS news, 大掃除 best sellers ("除霉劑還有電動清潔刷最熱銷"): https://news.tvbs.com.tw/life/1696123 |
| TP | Taipei City rules on 專用垃圾袋 (search result; the page is a PDF export): https://laws.gov.taipei/law/LawSearch/LawExport/FL027198?type=0 |
| E | The 環境用藥 expiry rule, seen in a search result only (see *Expiry* above) |

## Owner review of 2026-12-19

The owner's answers to the first six questions:

| Question | Answer | What was done |
|---|---|---|
| 1. Expiry on the pest control rows | Keep it; "is there any other items that should be tracked in expiry date?" | Kept. The check is in *Expiry check* below; no row changed |
| 2. 漂白水 with no date | OK | No change |
| 3. 專用垃圾袋 | "leave it" | Kept as it is |
| 4. 衛生紙 | Split into 抽取式 and 捲筒式 | Two rows (below). Both keep the emergency entry (MND names 衛生紙, either form), so the emergency rows are 111. The tag (Kitchen Supplies) did not change |
| 5. Drugstores and Costco | Yes | `household` now links `drugstore` and `warehouse` stores too. A test pins the whole kind-to-store table |
| 6. The 14 left-out items | Add them | 14 rows (below). 線香 and 金紙 get a new child tag, Worship Supplies 祭祀用品 |

A household that has an item named 衛生紙 no longer matches a template row by that name
(design 6.4). The owner accepted this kind of rename for #693 (one active household).

### Expiry check

Which household rows carry a printed date. Costco Taiwan shows a 保存期限 line ("至少距有效日期前
N日以上") on the product pages of items that print an expiry date. "Search" = read in a web
search result that quotes the page; "opened" = the page itself was read.

| Item | Date printed | Why it matters | Recommend | Source |
|---|---|---|---|---|
| 殺蟲劑, 蚊香, 液體電蚊香, 蟑螂藥 | yes | 環境用藥管理法: a product past its 有效期限 is a 劣質環境用藥 | track (as now) | search: laws page, not opened |
| 酒精（75%） | yes | a licensed medicine product; one alcohol swab license says 保存期限 5年 | track | search: Costco p/108252 |
| 電池（3號）, 電池（4號）, 鈕扣電池 | yes | a battery past its date may not hold its charge; matters for the emergency packs | track | search: Costco p/50666, p/176073 (至少距有效日期前90日以上) |
| 除濕劑 | yes | it also works only 1 to 3 months once opened, which a date does not show | leave off (the open period matters more) | opened: Costco p/69406 |
| 漂白水 | yes | weaker with time | off (owner, 2026-12-19) | search: Costco p/126863 (180日) |
| 洗碗精, 洗衣精, 洗衣粉 | yes | they only get weaker, slowly | leave off | search: Costco p/1677453, p/1899662 (1080日), p/1889510 |
| 柔軟精, 清潔劑, 洗衣膠囊 and the other cleaners | not checked one by one; likely like the detergents | as above | leave off | none |
| 衛生紙, 紙巾, 鋁箔紙, 垃圾袋, bags, tape, tools | no date found | they do not go bad | off | search: Costco 91401 page shows no 保存期限 |

Not in the template, so not checked: 防蚊液 (a personal care row for a later batch).

## Owner answers, second round (2026-12-19)

| Question | Answer | What was done |
|---|---|---|
| Track 酒精（75%） and the batteries by date? | Yes | 酒精（75%）, 電池（4號） and 鈕扣電池 now track a date (電池（3號） already did). No warning days (Q35, Q63). The emergency packs are not changed: they read no expiry field |
| Move both 衛生紙 rows to Household Supplies? | Yes | Done |
| Worship goods and drugstores | Their own item kind | A new item kind `worship`, "Worship supplies" 祭祀用品. "Pick your stores" links it to supermarkets and hypermarkets. 線香 and 金紙 have 小北百貨 as a fixed store |
| 專用垃圾袋 "leave it" | Keep the row as it is | No change |

Why these stores for `worship`: in Taiwan, supermarkets (PX Mart) and hypermarkets (大全聯,
愛買) have a worship aisle with 金紙 and 線香. Of the template's home-goods stores, only
小北百貨 sells them; IKEA, NITORI, HOLA, MUJI, Test Rite and DAISO do not. So 小北百貨 is a
fixed store on the two rows (it links only when the person picks it), not the whole
home-goods kind. Drugstores and Costco usually do not sell them. This comes from knowledge of
Taiwan shops: no store page that lists 金紙 was found (searched 2026-12-19). Online shops
(momo, Yahoo) sell them, but online stores are never linked by kind.

## Open questions for the owner

None.

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces. Tags: the template tag keys (every row also has
`room-temperature`). Tool = `consumable: false`. Store kinds: every row is `household`
(supermarket, hypermarket, home-goods).

#### Kitchen cleaning

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `dishwasher-tablets` | Dishwasher Tablets | 洗碗錠 | box 盒 of 30 錠 | cleaning-and-sanitizing |  | disabled | C1 |
| `scrub-sponges` | Scrub Sponges | 菜瓜布 | pack 包 of 3 個 | cleaning-and-sanitizing |  | disabled | C4, M |
| `kitchen-cleaner` | Kitchen Cleaner | 廚房清潔劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | C3 |
| `cleaning-cloths` | Cleaning Cloths | 抹布 | pack 包 of 3 條 | cleaning-and-sanitizing |  | disabled | M |
| `disposable-plastic-gloves` | Disposable Plastic Gloves | 拋棄式塑膠手套 | box 盒 | kitchen-supplies |  | disabled | CW |

#### Laundry

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `laundry-detergent` | Laundry Detergent | 洗衣精 | bottle 瓶 | laundry |  | disabled | C2 |
| `laundry-pods` | Laundry Pods | 洗衣膠囊 | bag 袋 of 40 顆 | laundry |  | disabled | C2 |
| `laundry-powder` | Laundry Powder | 洗衣粉 | bag 袋 | laundry |  | disabled | M |
| `fabric-softener` | Fabric Softener | 柔軟精 | bottle 瓶 | laundry |  | disabled | C2 |
| `laundry-scent-beads` | Laundry Scent Beads | 衣物芳香粒 | bottle 瓶 | laundry |  | disabled | C2 |
| `bleach` | Bleach | 漂白水 | bottle 瓶 | cleaning-and-sanitizing, laundry |  | disabled | C2, H |
| `washing-machine-cleaner` | Washing Machine Cleaner | 洗衣槽清潔劑 | pack 包 | laundry |  | disabled | C3 |
| `clothes-hangers` | Clothes Hangers | 衣架 | pack 包 of 10 支 | laundry | tool | disabled | M, CS |
| `clothespins` | Clothespins | 曬衣夾 | pack 包 of 20 個 | laundry | tool | disabled | CS |

#### Cleaners by surface, and powders

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `bathroom-cleaner` | Bathroom Cleaner | 浴室清潔劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | C3 |
| `toilet-cleaner` | Toilet Cleaner | 馬桶清潔劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | C3 |
| `floor-cleaner` | Floor Cleaner | 地板清潔劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | C3 |
| `mold-remover` | Mold Remover | 除霉劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | T |
| `drain-cleaner` | Drain Cleaner | 水管疏通劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | C3 |
| `baking-soda` | Baking Soda | 小蘇打粉 | bag 袋 | cleaning-and-sanitizing |  | disabled | C3, H |
| `citric-acid` | Citric Acid | 檸檬酸 | bag 袋 | cleaning-and-sanitizing |  | disabled | M, H |
| `sodium-percarbonate` | Sodium Percarbonate | 過碳酸鈉 | bag 袋 | cleaning-and-sanitizing |  | disabled | H |

#### Cleaning tools and refills

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `dry-sweeping-sheets` | Dry Sweeping Sheets | 靜電除塵紙 | pack 包 of 30 張 | cleaning-and-sanitizing |  | disabled | C4 |
| `wet-mopping-cloths` | Wet Mopping Cloths | 濕拖巾 | pack 包 of 18 張 | cleaning-and-sanitizing |  | disabled | C4 |
| `mop` | Mop | 拖把 | 支 | cleaning-and-sanitizing | tool | disabled | M, C4 |
| `broom` | Broom | 掃把 | 支 | cleaning-and-sanitizing | tool | disabled | M |
| `dustpan` | Dustpan | 畚箕 | 個 | cleaning-and-sanitizing | tool | disabled | M |
| `toilet-brush` | Toilet Brush | 馬桶刷 | 支 | cleaning-and-sanitizing | tool | disabled | C4 |

#### Damp and pests

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `moisture-absorber` | Moisture Absorber | 除濕劑 | box 盒 | household-supplies |  | disabled | C7 |
| `mothballs` | Mothballs | 樟腦丸 | pack 包 | household-supplies |  | disabled | M |
| `insecticide-spray` | Insecticide Spray | 殺蟲劑 | can 罐 | household-supplies |  | date | M, C7, E |
| `mosquito-coils` | Mosquito Coils | 蚊香 | box 盒 | household-supplies |  | date | M, C7, E |
| `liquid-mosquito-repellent` | Liquid Mosquito Repellent | 液體電蚊香 | bottle 瓶 | household-supplies |  | date | C7, E |

#### Paper goods

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `kitchen-paper-towels` | Kitchen Paper Towels | 廚房紙巾 | bag 袋 of 6 roll 捲 | kitchen-supplies |  | disabled | CP |
| `paper-napkins` | Paper Napkins | 餐巾紙 | pack 包 | kitchen-supplies |  | disabled | CP |
| `paper-hand-towels` | Paper Hand Towels | 擦手紙 | pack 包 | household-supplies |  | disabled | CP |
| `moist-toilet-paper` | Moist Toilet Paper | 濕式衛生紙 | pack 包 | household-supplies |  | disabled | CP |

#### Kitchen wraps, bags and containers

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `aluminium-foil` | Aluminium Foil | 鋁箔紙 | roll 捲 | kitchen-supplies |  | disabled | CW |
| `baking-paper` | Baking Paper | 烘焙紙 | roll 捲 | kitchen-supplies |  | disabled | CW |
| `food-storage-bags` | Food Storage Bags | 保鮮袋 | box 盒 of 50 個 | kitchen-supplies |  | disabled | CW |
| `food-containers` | Food Containers | 保鮮盒 | 個 | kitchen-supplies | tool | disabled | M, CB |
| `water-filter-cartridges` | Water Filter Cartridges | 濾水壺濾芯 | box 盒 of 3 個 | kitchen-supplies |  | disabled | CK |
| `toothpicks` | Toothpicks | 牙籤 | box 盒 | kitchen-supplies |  | disabled | M |
| `trash-bags` | Trash Bags | 垃圾袋 | roll 捲 of 30 個 | household-supplies |  | disabled | C4 |
| `city-trash-bags` | City Trash Bags | 專用垃圾袋 | pack 包 of 20 個 | household-supplies |  | disabled | TP |

#### Small home supplies

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `led-light-bulbs` | LED Light Bulbs | LED燈泡 | 顆 | household-supplies |  | disabled | CL |
| `aa-rechargeable-batteries` | Rechargeable Batteries (AA) | 充電電池（3號） | pack 包 of 4 顆 | household-supplies | tool | disabled | CH |
| `extension-cord` | Extension Cord | 延長線 | 條 | household-supplies | tool | disabled | M, CH |
| `rubber-bands` | Rubber Bands | 橡皮筋 | pack 包 | household-supplies |  | disabled | M |
| `storage-boxes` | Storage Boxes | 收納箱 | 個 | household-supplies | tool | disabled | CS |
| `compression-storage-bags` | Compression Storage Bags | 壓縮收納袋 | pack 包 of 3 個 | household-supplies | tool | disabled | CS |

#### Toilet paper (the older 衛生紙 row, split)

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `toilet-paper-pull-out` | Toilet Paper (Soft Pack) | 衛生紙（抽取式） | bag 袋 of 12 包 | household-supplies |  | not set | CP ("抽取式衛生紙"); emergency: mnd |
| `toilet-paper-rolls` | Toilet Paper (Rolls) | 衛生紙（捲筒式） | bag 袋 of 12 捲 | household-supplies |  | not set | CP ("捲筒衛生紙"); emergency: mnd |

#### Owner request of 2026-12-19 (14 rows)

"Owner request" = the owner asked for the row on 2026-12-19 and no page with the exact
word was opened. A page seen only in a search result is named, marked "search".

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `glass-cleaner` | Glass Cleaner | 玻璃清潔劑 | bottle 瓶 | cleaning-and-sanitizing |  | disabled | owner request |
| `air-freshener` | Air Freshener | 芳香劑 | bottle 瓶 | household-supplies |  | disabled | owner request; search: tw.my-best.com/3997 (室內芳香劑) |
| `rubber-gloves` | Rubber Gloves | 橡膠手套 | 雙 | cleaning-and-sanitizing |  | disabled | owner request |
| `steel-wool-scrubbers` | Steel Wool Scrubbers | 鋼絲球 | pack 包 of 3 個 | cleaning-and-sanitizing |  | disabled | owner request (萌典 has 鋼絲刷, not 鋼絲球) |
| `clear-tape` | Clear Tape | 透明膠帶 | 卷 | household-supplies |  | disabled | owner request; M (膠帶) |
| `double-sided-tape` | Double-Sided Tape | 雙面膠 | 卷 | household-supplies |  | disabled | owner request |
| `packing-tape` | Packing Tape | 封箱膠帶 | 卷 | household-supplies |  | disabled | owner request; search: student.hlc.edu.tw tape guide (封箱膠帶) |
| `coin-batteries` | Coin Batteries | 鈕扣電池 | pack 包 of 2 顆 | household-supplies |  | date | search: udn.com/news/story/7266/9598062 (鈕扣電池) |
| `reusable-shopping-bags` | Reusable Shopping Bags | 環保購物袋 | 個 | household-supplies | tool | disabled | owner request; M (購物袋) |
| `paper-cups` | Paper Cups | 紙杯 | pack 包 of 50 個 | kitchen-supplies |  | disabled | owner request |
| `disposable-chopsticks` | Disposable Chopsticks | 免洗筷 | pack 包 of 100 雙 | kitchen-supplies |  | disabled | owner request |
| `cockroach-bait` | Cockroach Bait | 蟑螂藥 | box 盒 | household-supplies |  | date | owner request (a hospital leaflet writes 殺蟑藥) |
| `incense-sticks` | Incense Sticks | 線香 | pack 包 | worship-supplies; kind `worship`, fixed store 小北百貨 |  | disabled | M (線香) |
| `joss-paper` | Joss Paper | 金紙 | pack 包 | worship-supplies; kind `worship`, fixed store 小北百貨 |  | disabled | owner request; search: cw.com.tw/article/5084033 (金紙) |
