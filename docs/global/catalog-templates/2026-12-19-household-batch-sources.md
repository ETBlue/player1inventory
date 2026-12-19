# Household goods batch: rows, names and sources (plan PR T1b)

Date: 2026-12-19. Branch: `feature/templates-t1b-household`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.4
and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #697. Status: 🚧 waiting for the owner's review (Q28).

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 51 | `apps/web/src/data/template/items/household.ts` |
| New tags | 1: Laundry 洗衣用品, a child of Household (icon `washing-machine`) | `tags.ts`, `tagIcons.ts` |
| New stores, units, item kinds | none | |
| Older rows changed | none | |
| Template after the batch | 327 items (276 + 51), 36 tags | |

No code change. The content tests did not need a new rule.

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
  the picked supermarket, hypermarket and home-goods stores (design 6.2).
- **Tools** (`consumable: false`): things that are counted, not used up: hangers,
  clothespins, mop, broom, dustpan, toilet brush, food containers, rechargeable batteries,
  extension cord, storage boxes, compression bags. Things that wear out and are thrown away
  (sponges, cloths, light bulbs) stay consumable.
- **Expiry.** `expirationMode: 'disabled'` on every row, except the three 環境用藥 rows
  (殺蟲劑, 蚊香, 液體電蚊香): `'date'`. A search result (not opened: the law pages refused the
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

## Open questions for the owner

1. **Pest control rows.** 殺蟲劑, 蚊香 and 液體電蚊香 track an expiry date. Keep the date, or
   turn it off like the other rows?
2. **漂白水 (bleach).** It loses strength in storage, but the batch found no page that says a
   TW label prints a date. Keep it with no date?
3. **專用垃圾袋** (City Trash Bags) is only for the cities that charge by the bag (Taipei, New
   Taipei). Keep it, or leave it out of a template for all of Taiwan?
4. **衛生紙.** The older row counts it in rolls (捲, 12 a bag). In Taiwan 衛生紙 usually means
   抽取式衛生紙, sold in packs. Change the older row to packs (包), and add 捲筒衛生紙 as its own
   row? The older row is also tagged Kitchen Supplies; move it to Household Supplies?
5. **Drugstores and Costco.** `household` links only supermarkets, hypermarkets and
   home-goods stores. POYA, COSMED and Costco sell most of these rows too. Add `drugstore`
   or `warehouse` to the `household` kind (a code change, its own PR)?
6. **Left out, for want of a checked page or as rare:** 玻璃清潔劑, 芳香劑, 橡膠手套, 鋼絲球,
   透明膠帶, 雙面膠, 封箱膠帶, 鈕扣電池, 環保購物袋, 紙杯, 免洗筷, 蟑螂藥, 線香, 金紙. Add any of them
   in a later batch?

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
