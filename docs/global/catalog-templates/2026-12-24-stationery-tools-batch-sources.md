# Stationery and home tools batch: rows, names and sources (plan PR T1b)

Date: 2026-12-24. Branch: `feature/templates-t1b-stationery-tools`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1
(rule 11) and 6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md),
PR T1b. Status: 🚧 PR open, waiting for the owner's review. This is the last planned T1b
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
| S9 | 萬家福 page (opened by a script, HTTP 200): https://www.uni-prosperity.com.tw/hyper/. `<title>` "Hyper 量販店｜萬家福 樂家康"; logo file `PROSPERiTY-PLAZA-LOGO.png` |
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
2. **萬家福 EN name** → "PROSPERiTY-PLAZA" (owner decision). The owner read "Welcome to
   PROSPERiTY-PLAZA" on the site. On 2026-12-24 a script found that spelling only in the logo
   file name (S9); the `<title>` and the share title (`og:title`, "萬家福 | Welcome to
   Uni-PROSPERiTY!!") do not have it. 樂家康 keeps "Uni-PROSPERiTY". **A household that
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
