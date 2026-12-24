# Stationery and home tools batch: rows, names and sources (plan PR T1b)

Date: 2026-12-24. Branch: `feature/templates-t1b-stationery-tools`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1
(rule 11) and 6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md),
PR T1b, PR #703. Status: 🚧 owner review round 1 applied (2026-12-24); see *Owner review,
round 1* at the end. The counts and tables above that section are from before that round. This is the last planned T1b
batch.

The owner picked the area on 2026-12-24: "stationery & home tools only". The same PR has
three small fixes the owner decided the same day (see *Three small fixes*).

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 52 | `items/stationeryTools.ts`: 25 stationery, 22 home tools, 5 light and power |
| New tags | 2, under Household: 文具 Stationery (icon `pencil`), 五金工具 Home Tools (icon `hammer`) | `tags.ts`, `tagIcons.ts` |
| New item kinds | `stationery` (supermarket, hypermarket, home-goods, drugstore, warehouse) and `hardware` (hardware, home-goods, hypermarket) | `types.ts`, `lib/addFromTemplate.ts`, the i18n `addFromTemplate.shopping` labels |
| New store kind | `hardware`: the key of the [vendor categories design](../../features/vendors/2026-12-19-vendor-categories-design.md) (#10, 五金修繕) | `types.ts` |
| New store | 振宇五金 ZhenYu Hardware (`hardware`) | `vendors.ts` |
| Older rows changed | none renamed, moved or removed. 萬家福 and 樂家康 changed (fixes 1 and 2) | `vendors.ts` |
| New units | none (把 `piece-ba` came in #701) | |
| Template after the batch | 787 items (735 + 52), 42 tags, 56 stores | |

## Rules used

The rules of the earlier batches and their owner reviews
([frozen food, sauces and supplements](2026-12-24-frozen-sauces-supplements-batch-sources.md)
is the last), with these points for this batch:

- **What is new.** Each planned row was checked against the 735 older rows by its TW and EN
  names. Older rows in the same area, kept as they are: 筆 and 筆記本 (emergency, tag
  證件文件), 布膠帶 and 瑞士刀 (emergency, tag 工具), 繩索, 手電筒, 頭燈, 電池（3號）,
  電池（4號）, 鈕扣電池, 充電電池（3號）, 助聽器電池, LED燈泡, 延長線, 橡皮筋, 透明膠帶,
  雙面膠, 封箱膠帶, 工作手套, 料理剪刀. So the batch has no 原子筆 (see question 1), no
  AA or AAA batteries and no 延長線.
- **Tools are not used up** (the kitchen tools of #701): scissors, knives, screwdrivers,
  pliers, a hammer, a stapler, a ruler, a tape measure, a glue gun, a drill, a toolbox, a
  ladder and a plug adapter have `consumable: false` and no date. A tool counted with 把
  uses 把 (`piece-ba`): 剪刀, 美工刀, 螺絲起子, 鐵鎚, 尖嘴鉗, 老虎鉗, 活動扳手, 熱熔膠槍,
  電鑽, 工作梯. A test checks it.
- **Expiry.** Only the two new batteries track a printed date, like the older battery rows
  (owner answer on #697). Glue (三秒膠, 白膠, 熱熔膠條), 矽利康 and 防鏽潤滑劑 print a date
  or a shelf life on some products, but the date rarely decides when a household buys more,
  so they have none (question 6). No warning days.
- **General entries.** 墨水匣 and 碳粉匣 depend on the printer model, so each has a
  description that asks the person to replace it with their own cartridge (design 6.3.1
  rule 7). A test checks it.
- **One thing per row, brackets for small differences.** 螺絲起子（十字） and
  螺絲起子（一字） are two rows; 影印紙（A4） names the common size.
- **Brand names.** None used. Words that started as brands but are the everyday word are
  questions: 立可白, 奇異筆, WD-40 (question 3).
- **Not mostly made in China** is a food rule (design 6.3.1 rule 2). This batch has no food.
- **Where they are sold.** Stationery: supermarkets (全聯 has a small stationery shelf: tape,
  pens, scissors; S3), hypermarkets, home-goods stores, drugstores (寶雅: not verified) and
  Costco (copy paper, pens, highlighters; S1, S2). Not pharmacies. Home tools: the new
  hardware store 振宇五金 (S4 to S6), home-goods stores (特力屋, HOLA, 小北百貨, 大創, IKEA,
  NITORI, MUJI: not checked one by one) and hypermarkets. The light and power rows keep the
  `household` kind of the older LED燈泡 and 延長線.
- **Units.** Pens and sticks in 支, erasers in 塊, sticky notes in 本, tape in 卷, small
  parts in 包 or 盒. Pack sizes are common sizes, not a source.

## Sources

Pages read on 2026-12-24. "Search" = read only in a web search result; the page itself was
not opened.

| Letter | Page |
|---|---|
| S1 | Costco Taiwan, office supplies (search): https://www.costco.com.tw/Warehouse-Only/Office-Supplies/Office-Equipment/c/WH1108 |
| S2 | Costco Taiwan, writing supplies (search): https://www.costco.com.tw/Writing-Supplies/c/150303 |
| S3 | uptogo, where to buy stationery, on the 全聯 stationery shelf (search): https://uptogo.com.tw/?p=1730717 |
| S4 | 振宇五金 official site (opened): https://www.ald.com.tw. Footer "ZhenYu Hardware Co., Ltd." |
| S5 | 振宇五金 store list (opened): https://www.ald.com.tw/information/. About 101 stores in six regions |
| S6 | ALD Shop, 振宇五金 online shop (opened): https://shop.zhenyu.com.tw/tw. Hand tools, power tools, bulbs and tubes, batteries |
| S7 | ctee, 振宇五金 grows from 99 to 101 stores, 2026-12-06 (search): https://www.ctee.com.tw/news/20261206700721-431206 |
| S8 | TechNews, 振宇五金, Taiwan's first open-shelf hardware chain (search): https://technews.tw/?p=668822 |
| S9 | 萬家福 page (opened by a script, HTTP 200): https://www.uni-prosperity.com.tw/hyper/. `<title>` "Hyper 量販店｜萬家福 樂家康" |
| S9a | The home page of the site (opened by a script): https://www.uni-prosperity.com.tw/. `<title>` "歡迎光臨 萬家福｜Welcome to PROSPERiTY-PLAZA" |
| S10 | 樂家康 page (opened by a script, HTTP 200): https://www.uni-prosperity.com.tw/market/. `<title>` "歡迎光臨 樂家康超市｜Welcome to Uni-PROSPERiTY" |
| S11 | ILSI Taiwan column by 江文章 (NTU professor emeritus) on 薏仁 (opened): https://n.yam.com/Article/20190416979897 |
| S12 | MOA teaching material on domestic farm products, 小米 (search): https://fae.moa.gov.tw/redirect_files.php?id=40362 |
| S13 | TVBS health, 綠豆 (search): https://health.tvbs.com.tw/nutrition/349556 |
| S14 | Liberty Times, one 冬粉 maker moved its raw material from Vietnam to China in 2014 (search): https://news.ltn.com.tw/news/life/paper/868678 |

The TW names are the common shop words of Taiwan stationery and hardware aisles. Each row
was not opened on its own product page. The names least sure are questions (3, 4).

## The rows

| Group | Rows (TW, EN) | Kind | Tool |
|---|---|---|---|
| Writing and correcting | 鉛筆 Pencils, 自動鉛筆筆芯 Mechanical Pencil Leads, 橡皮擦 Erasers, 修正帶 Correction Tape, 螢光筆 Highlighters, 油性筆 Permanent Markers, 白板筆 Whiteboard Markers | stationery | no |
| Glue and tape | 口紅膠 Glue Stick, 白膠 White Glue, 三秒膠 Super Glue, 紙膠帶 Masking Tape | stationery | no |
| Paper | 便利貼 Sticky Notes, 影印紙（A4） Copy Paper (A4), 信封 Envelopes, 標籤貼紙 Label Stickers, 紅包袋 Red Envelopes | stationery | no |
| Printer supplies (general entries) | 墨水匣 Ink Cartridge, 碳粉匣 Toner Cartridge | stationery | no |
| Desk supplies | 釘書針 Staples, 迴紋針 Paper Clips, 美工刀片 Utility Knife Blades | stationery | no |
| Desk tools | 釘書機 Stapler, 剪刀 Scissors, 美工刀 Utility Knife, 直尺 Ruler | stationery | yes |
| Hand tools | 螺絲起子（十字） Screwdriver (Phillips), 螺絲起子（一字） Screwdriver (Flat), 鐵鎚 Hammer, 捲尺 Tape Measure, 尖嘴鉗 Needle-Nose Pliers, 老虎鉗 Combination Pliers, 活動扳手 Adjustable Wrench, 六角扳手 Hex Keys, 熱熔膠槍 Hot Glue Gun, 電鑽 Electric Drill, 工具箱 Toolbox, 工作梯 Step Ladder | hardware | yes |
| Repair supplies | 熱熔膠條 Hot Glue Sticks, 防鏽潤滑劑 Lubricant Spray, 防水膠帶 Waterproof Tape, 絕緣膠帶 Electrical Tape, 矽利康 Silicone Sealant, 砂紙 Sandpaper, 無痕掛勾 Adhesive Hooks, 束線帶 Cable Ties, 水泥釘 Concrete Nails, 塑膠壁虎 Plastic Wall Anchors | hardware | no |
| Light and power | LED燈管 LED Tube Lights, 轉接插頭 Plug Adapter (tool), 電池（1號） Batteries (D) (date), 電池（9V） Batteries (9V) (date), 充電電池（4號） Rechargeable Batteries (AAA) (tool, like the older 3號 row) | household | see each |

## Left out on purpose

- **Bookstores and stationery chains** (誠品, 金石堂, 墊腳石, 九乘九): the vendor
  categories design has no stationery or bookstore key, and the brief said to reuse a key of
  that design. Question 7.
- **寶家 POYA HOME**: 寶雅's hardware brand. A news report says 8 stores closed for
  clearance, and no official site was found. Not added.
- **Kitchen and home appliances** (owner review of #701) and **furniture**.
- **原子筆** (question 1), **AA and AAA batteries** (already in the template), **延長線**
  (already in the template).

## Three small fixes

1. **Store links.** 萬家福 `website` → https://www.uni-prosperity.com.tw/hyper/ (S9);
   樂家康 `website` → https://www.uni-prosperity.com.tw/market/ (S10). Both returned HTTP
   200 to a script on 2026-12-24. The online shop and store list links stay.
2. **萬家福 EN name** → "PROSPERiTY-PLAZA" (owner decision), as the title of the home page
   writes it: "歡迎光臨 萬家福｜Welcome to PROSPERiTY-PLAZA" (S9a). 樂家康 keeps
   "Uni-PROSPERiTY", as the title of its page writes it (S10). **A household that
   added 萬家福 under the old EN name no longer matches it by that name** (design 6.3.1,
   *Renaming rows households already have*; the owner accepted this for items before).
3. **China-origin check of three older food rows** (design 6.3.1 rule 2; a row is left out
   only when a source gives a market share or a clear majority from China):

| Row | Result | Evidence |
|---|---|---|
| 薏仁 | **kept**. Most 薏仁 sold in Taiwan comes from Southeast Asia | S11: "市售的薏仁中，僅少部分是台灣本土產，絕大部分是從寮國、泰國和越南等東南亞地區進口" |
| 小米 | **kept, unconfirmed**. No source gives the origin share of imported 小米 | S12 says imported grains are larger (about 2 mm) and tells buyers to read the origin label; no share |
| 冬粉 | **kept, unconfirmed**. No source gives the origin share of 冬粉 or its starch | S13: most 綠豆 sold in Taiwan comes from Southeast Asia (whole beans, not 冬粉 starch). S14: one maker moved to China in 2014, a single case |

No row was removed, so the blocked list in `template.test.ts` did not change.

## Questions for the owner

1. **筆 or 原子筆.** The emergency row 筆 Pens is a general word. Rename it 原子筆 Ballpoint
   Pens? (The batch adds no 原子筆, so there is no repeat.)
2. **Tags.** The new rows use two new Household tags, 文具 and 五金工具. The emergency rows
   布膠帶 and 瑞士刀 use the emergency tag 工具. Keep both, or move them?
3. **Words that were brands.** Add 立可白 (correction fluid)? Rename 油性筆 to 奇異筆, the
   word most people say? Name the lubricant WD-40 instead of 防鏽潤滑劑?
4. **Names.** 絕緣膠帶 or 電火布 (the everyday word)? 塑膠壁虎 or 壁虎? 矽利康 is a sound
   loan of "silicone": keep it?
5. **Tools in scope.** Keep 電鑽 and 工作梯 (bigger tools), or leave them out like the
   kitchen appliances?
6. **Expiry.** No date on glue, 矽利康 and 防鏽潤滑劑. Track one of them?
7. **Bookstores.** Add a `stationery` or `bookstore` key to the vendor categories design and
   then add 誠品, 金石堂 and 九乘九 as stores?
8. **特力屋.** It is a home-goods store in the template and a hardware store in the vendor
   categories design. Move it to the `hardware` kind? (Then the `household` kind must ask
   for `hardware` too, or it loses the household rows.)
9. **振宇五金's EN name.** "ZhenYu Hardware" from the site footer, or "ALD", the name of its
   domain and online shop?
10. **Move older rows?** LED燈泡, 延長線 and the batteries keep the `household` kind. Move
    them to `hardware`, so they also go to 振宇五金?

## Owner review, round 1 (2026-12-24)

| # | Owner answer | What changed |
|---|---|---|
| 1 | Rename 筆 to 原子筆; 鉛筆 its own row | The emergency row 筆 Pens is now 原子筆 Ballpoint Pens (key `pens`). 鉛筆 was already a row of the batch |
| 2 | A row may have both tags | Older rows keep their tags and get a new one. 五金工具: 布膠帶, 瑞士刀, 工作手套, 繩索, 電池（3號）, 電池（4號）, 鈕扣電池, 充電電池（3號）, LED燈泡, 延長線 (and the 5 light and power rows of the batch). 文具: 原子筆, 筆記本, 透明膠帶, 雙面膠, 封箱膠帶, 橡皮筋 |
| 3 | Yes to all three | New row 立可白 Correction Fluid. 油性筆 → 奇異筆 (EN stays Permanent Markers). 防鏽潤滑劑 → WD-40 in both languages: people in Taiwan write and say the brand as "WD-40" |
| 4 | 絕緣膠帶 in TW Mandarin, 電火布 as Taigi or an alias; keep 塑膠壁虎 and 矽利康 | The template has no alias field, and Taigi names are a later plan. So 絕緣膠帶 has a description: TW「也叫電火布。」, EN "Also called 電火布 in Taiwan." **電火布 is a word for the Taigi names work later** ([Taigi names and aliases design](2026-12-14-taigi-names-and-aliases-design.md)) |
| 5 | Keep 電鑽 and 工作梯 | no change |
| 6 | No date on glue, 矽利康, 防鏽潤滑劑 | no change |
| 7 | Add a bookstore key and the three stores | New key `bookstore` (書店文具) in the [vendor categories design](../../features/vendors/2026-12-19-vendor-categories-design.md), now 26 keys. New template store kind `bookstore`. The `stationery` item kind now also links bookstores. New stores, each URL opened by a script on 2026-12-24 (S15 to S19): 誠品 eslite, 金石堂 Kingstone, 九乘九文具專家 9x9 Stationery |
| 8 | Can one store have two kinds? | Not in the current code: a template store has one `kind`. The vendor categories design plans several categories per store later. **特力屋 stays `home-goods`.** The `hardware` item kind already links home-goods stores, so 特力屋 already gets the tool rows |
| 9 | 振宇五金's EN name from the website footer | "ZhenYu Hardware" (no change) |
| 10 | Bulbs, cords and batteries also go to hardware stores | New item kind `electrical`: every store kind of `household`, plus `hardware`. Used by LED燈泡, LED燈管, 延長線, 轉接插頭 and the AA, AAA, coin, D, 9V and rechargeable batteries. They keep every store they had. Adding `hardware` to `household` itself was rejected: it would send toilet paper and detergent to hardware stores. Convenience stores were not linked before and are not linked now. 助聽器電池 keeps `household` |

Also fixed: the 萬家福 notes now cite the page titles (S9a, S10), not the logo file name.

Template after round 1: 788 items (787 + 立可白), 42 tags, 59 stores (56 + 3 bookstores).

| Letter | Page |
|---|---|
| S15 | eslite 誠品 official site (opened, HTTP 200): https://www.eslitecorp.com. `<title>` "eslite誠品 \| 官方網站" |
| S16 | 誠品線上 (HTTP 403, a browser check page to a script): https://www.eslite.com |
| S17 | 金石堂 site and online shop (opened, HTTP 200): https://www.kingstone.com.tw. Its 文具 section: https://www.kingstone.com.tw/stationery/ |
| S18 | 九乘九文具專家 official site (opened, HTTP 200): https://9x9stationery.com.tw. Head office in Kaohsiung; links its online shop https://www.9x9.tw |
| S19 | 九乘九文具專家 store list (HTTP 200): https://9x9stationery.com.tw/shops |
