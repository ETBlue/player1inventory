# Baby, kids, pets and snacks batch: rows, names and sources (plan PR T1b)

Date: 2026-12-21. Branch: `feature/templates-t1b-baby-pets-snacks`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1 and
6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #700. Status: 🚧 waiting for the owner's review (Q28). Changed after the owner's first
review (2026-12-22): pet and baby stores and item kinds, a new health rule (nothing mostly
made in China), 甘栗仁 and 松子 out, 奶嘴 → 安撫奶嘴. See *Owner review of 2026-12-22*.

The owner picked the three areas on 2026-12-21: baby and kids, pet supplies, and snacks
("for snacks, focus on nuts or more natural/healthy items").

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 44 | `items/babyKids.ts` (16), `items/pets.ts` (16), the end of `items/food.ts` (12) |
| New tags | Baby & Kids 嬰幼兒用品 (icon `baby`), Pet Supplies 寵物用品 (icon `paw-print`), both top level | `tags.ts` (both icons were already in the icon list) |
| New item kinds | `pet`, "Pet supplies" 寵物用品: pet stores, supermarkets, hypermarkets, warehouse stores. `baby`, "Baby & kids" 嬰幼兒用品: baby stores, drugstores, supermarkets, hypermarkets, warehouse stores | `types.ts`, `lib/addFromTemplate.ts`, the locale files |
| New store kinds | `pet` and `baby`: the keys of the [vendor categories design](../../features/vendors/2026-12-19-vendor-categories-design.md), section 3 | `types.ts` |
| New stores | 寵物公園, 東森寵物, 汪喵星球, 寵物主義 (pet); 麗嬰房, 宜兒樂 (baby) | `vendors.ts`; design 6.6.1 |
| New units | none | |
| Older rows changed | 9 baby and kids rows get the Baby & Kids tag and the `baby` kind; 4 pet rows get the Pet Supplies tag and the `pet` kind, and lose Household Supplies; 奶嘴 → 安撫奶嘴; 南瓜子 → 南瓜子（無調味）; 枸杞 and 紅棗 removed | `emergency.ts`, `personalCare.ts`, `food.ts` |
| Template after the batch | 543 items (502 + 44 − 3 older rows removed), 40 tags, 55 stores (49 + 6) | |

Rows by area:

| Area | Rows |
|---|---|
| Baby and kids | 16 |
| Pet supplies (dogs and cats) | 16 |
| Snacks | 14 |

## Rules used

The rules of the earlier batches ([emergency](2026-12-19-emergency-batch-sources.md),
[household](2026-12-19-household-batch-sources.md),
[personal care](2026-12-20-personal-care-batch-sources.md),
[more food](2026-12-21-food-batch-sources.md)) and their owner reviews, with these points for
this batch:

- **What is new.** The emergency batch already has 嬰兒奶粉, 奶瓶, 紙尿褲, 嬰兒食品, 安撫奶嘴,
  嬰兒背帶, 寵物食品, 寵物廁所, 牽繩 and 寵物外出籠. The personal care batch has
  嬰兒洗髮沐浴精, 兒童牙刷, 兒童牙膏 and 爽身粉. The food rows have 杏仁果, 腰果, 夏威夷豆,
  核桃, 開心果, 南瓜子, 花生, 綜合堅果（無調味）, 葡萄乾, 紅棗, 枸杞, 海苔 and 米餅. No new row
  repeats them. The new rows are the everyday gaps, and the real products that the general
  rows 嬰兒食品, 寵物食品 and 寵物廁所 name in their descriptions (米精, 果泥, 貓罐頭, 貓砂,
  尿布墊…). The general rows stay, with their descriptions.
- **Names** (design 6.3.1 rules 3, 4, 7 and 8). The generic word in Taiwan shop product names
  or in 萌典, with no brand. Own names stay own names: 拉拉褲 (not 紙尿褲（褲型）), 成長奶粉,
  狗飼料, 貓罐頭, 潔牙骨, 柿餅. Brackets only for a small difference:
  - the three cat litters differ only by material, so they sort together:
    貓砂（豆腐砂）, 貓砂（礦砂）, 貓砂（木屑砂）;
  - 優酪乳（無糖）, like the older 優格（無糖）.
- **奶瓶奶嘴 and 安撫奶嘴.** In TW 奶嘴 means both the bottle nipple and the pacifier (萌典).
  The new row for the bottle nipple uses the shop word 奶瓶奶嘴. The older row 奶嘴 (the
  pacifier, EN Pacifier) is now 安撫奶嘴 (owner, 2026-12-22). A household that added 奶嘴 by
  name no longer matches the row; the owner accepted this before (design 6.3.1).
- **Healthier eating** (design 6.3.1 rule 2; owner for this batch: "nuts or more
  natural/healthy items"). Dried fruit that is usually sold with no added sugar, and a plain
  yoghurt drink. Left out: see *Left out on purpose*. A content test fails if a left-out
  name comes back.
- **Not mostly made in China** (owner rule, 2026-12-22, now in design 6.3.1 rule 2): leave
  out a food that is mostly made in China, because of its food safety record. The owner's
  examples: 甘栗仁 and 海帶芽 (海帶芽 is not a template row). See *Origin check*.
- **Item kinds.** Every pet row has the `pet` kind, and every Baby & Kids row has the
  `baby` kind; a test checks that the kind and the tag always go together.
- **Why a `pet` item kind.** Before this batch the pet rows were `food` or `household`, so
  "Pick your stores" linked 貓砂 and 牽繩 to IKEA, NITORI and the drugstores, which do not
  sell them. Pet goods are sold at pet stores, in the pet aisle of supermarkets and
  hypermarkets, and at Costco (CP).
- **Why a `baby` item kind** (owner review, 2026-12-22: add baby stores). Without it, the
  baby stores would get no item. Baby goods are sold at baby stores and where personal care
  goods are sold: drugstores, supermarkets, hypermarkets and Costco (CB, CW). So the `baby`
  kind links `baby`, `drugstore`, `supermarket`, `hypermarket` and `warehouse` stores. It
  covers baby food too (the baby stores sell formula and baby food). 奶瓶清潔劑 and
  嬰兒洗衣精 lose the home-goods stores, which do not sell them.
- **Tags.** Two new top-level categories, because these rows are food, care and household
  goods at once. A row keeps its usual category too where it has one (米精 also Grains,
  成長奶粉 also Drinks, 奶瓶清潔劑 also Cleaning & Sanitizing, 兒童口罩 also Medical Supplies,
  嬰兒洗衣精 also Laundry), like 奶油 has Produce and Baking Supplies. The older baby and kids
  rows get the new tag and keep their old tags. The 4 older pet rows get Pet Supplies and
  lose Household Supplies (owner, 2026-12-22).
- **Units.** Counted in pieces when one is used at a time: 拉拉褲 (片), 儲乳袋 (個),
  防溢乳墊 (片), 兒童口罩 (片), 貓肉泥 (條), 潔牙骨 (根), 寵物尿布墊 (片), 拾便袋 (個).
  Dry pet food in grams, like 米. The pack sizes are common sizes, not a source: a person
  changes them on the item page.
- **Tools.** 圍兜, 紗布巾 and 貓砂盆 are `consumable: false`. 奶瓶刷, 奶瓶奶嘴 and 貓抓板 wear
  out and are bought again, so they stay consumable.

## Sources

Pages read on 2026-12-21. "Search" = read only in a web search result; the page itself was
not opened. Costco Taiwan category pages: the product names on the first page.

| Letter | Page |
|---|---|
| CB | Costco Taiwan, 嬰幼紙尿褲、濕巾: https://www.costco.com.tw/c/130501 (散熱拉拉褲, 護臀紙尿褲(黏貼型), 純水嬰兒超厚濕巾, 學習褲) |
| CW | Costco Taiwan, 嬰幼洗沐、用品: https://www.costco.com.tw/c/130206 ; 母嬰用品: https://www.costco.com.tw/c/1305 (成長配方 小安素) |
| CP | Costco Taiwan, 寵物用品: https://www.costco.com.tw/c/WH16 and 賣場-寵物食品及用品: https://www.costco.com.tw/c/WH1601 |
| CD | Costco Taiwan, 狗飼料 / 狗食 / 罐頭: https://www.costco.com.tw/c/91601 (乾狗糧, 乾貓糧, 貓罐頭, 主食罐, 極上餐包, 主食軟包) |
| CT | Costco Taiwan, 狗貓零食、保健: https://www.costco.com.tw/c/91602 (鮮肉泥貓零食, 潔牙骨) |
| CU | Costco Taiwan, 狗貓玩具、用品: https://www.costco.com.tw/c/91603 (貓抓板, 洗毛精) |
| CL | Costco Taiwan, 貓砂、尿布墊: https://www.costco.com.tw/c/91604 (豆腐貓砂, 凝結木屑砂, 寵物專用尿墊) |
| CN | Costco Taiwan, 堅果、肉乾: https://www.costco.com.tw/c/90104 (無調味綜合堅果, 有機甘栗仁, 棗乾, 蔓越莓乾, 藍莓乾) |
| M | 萌典 (MOE dictionary), `https://www.moedict.tw/<word>`: 奶嘴, 奶瓶, 紙尿褲, 尿布, 圍兜, 奶粉, 口罩, 飼料, 罐頭, 優酪乳, 無花果, 龍眼乾, 桂圓, 柿餅, 栗子, 松子, 瓜子, 胡桃 |
| S1 | Search: Dcard 親子板, 新生兒用品清單 (奶瓶刷, 奶嘴刷, 溢乳墊, 母乳袋, 屁屁膏, 紗布巾): https://www.dcard.tw/f/parentchild/p/255564569 ; 蕃新聞, 哺育用品: https://n.yam.com/Article/20201024172596 |
| S2 | Search: PChome 貓砂 categories (礦砂, 豆腐砂, 松木/木屑砂): https://24h.pchome.com.tw/region/DEAK ; Yahoo 購物 寵物 category (拾便袋): https://tw.buy.yahoo.com/category/40140430 |
| S3 | Search: mybest 果乾 and 芒果乾 rankings (無糖天然愛文芒果乾, 無花果乾, 椰棗): https://tw.my-best.com/categories/3844 ; momo, 玉井愛文芒果乾 has no added sugar: https://www.momoshop.com.tw/blog/?p=125253 ; vocus, 茶鼎天 天然無糖 鳳梨乾: https://vocus.cc/article/6a47dc39fd8978000171458a |
| S4 | Search: Yahoo 購物 零食 (甘栗仁, 中埔農會 天然果乾 鳳梨, 地瓜脆片): https://tw.buy.yahoo.com/category/40013577?pg=3 |
| S5 | Search: mybest, 嬰兒洗衣精 ranking: https://tw.my-best.com/114446 |
| E | The description of the older general row (owner-approved, emergency batch): 嬰兒食品 names 果泥, 米精, 寶寶餅乾; 寵物食品 names 狗乾糧, 貓罐頭; 寵物廁所 names 貓砂, 尿布墊, 貓砂盆 |

| O1 | Costco Taiwan, Kirkland 生松子 680 g, product page: 產地 中國 (search): https://www.costco.com.tw/Food-Dining/Snacks/p/1516751 |
| O2 | Search: TVBS 健康2.0 and the consumer foundation, 枸杞: Taiwan grows almost none, over 90% is imported from China: https://health.tvbs.com.tw/nutrition/357011 |
| O3 | Search: TVBS 健康2.0, 新埔柿餅 vs Chinese 柿餅 (Chinese 柿餅 are sold in Taiwan, some as fakes of 新埔柿餅): https://health.tvbs.com.tw/nutrition/358130 |
| O4 | Search: Costco Taiwan, 樂益活 愛犬六角潔牙骨 product page: 產地 越南: https://www.costco.com.tw/Household-Baby-Toys/p/996070 |
| O5 | Search: FDA border rejections of Chinese 南瓜子仁 and 紅棗 (single lots; no share of the market): https://www.fda.gov.tw/UnsafeFood/UnsafeFoodContent.aspx?id=5320 |
| O6 | Search: 農業部 teaching material on 紅棗 (106–108 averages): Taiwan's own dried 紅棗 is under 2% of what Taiwan uses; about 98% is imported from China; about 3,240 t imported a year: https://fae.moa.gov.tw/files/kids_edu_material/2381/A001_1.pdf (the file now gives 404 to a script; quoted from search results) |
| O7 | 台灣農學會報 20(2), 2020 (opened): Taiwan grew 983 t of fresh 紅棗 in 2017; China grows over 90% of the world's 紅棗: https://kmweb.moa.gov.tw/redirect_files.php?id=181323 |
| O8 | Search: 八角, 花椒: many FDA border rejections of Chinese lots (for example 八角碎 with Sudan dye, 2025); a Taiwan-made 五香粉 at Costco; no share of the market: https://www.fda.gov.tw/UnsafeFood/UnsafeFoodContent.aspx?id=5557 |
| O9 | Search: 蓮子: about 60–70% of dried 蓮子 is imported (a news report, no named statistic); 白木耳: no share found: https://www.foodnext.net/news/newssafe/paper/5593753774 |
| O10 | Search: 香菇（乾）: Taiwan does not allow Chinese 香菇 imports (tariff quota); estimates of imports vary (40% to 90%), mostly from Vietnam, with claims of Chinese goods relabelled; a check of 120 shop packs found 116 labels correct: https://www.moa.gov.tw/faq_view.php?id=24 |
| O12 | Search: 今周刊, after Taiwan joined the WTO cheap Chinese 柿餅 were imported: https://www.businesstoday.com.tw/article/category/183016/post/200806120024/ |
| O13 | Search: 自由時報, 新埔 makes over 80% of Taiwan's 柿餅: https://news.ltn.com.tw/news/life/breakingnews/5571716 |
| O11 | Search: 蝦米: one Taichung case of Chinese 蝦米 relabelled as Vietnamese (2018); no share. 紫菜: grown in China, Japan and Korea; no share: https://news.tvbs.com.tw/life/893051 |
| P1 | 寵物主義 official site, opened by a script on 2026-12-22: title 寵物主義; 商店簡介 page: an online pet shop since 2002; company 寵物主義國際有限公司; address in 新北市泰山區; no store list, no EN name: https://www.petism.com/page/about/index.aspx?kind=1 |

### The stores (owner review of 2026-12-22)

Each URL was opened by a script on 2026-12-22, unless noted. Official pages only. The store
kind keys `pet` and `baby` are the keys of the vendor categories design, section 3.

| Kind | TW | EN | Website | Online shop | Store list | Owner |
|---|---|---|---|---|---|---|
| pet | 寵物公園 | PetPark (its site title) | https://www.wonderpet.asia | https://shop.petpark.com.tw | https://www.wonderpet.asia/store_locations/ | 萬達寵物 (6968), Taiwan; about 145 stores; 統一 bought about 10% in 2025-07 (search: https://wantrich.chinatimes.com/news/20251021900589-420101) |
| pet | 東森寵物 | 東森寵物 (no EN name on its site) | https://www.etipets.com | none found (app only) | https://www.etipets.com/store | 東森 group, Taiwan (its about page) |
| pet | 汪喵星球 | DogCatStar (its site title) | https://www.dogcatstar.com (also its online shop) | the same site | none: its "store" page lists partner shops | a Taiwan pet food brand; shareholders not checked |
| pet | 寵物主義 | 寵物主義 (no EN name on its site) | https://www.petism.com (also its online shop) | the same site | none: online only, one company address | 寵物主義國際有限公司, New Taipei, Taiwan (its 商店簡介 page, P1); shareholders not checked |
| baby | 麗嬰房 | Les Enphants | https://www.lesenphants.com.tw (HTTP 403 to a script; the address is from search results of its own pages) | the same site | not found | 麗嬰房 (2911), Taiwan; shareholders not checked |
| baby | 宜兒樂 | 宜兒樂 (no EN name on its site) | https://www.126baby.com.tw | none found | https://www.126baby.com.tw/contact/ | a southern Taiwan chain, about 20 stores (search: https://www.wishmobile.com/story/126baby); company not checked |

Not added:

- **寵物主義** was not found in round 1. The owner gave its site in round 3, and it is now
  a row (above).
- 嬰之房 (2 stores in Taichung and Changhua; its site shows a browser check page) and
  other small chains: too small, or not confirmed.

## Expiry check

Owner rule: a date only where a printed date really matters (food, baby food, formula,
medicines). No row sets `expirationThreshold` (Q35, Q63).

| Rows | Date printed | Why it matters | Set | Source |
|---|---|---|---|---|
| 成長奶粉, 米精, 果泥, 寶寶米餅 | yes | baby food and formula; like 嬰兒奶粉 and 嬰兒食品 | `date` | CW, E |
| 優酪乳（無糖） | yes | fresh dairy, like 優格（無糖） | `date` | M |
| 狗飼料, 貓飼料, 狗罐頭, 貓罐頭, 貓餐包, 貓肉泥, 潔牙骨 | yes | pet food goes stale or bad; like the emergency 寵物食品 row | `date` | CD, CT |
| Dried fruit | yes | they keep for months; like the older nut and dried fruit rows | `disabled` | none |
| 護臀膏 | yes | a cream used up in weeks; like the older creams | `disabled` (owner, 2026-12-22: no date) | none |
| Wipes, diapers, litter, pads, care goods, tools | some | they keep, or only dry out | `disabled` | none |

## Left out on purpose

| Left out | Why |
|---|---|
| 洋芋片, 爆米花 | deep-fried or sugared snacks (rule 2) |
| 蔓越莓乾, 藍莓乾, 香蕉乾, 葵瓜子 (the plain names); 葵瓜子（無調味） (owner, round 3) | usually sugared, fried or seasoned (CN: even the "減少砂糖" cranberry pack has sugar; 萌典: 瓜子 are cooked with seasoning). The unsweetened and unseasoned forms are rows since the owner's round 2 |
| 牛肉乾, 豬肉乾, 鱈魚香絲 | processed meat, like the food batch |
| 蜜餞, 話梅 | sugared and salted |
| 榛果, 美國胡桃 | not found as a plain product in a Taiwan shop; 胡桃 in 萌典 is the walnut (核桃 is already a row) |
| 嬰兒乳液 | no source found that Taiwan shops sell it apart from 乳液 |
| 紙尿褲 by size | owner, 2026-12-22: no size rows |
| 甘栗仁, 松子 | mostly made in China (owner rule, 2026-12-22). See *Origin check* |

## Origin check (owner rule of 2026-12-22)

Checked for every food row of this batch: where the product sold in Taiwan is usually made.
"Not found" = no source found; the row stays until a source shows it is mostly made in
China.

| Row | Usually made in | Result | Source |
|---|---|---|---|
| 甘栗仁 | China (the owner's example) | **removed** | owner |
| 松子 | China (Costco's own pack: 產地 中國; China is the largest grower) | **removed** | O1 |
| 芒果乾 | Taiwan (玉井 愛文), the Philippines, Thailand | kept | S3 |
| 鳳梨乾 | Taiwan | kept | S3, S4 |
| 無花果乾 | Turkey, Greece, Iran | kept | S3 |
| 椰棗 | the Middle East | kept | S3 |
| 柿餅 | Taiwan (新埔), but Chinese 柿餅 are also sold, some as fakes | kept with a description (owner, rounds 3 and 4) | O3, O12, O13 |
| 龍眼乾 | Taiwan (東山), Thailand | kept; not checked by a source | none |
| 地瓜乾 | Taiwan | kept; not found | none |
| 優酪乳（無糖） | Taiwan dairies | kept | none needed |
| 成長奶粉 | imported (Europe, New Zealand, US) or Taiwan | kept; not checked by a source | none |
| 米精, 果泥, 寶寶米餅 | various | kept; not found | none |
| Pet food and treats (7 rows) | US, Thailand, Taiwan; 潔牙骨 at Costco: Vietnam | kept; mostly not found | O4 |

**Non-food rows.** Many manufactured goods sold in Taiwan (brushes, bibs, bags, litter
boxes) are made in China. The rule is about food safety, so it was applied to food only. See
open question 3.

## Owner review of 2026-12-22

| Question | Answer | What was done |
|---|---|---|
| Health rule | Leave out items mostly made in China (examples 甘栗仁, 海帶芽) | Rule added to design 6.3.1 rule 2 and here. 甘栗仁 and 松子 removed. Every food row checked (*Origin check*). Older rows: open question 1 |
| 1. Pet stores | Yes, like 寵物主義, 汪喵星球 | Store kind `pet`. Stores 寵物公園, 東森寵物, 汪喵星球. 寵物主義 not found. The `pet` item kind also links pet stores |
| 2. 奶嘴 | Rename to 安撫奶嘴 | Done (EN stays Pacifier) |
| 3. Borderline snacks | Still open with the owner | No change |
| 4. 護臀膏 date | No | No change |
| 5. Diaper sizes | No | No change |
| 6. Baby stores | Yes | Store kind `baby`. Stores 麗嬰房, 宜兒樂. A new item kind `baby` on every Baby & Kids row (25) |
| 7. Household Supplies on pet rows | Remove | Done on 寵物食品, 寵物廁所, 牽繩, 寵物外出籠 |

## Owner review of 2026-12-22, round 2 (snacks)

The owner asked why the left-out snacks were called unhealthy. The answer: the fruit and
seeds themselves are fine; the usual products in Taiwan shops add sugar (dried cranberries
and blueberries are sweetened because the fruit is sour), are fried (banana chips), or are
cooked with salt and seasoning (瓜子). 南瓜子 was never left out: it was already a row.

| Question | Answer | What was done |
|---|---|---|
| 3a. Unsweetened and unseasoned forms | Add | 5 rows, the bracket is the flavour (name rule 7): 蔓越莓乾（無加糖）, 藍莓乾（無加糖）, 香蕉乾（無加糖）, 葵瓜子（無調味）, 南瓜子（無調味）. The plain names stay out (a test checks it) |
| 3b. 杏仁小魚 | Add | 1 row, its own name. Most packs add sugar and soy sauce: 義美's 小魚杏仁 uses Japanese fish and US almonds (search: https://24h.pchome.com.tw/prod/DBACDS-A900K3KBX); 聯華's pack lists 小魚干, 糖, 麥芽寡醣, 芝麻, 海苔, made in Taiwan (search: https://www.costco.com.tw/p/132365). The owner chose to include it; a household picks the brand |

Origin check of the 6 rows (owner rule of 2026-12-22):

| Row | Usually made in | Result | Source |
|---|---|---|---|
| 蔓越莓乾（無加糖）, 藍莓乾（無加糖） | the US and Canada (where the fruit is grown) | kept | CN (Ocean Spray, Kirkland packs); not checked on a product page |
| 香蕉乾（無加糖） | Taiwan, the Philippines, Thailand | kept; not found | none |
| 葵瓜子（無調味） | mixed: many plain packs online are Chinese brands (洽洽, 三胖蛋), and Chinese 瓜子 have been sold in Taiwan since 2002; Taiwan makers (盛香珍) sell seasoned ones | removed (owner, round 3) | search: https://news.tvbs.com.tw/world/106220 ; https://www.costco.com.tw/p/143619 |
| 南瓜子（無調味） | several plain packs say 產地 台灣; one Chinese lot was rejected at the border | kept | search: https://tw.my-best.com/118017 ; O5 |
| 杏仁小魚 | Taiwan makers (義美, 聯華), with Japanese fish and US almonds | kept | see above |

**Two pumpkin seed rows** (round 2) are one row since round 3: the older row is renamed
南瓜子（無調味）.

## Owner review of 2026-12-22, round 3

| Question | Owner's answer | What changed |
|---|---|---|
| 1. Older rows that may be mostly made in China | Check each on Taiwan sources; remove the confirmed ones | 枸杞 and 紅棗 removed. The others are kept (table below) |
| 2. 柿餅 | Keep | No change |
| 3. The China rule for non-food goods | No: food only | No change |
| 4. 寵物主義 | Its site is https://www.petism.com | Added as a `pet` store (website link only; it is an online shop with no store list and no EN name) |
| 5. 葵瓜子（無調味） | Remove | Row removed. The test blocks 葵瓜子 and 葵瓜子（無調味） |
| 6. 南瓜子 and 南瓜子（無調味） | Yes | The older row (key `pumpkin-seeds`) is renamed 南瓜子（無調味） (EN Pumpkin Seeds (Unseasoned)). The new row is dropped. A test checks that the name belongs to the older key and that plain 南瓜子 is gone |

**The origin check of round 3.** "Confirmed" means a Taiwan source gives a share of the
market, and most of it is from China.

| Row | Evidence | Source | Result |
|---|---|---|---|
| 枸杞 | over 90% imported from China; Taiwan grows almost none | O2 | removed |
| 紅棗 | about 98% of dried 紅棗 is imported from China (農業部); Taiwan's own dried 紅棗 is under 2% | O6, O7, O5 | removed |
| 南瓜子 | several plain packs say 產地 台灣; one Chinese lot was rejected at the border; no share | O5, search https://tw.my-best.com/118017 | kept (renamed 南瓜子（無調味）) |
| 八角, 花椒 | many Chinese lots at the border; no share found | O8 | kept |
| 紫菜 | grown in China, Japan and Korea; no share found | O11 | kept |
| 香菇（乾） | Chinese 香菇 may not be imported; imports are mostly from Vietnam, with claims of relabelling; shop label check mostly correct | O10 | kept |
| 白木耳 | no share found | O9 | kept |
| 蓮子 | about 60–70% imported, but the source names no country and no statistic | O9 | kept |
| 蝦米 | one relabelling case; no share | O11 | kept |

Not checked: 薏仁, 小米, 冬粉. A test now blocks 枸杞 and 紅棗.

## Owner review of 2026-12-23, round 4

| Question | Owner's answer | What changed |
|---|---|---|
| Is 柿餅 mostly from China? | Not confirmed: Chinese 柿餅 are sold in Taiwan, some as 新埔 柿餅 (O3), and cheap imports came after the WTO (O12), but 新埔 makes over 80% of Taiwan's own 柿餅 (O13) and no market share was found. Keep it, with a description | The row gets a description. TW: 台灣賣的柿餅很多是進口的。購買時請看標示，選產地台灣（例如新埔）的柿餅。 EN: Many dried persimmons sold in Taiwan are imported. Look for "產地 台灣" (made in Taiwan, for example in Xinpu 新埔) on the label. A test checks it |
| 桂圓紅棗茶 | Remove: it is made with 紅棗, which the China rule removed | Row removed (key `longan-red-date-tea`). The China test blocks it |

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces or grams. Tags: the template tag keys (every row also has
`room-temperature`, except 優酪乳（無糖）: `refrigerated`). Tool = `consumable: false`.

#### Baby and kids

| Key | EN | TW | Unit | Tags | Kind | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|---|
| `diaper-pants` | Diaper Pants | 拉拉褲 | pack of 36 片 | baby-and-kids | baby |  | disabled | CB |
| `baby-wipes` | Baby Wipes | 嬰兒濕紙巾 | pack | baby-and-kids | baby |  | disabled | CB (純水嬰兒濕巾) |
| `diaper-rash-cream` | Diaper Rash Cream | 護臀膏 | 條 | baby-and-kids | baby |  | disabled | S1 (search only) |
| `bottle-nipples` | Bottle Nipples | 奶瓶奶嘴 | pack of 2 個 | baby-and-kids | baby |  | disabled | M (奶嘴), S1 (search only) |
| `bottle-brush` | Bottle Brush | 奶瓶刷 | 支 | baby-and-kids | baby |  | disabled | S1 (search only) |
| `bottle-cleanser` | Baby Bottle Cleanser | 奶瓶清潔劑 | bottle | baby-and-kids, cleaning-and-sanitizing | baby |  | disabled | S1 (search only) |
| `breast-milk-storage-bags` | Breast Milk Storage Bags | 儲乳袋 | box of 30 個 | baby-and-kids | baby |  | disabled | S1 (母乳袋; search only) |
| `nursing-pads` | Nursing Pads | 防溢乳墊 | box of 36 片 | baby-and-kids | baby |  | disabled | S1 (溢乳墊; search only) |
| `bibs` | Bibs | 圍兜 | 件 | baby-and-kids | baby | tool | disabled | M |
| `gauze-washcloths` | Gauze Washcloths | 紗布巾 | 條 | baby-and-kids | baby | tool | disabled | S1 (search only) |
| `growing-up-milk` | Growing-Up Milk | 成長奶粉 | can | baby-and-kids, drinks | baby |  | date | M (奶粉), CW (成長配方) |
| `rice-cereal` | Rice Cereal | 米精 | box | baby-and-kids, grains | baby |  | date | E |
| `fruit-puree` | Fruit Purée | 果泥 | pack | baby-and-kids, prepared | baby |  | date | E |
| `baby-rice-crackers` | Baby Rice Crackers | 寶寶米餅 | pack | baby-and-kids, snacks | baby |  | date | E (寶寶餅乾) |
| `kids-face-masks` | Kids' Face Masks | 兒童口罩 | box of 50 片 | baby-and-kids, medical-supplies | baby |  | disabled | M (口罩); like 兒童牙膏 |
| `baby-laundry-detergent` | Baby Laundry Detergent | 嬰兒洗衣精 | bottle | baby-and-kids, laundry | baby |  | disabled | S5 (search only) |

#### Pet supplies

Every row has the `pet-supplies` tag and the `pet` kind.

| Key | EN | TW | Unit | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|
| `dry-dog-food` | Dry Dog Food | 狗飼料 | bag of 2000 g |  | date | M (飼料), CD (乾狗糧; category 狗飼料) |
| `dry-cat-food` | Dry Cat Food | 貓飼料 | bag of 1500 g |  | date | M (飼料), CD (乾貓糧) |
| `canned-dog-food` | Canned Dog Food | 狗罐頭 | can |  | date | M (罐頭), CD (category 狗食 / 罐頭) |
| `canned-cat-food` | Canned Cat Food | 貓罐頭 | can |  | date | CD, E |
| `cat-food-pouches` | Cat Food Pouches | 貓餐包 | pack |  | date | CD (極上餐包) |
| `lickable-cat-treats` | Lickable Cat Treats | 貓肉泥 | pack of 4 條 |  | date | CT (鮮肉泥貓零食) |
| `dental-chews` | Dental Chews | 潔牙骨 | pack of 10 根 |  | date | CT (愛犬六角潔牙骨) |
| `cat-litter-tofu` | Cat Litter (Tofu) | 貓砂（豆腐砂） | pack |  | disabled | CL (豆腐貓砂), S2 |
| `cat-litter-clay` | Cat Litter (Clay) | 貓砂（礦砂） | pack |  | disabled | S2 (礦砂; search only) |
| `cat-litter-wood` | Cat Litter (Wood) | 貓砂（木屑砂） | pack |  | disabled | CL (凝結木屑砂), S2 |
| `pet-pee-pads` | Pet Pee Pads | 寵物尿布墊 | pack of 50 片 |  | disabled | CL (寵物專用尿墊; category 尿布墊), E |
| `litter-box` | Litter Box | 貓砂盆 | 個 | tool | disabled | E |
| `poop-bags` | Poop Bags | 拾便袋 | roll of 15 個 |  | disabled | S2 (search only) |
| `pet-shampoo` | Pet Shampoo | 寵物洗毛精 | bottle |  | disabled | CU (毛寶貝洗毛精) |
| `pet-wipes` | Pet Wipes | 寵物濕紙巾 | pack |  | disabled | S2 (search only) |
| `cat-scratcher` | Cat Scratcher | 貓抓板 | 個 |  | disabled | CU |

#### Snacks

Every row has the `food` kind. Every row but the last has the `snacks` tag, `pack`,
`consumeAmount` 0.1 and no date, like the older dried fruit rows.

| Key | EN | TW | Expiry | Sources |
|---|---|---|---|---|
| `dried-mango` | Dried Mango | 芒果乾 | disabled | S3 (search only) |
| `dried-pineapple` | Dried Pineapple | 鳳梨乾 | disabled | S3, S4 (search only) |
| `dried-figs` | Dried Figs | 無花果乾 | disabled | M (無花果), S3 |
| `dates` | Dates | 椰棗 | disabled | S3; CN (棗乾) |
| `dried-longan` | Dried Longan | 龍眼乾 | disabled | M |
| `dried-persimmons` | Dried Persimmons | 柿餅 | disabled | M; description since round 4 (O3, O12, O13) |
| `dried-sweet-potato` | Dried Sweet Potato | 地瓜乾 | disabled | S4 (search only) |
| `dried-cranberries-unsweetened` | Dried Cranberries (Unsweetened) | 蔓越莓乾（無加糖） | disabled | owner (2026-12-22); CN |
| `dried-blueberries-unsweetened` | Dried Blueberries (Unsweetened) | 藍莓乾（無加糖） | disabled | owner (2026-12-22); CN |
| `dried-bananas-unsweetened` | Dried Bananas (Unsweetened) | 香蕉乾（無加糖） | disabled | owner (2026-12-22) |
| `almond-fish-snack` | Almond Fish Snack | 杏仁小魚 | disabled | owner (2026-12-22); search (義美, 聯華 packs) |
| `drinkable-yogurt-plain` | Drinkable Yogurt (Plain) | 優酪乳（無糖） | date | M (優酪乳); bottle of 900 mL, `refrigerated`, `drinks` |

#### Older rows changed

| Row | Change |
|---|---|
| 嬰兒奶粉, 奶瓶, 紙尿褲, 嬰兒食品, 嬰兒背帶 (emergency); 嬰兒洗髮沐浴精, 兒童牙刷, 兒童牙膏 (personal care) | + Baby & Kids tag; item kind `baby` |
| 奶嘴 (emergency) | renamed 安撫奶嘴; + Baby & Kids tag; item kind `baby` |
| 南瓜子 (food, key `pumpkin-seeds`) | renamed 南瓜子（無調味） (owner, round 3) |
| 枸杞, 紅棗 (food) | removed: mostly made in China (owner, round 3) |
| 桂圓紅棗茶 (food) | removed: made with 紅棗 (owner, round 4) |
| 寵物食品 (was `food`), 寵物廁所, 牽繩, 寵物外出籠 (were `household`) | + Pet Supplies tag, − Household Supplies tag; item kind `pet` |
