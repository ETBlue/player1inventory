# 義美 (I-Mei) name sources for template items (plan PR T1b)

Date: 2026-12-14. Branch: `feature/templates-t1b-imei-items`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.3.
Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.

## Why

The owner says 義美 writes its product names with the right characters for
Taiwanese (Taigi). For example 義美 says 豆奶 for soy milk. The owner decided
(2026-12-14): add every new item from 義美's product names, and give each one its
source.

## Rules used

- The TW name is the 義美 word, with brand and product-line names taken out
  (錫蘭, 小寶吉, 知心, U鮮, IP, 黃金, W PROTEIN).
- Where 義美 writes 酢, the TW name uses 醋 (米醋, 烏醋). The 酢 form is listed
  for the planned Taigi language.
- No existing template item changed. The 8 names that differ are in the
  second table, kept for the Taigi language PR.
- EN names are plain grocery names, with no parentheses (no existing template
  item name has them).
- The template rows are in `apps/web/src/data/template/items/food.ts` (59 rows)
  and `apps/web/src/data/template/items/personalCare.ts` (2 rows: Whey Protein,
  Collagen, with the other supplements).

## Dictionary

The Taigi notes use the 教育部臺灣台語常用詞辭典 (Ministry of Education
dictionary of common Taiwanese words): https://sutian.moe.edu.tw
"MOE" in the notes means this dictionary. A note that says "not checked in MOE"
means the word was not looked up there.

## New items (61)

All source pages are on `imec.imeifoods.com.tw`, the 義美 online shop, read on
2026-12-14. Two rows (水餃, 冰淇淋) come from a collection page, not a product
page.

| # | id | EN | TW | 義美 word, as on the site | Source | Note |
|---|---|---|---|---|---|---|
| 1 | `black-soy-milk` | Black Soy Milk | 黑豆奶 | 黑豆奶 | https://imec.imeifoods.com.tw/products/blacksoymilk | drink |
| 2 | `brown-rice-milk` | Brown Rice Milk | 糙米奶 | 糙米奶 | https://imec.imeifoods.com.tw/products/lesssugarbrownricemil | drink |
| 3 | `uht-milk` | UHT Milk | 保久乳 | 保久乳 | https://imec.imeifoods.com.tw/products/longlifemilk125ml | different from fresh 牛奶; template milk is generic EN suggestion was "UHT Milk (shelf-stable)". |
| 4 | `milk-tea` | Milk Tea | 奶茶 | 奶茶 | https://imec.imeifoods.com.tw/products/milktealight | drink |
| 5 | `black-tea` | Black Tea | 紅茶 | 紅茶 | https://imec.imeifoods.com.tw/products/ceylonblacktea | 錫蘭 is a place name (Ceylon); strip it EN suggestion was "Black Tea (bottled)". |
| 6 | `longan-red-date-tea` | Longan Red Date Tea | 桂圓紅棗茶 | 桂圓紅棗茶 | https://imec.imeifoods.com.tw/products/longan-red-date-drink | drink EN suggestion was "Longan and Red Date Tea". |
| 7 | `almond-tea` | Almond Tea | 杏仁茶 | 杏仁茶 | https://imec.imeifoods.com.tw/products/imeicrystalsugar-almondtea-reducedsugar | 杏仁 here = apricot kernel EN suggestion was "Almond Tea (apricot kernel)". |
| 8 | `juice` | Juice | 果汁 | 果汁 | https://imec.imeifoods.com.tw/products/applejuice | 小寶吉 is a product line name: strip it |
| 9 | `barley-tea` | Barley Tea | 麥茶 | 麥茶 | https://imec.imeifoods.com.tw/products/healthimei-barley-tea | tea bags |
| 10 | `black-bean-tea` | Black Bean Tea | 黑豆茶 | 黑豆茶 | https://imec.imeifoods.com.tw/products/healthimei-black-soybean-tea | tea bags |
| 11 | `black-sesame-powder` | Black Sesame Powder | 黑芝麻粉 | 黑芝麻粉 | https://imec.imeifoods.com.tw/products/blacksesamepowder |  |
| 12 | `mung-beans` | Mung Beans | 綠豆 | 綠豆 | https://imec.imeifoods.com.tw/products/mungbeans | dry beans |
| 13 | `red-beans` | Red Beans | 紅豆 | 紅豆 | https://imec.imeifoods.com.tw/products/redbeans | dry beans EN suggestion was "Red Beans (Adzuki)". |
| 14 | `black-bean-soy-sauce` | Black Bean Soy Sauce | 蔭油 | 蔭油 | https://imec.imeifoods.com.tw/products/blackbeansoysauce | a different product from 醬油 (brewed from black beans). Taigi soy sauce in MOE is 豆油 tāu-iû; 蔭油 not found on MOE page 1: unsure |
| 15 | `thick-soy-sauce` | Thick Soy Sauce | 油膏 | 油膏 | https://imec.imeifoods.com.tw/products/sweetthicksoysauce420ml | also 黑豆蔭油膏. MOE gives 豆油膏 tāu-iû-ko for 醬油膏 EN suggestion was "Thick Soy Sauce (soy paste)". |
| 16 | `rice-vinegar` | Rice Vinegar | 米醋 | 米酢 / 米醋 | https://imec.imeifoods.com.tw/products/ricevinegar200ml | 義美 writes 米酢. The TW name uses 醋, the form the MOE Taigi dictionary writes (tshòo). 米酢 is kept for the planned Taigi language. |
| 17 | `black-vinegar` | Black Vinegar | 烏醋 | 烏酢 / 烏醋 | https://imec.imeifoods.com.tw/products/blackvinegar200ml | 義美 writes 烏酢. The TW name uses 醋 (MOE tshòo). 烏酢 is kept for the planned Taigi language. |
| 18 | `mirin` | Mirin | 味醂 | 味醂 | https://imec.imeifoods.com.tw/products/mirin200ml |  |
| 19 | `canola-oil` | Canola Oil | 芥花油 | 芥花油 | https://imec.imeifoods.com.tw/products/100percentcanolaoil | a specific kind of the template 油 (Cooking Oil) |
| 20 | `sunflower-oil` | Sunflower Oil | 葵花油 | 葵花油 | https://imec.imeifoods.com.tw/products/100-percent-sunflower-oil |  |
| 21 | `flaxseed-oil` | Flaxseed Oil | 亞麻仁油 | 亞麻仁油 | https://imec.imeifoods.com.tw/products/imeihealth_flaxseedoil |  |
| 22 | `fried-shallot-oil` | Fried Shallot Oil | 紅蔥酥油 | 紅蔥酥油 | https://imec.imeifoods.com.tw/products/friedshallotoil |  |
| 23 | `chili-oil` | Chili Oil | 辣油 | 辣油 | https://imec.imeifoods.com.tw/products/imeichilloil |  |
| 24 | `peanut-butter` | Peanut Butter | 花生醬 | 花生醬 | https://imec.imeifoods.com.tw/products/peanutbutter |  |
| 25 | `chia-seeds` | Chia Seeds | 奇亞籽 | 奇亞籽 | https://imec.imeifoods.com.tw/products/healthimei_chiaseed |  |
| 26 | `raisins` | Raisins | 葡萄乾 | 葡萄乾 | https://imec.imeifoods.com.tw/products/fewels-jumbo-raisins |  |
| 27 | `pumpkin-seeds` | Pumpkin Seeds | 南瓜子 | 南瓜子 | https://imec.imeifoods.com.tw/products/roastedpumpkinseeds |  |
| 28 | `peanuts` | Peanuts | 花生 | 花生 | https://imec.imeifoods.com.tw/products/friedsaltedpeanuts | I-Mei writes 花生, not the Taigi 塗豆 (MOE thôo-tāu) |
| 29 | `dried-red-dates` | Dried Red Dates | 紅棗 | 紅棗 | https://imec.imeifoods.com.tw/products/longan-red-date-drink | Dried red dates. A new row, separate from the existing 棗子 (Jujube, the fresh fruit). 義美 uses 紅棗 only as a tea ingredient. |
| 30 | `egg-roll-cookies` | Egg Roll Cookies | 蛋捲 | 蛋捲 | https://imec.imeifoods.com.tw/products/eggroll | EN suggestion was "Egg Rolls (snack)". |
| 31 | `soda-crackers` | Soda Crackers | 蘇打餅 | 蘇打餅 | https://imec.imeifoods.com.tw/products/sodacracker3flavours |  |
| 32 | `cream-wafers` | Cream Wafers | 夾心酥 | 夾心酥 | https://imec.imeifoods.com.tw/products/creamwafervaluepackmilk | generic in Taiwan, but strongly tied to I-Mei; owner to judge EN suggestion was "Sandwich Wafers". |
| 33 | `mini-cream-puffs` | Mini Cream Puffs | 小泡芙 | 小泡芙 | https://imec.imeifoods.com.tw/products/milkpuff-milk | generic word, but an I-Mei signature product; owner to judge |
| 34 | `thin-crisp-cookies` | Thin Crisp Cookies | 煎餅 | 煎餅 | https://imec.imeifoods.com.tw/products/imeicookiepeanut | EN suggestion was "Crispy Wafer Crackers (jian bing)". |
| 35 | `wafer-rolls` | Wafer Rolls | 威化捲 | 威化捲 | https://imec.imeifoods.com.tw/products/waffleroll-chocolate-72g |  |
| 36 | `puff-pastry-sticks` | Puff Pastry Sticks | 千層派 | 千層派 | https://imec.imeifoods.com.tw/products/almondpuffpastry |  |
| 37 | `milk-caramels` | Milk Caramels | 牛奶糖 | 牛奶糖 | https://imec.imeifoods.com.tw/products/softchewy-caramel-lightly-salted |  |
| 38 | `gummies` | Gummies | 軟糖 | 軟糖 | https://imec.imeifoods.com.tw/products/fruitchewcandystrawberrygrapelemon | 知心 is marketing; strip it |
| 39 | `konjac-jelly` | Konjac Jelly | 蒟蒻果凍 | 蒟蒻果凍 | https://imec.imeifoods.com.tw/products/konjac-jelly-apple | U鮮 is a product line name: strip it |
| 40 | `rice-crackers` | Rice Crackers | 米果 | 米果 | https://imec.imeifoods.com.tw/products/healthimei_curry-rice-crunch |  |
| 41 | `pineapple-cake` | Pineapple Cake | 鳳梨酥 | 鳳梨酥 | https://imec.imeifoods.com.tw/products/traditionalpineapplecake |  |
| 42 | `walnut-date-candy` | Walnut Date Candy | 核棗糕 | 核棗糕 | https://imec.imeifoods.com.tw/products/walnutdatebar |  |
| 43 | `sesame-rice-crisps` | Sesame Rice Crisps | 麻粩 | 麻粩 | https://imec.imeifoods.com.tw/products/sesamericecrispy | also written 麻荖 by I-Mei; a Taiwanese New Year snack EN suggestion was "Ma-lao (puffed rice cracker)". |
| 44 | `sweet-rice-cake` | Sweet Rice Cake | 甜粿 | 甜粿 | https://imec.imeifoods.com.tw/products/stickyricecakeoriginal360g | Taigi: MOE gives 甜粿 tinn-kué for 年糕. Seasonal EN suggestion was "Sweet Rice Cake (nian gao)". |
| 45 | `taiwanese-sticky-rice` | Taiwanese Sticky Rice | 米糕 | 米糕 | https://imec.imeifoods.com.tw/products/traditional-rice-cake | frozen EN suggestion was "Sticky Rice (migao)". |
| 46 | `steamed-buns` | Steamed Buns | 饅頭 | 饅頭 | https://imec.imeifoods.com.tw/products/taiwanmilksteamedbread | frozen EN suggestion was "Steamed Buns (mantou)". |
| 47 | `stuffed-buns` | Stuffed Buns | 包子 | 包子 | https://imec.imeifoods.com.tw/products/frozenbunpork | frozen EN suggestion was "Stuffed Buns (baozi)". |
| 48 | `silver-thread-rolls` | Silver Thread Rolls | 銀絲捲 | 銀絲捲 | https://imec.imeifoods.com.tw/products/steamedsliceroll | frozen |
| 49 | `egg-pancake-wrappers` | Egg Pancake Wrappers | 蛋餅皮 | 蛋餅皮 | https://imec.imeifoods.com.tw/products/imei_oriental_plain_pancake | frozen |
| 50 | `scallion-pancakes` | Scallion Pancakes | 蔥抓餅 | 蔥抓餅 | https://imec.imeifoods.com.tw/products/flaky_scallion_pancake | frozen; template has 蔥花麵包 (bread), a different item EN suggestion was "Scallion Pancakes (frozen)". |
| 51 | `gua-bao` | Gua Bao | 刈包 | 刈包 | https://imec.imeifoods.com.tw/products/刈包套組 | Taigi word (koah-pau), not checked in MOE EN suggestion was "Gua Bao (folded buns)". |
| 52 | `pickled-mustard-greens` | Pickled Mustard Greens | 酸菜 | 酸菜 | https://imec.imeifoods.com.tw/products/pickled_mustard_green |  |
| 53 | `braised-pork-belly` | Braised Pork Belly | 爌肉 | 爌肉 | https://imec.imeifoods.com.tw/products/braised_pork | ready meal; Taigi word, not checked in MOE EN suggestion was "Braised Pork Belly (khòng-bah)". |
| 54 | `fried-rice` | Fried Rice | 炒飯 | 炒飯 | https://imec.imeifoods.com.tw/products/set_3pc_ip_fried_rice | frozen ready meal; IP is a line name: strip it EN suggestion was "Fried Rice (frozen)". |
| 55 | `dumplings` | Dumplings | 水餃 | 水餃 | https://imec.imeifoods.com.tw/collections/fried-rice-and-noodles-and-dumplings | From a collection page (a list of products), not a product page. Only the collection name was read. EN suggestion was "Dumplings (frozen)". |
| 56 | `ice-cream` | Ice Cream | 冰淇淋 | 冰淇淋 | https://imec.imeifoods.com.tw/collections/ice-cream | From a collection page (a list of products), not a product page. Only the collection name was read. |
| 57 | `instant-tapioca-pearls` | Instant Tapioca Pearls | 即食珍珠 | 即食珍珠 | https://imec.imeifoods.com.tw/products/instantbrownsugarpearls | 黃金 is marketing: strip it EN suggestion was "Tapioca Pearls (instant)". |
| 58 | `ginger-powder` | Ginger Powder | 薑粉 | 薑粉 | https://imec.imeifoods.com.tw/products/imeipremium-fine-ginger-powder |  |
| 59 | `brown-sugar-ginger-tea` | Brown Sugar Ginger Tea | 黑糖薑茶 | 黑糖薑茶 | https://imec.imeifoods.com.tw/products/imeipremiumbrownsugarandgingertea |  |
| 60 | `whey-protein` | Whey Protein | 乳清蛋白 | 乳清蛋白 | https://imec.imeifoods.com.tw/products/biomedimei_wproteinpowder_wpc_300g | supplement (personal care); W PROTEIN is a line name |
| 61 | `collagen` | Collagen | 膠原蛋白 | 膠原蛋白 | https://imec.imeifoods.com.tw/products/biomedimei_fish_collagen | supplement |

## Words for the planned Taigi language

| id | Word | Note |
|---|---|---|
| `rice-vinegar` | 米酢 | 義美's spelling. MOE writes 醋. |
| `black-vinegar` | 烏酢 | 義美's spelling. MOE writes 醋. |

## Names that differ from existing items (8): kept, for the Taigi language PR

No existing item changed. Design 6.2 freezes the 84 v1 name pairs
(`apps/web/src/data/catalogNameFillPairs.ts`, checked in `template.test.ts`).
A later PR will add these words in a NEW language, with aliases.

| id | EN | TW (kept) | 義美 word | Source | Status | Note |
|---|---|---|---|---|---|---|
| `soy-milk` | Soy Milk | 豆漿 | 豆奶 | https://imec.imeifoods.com.tw/products/lesssugarsoymilk | kept, for the Taigi language PR | RENAME CANDIDATE. 6 I-Mei products use 豆奶 (低糖豆奶, 無加糖元氣豆奶, 古早味傳統豆奶, 黑豆奶...). Taigi: MOE Taiwanese dictionary gives 豆奶 tāu-ling/tāu-ni with Mandarin 豆漿. BLOCKED: v1 frozen pair (Soy Milk/豆漿) in catalogNameFillPairs.ts; template.test.ts fails if changed. FLAG: some people see 豆漿 (fresh, breakfast shop) and 豆奶 (packaged) as different products. |
| `sweet-potato` | Sweet Potato | 地瓜 | 番薯 | https://imec.imeifoods.com.tw/products/healthimei-taiwanese-sweet-potato-crisps | kept, for the Taigi language PR | RENAME CANDIDATE. Also 台灣番薯小饅頭. Taigi: MOE gives 番薯 han-tsî for 地瓜. 地瓜 is common Taiwan Mandarin, not a PRC-only word. BLOCKED: v1 frozen pair (Sweet Potato/地瓜). |
| `pumpkin` | Pumpkin | 南瓜 | 金瓜 | https://imec.imeifoods.com.tw/products/pumpkin-soup | kept, for the Taigi language PR | RENAME CANDIDATE (weak). Taigi: MOE gives 金瓜 kim-kue for 南瓜. BUT I-Mei also writes 南瓜 (烘南瓜子, 饅頭-南瓜堅果), so I-Mei is not consistent. Not a v1 row: data-only change is possible. |
| `eggs` | Eggs | 雞蛋 | 雞卵 | https://imec.imeifoods.com.tw/products/sesameeggrollgiftpack | kept, for the Taigi language PR | WEAK. Taigi: MOE gives 雞卵 ke-nn̄g for 雞蛋. I-Mei uses 雞卵 only in the pastry name 雞卵卷; elsewhere it writes 蛋 (蛋捲, 蛋餅皮, 蛋炒飯). BLOCKED: v1 frozen pair (Eggs/雞蛋). |
| `orange` | Orange | 柳丁 | 柳橙 | https://imec.imeifoods.com.tw/products/orangejuice | kept, for the Taigi language PR | KEEP TEMPLATE. I-Mei writes 柳橙 (a juice flavour). The template 柳丁 is the everyday Taiwan word; MOE examples write 柳丁 liú-ting. 柳橙 is the more formal Mandarin form. Not a Taigi improvement. |
| `almonds` | Almonds | 杏仁果 | 杏仁 | https://imec.imeifoods.com.tw/products/fish-and-almonds225g | kept, for the Taigi language PR | KEEP TEMPLATE. FLAG different products: 杏仁 also means apricot kernel (I-Mei 冰糖杏仁茶 uses that sense). 杏仁果 is the clear Taiwan word for almond nuts. Taigi: unsure. |
| `jujube` | Jujube | 棗子 | 紅棗 | https://imec.imeifoods.com.tw/products/longan-red-date-drink | kept, for the Taigi language PR | NOT A RENAME. FLAG different products: template 棗子 is the fresh Taiwan jujube (Indian jujube); I-Mei 紅棗 is the dried red date, used only as a tea ingredient. Could be a new row (Dried Red Dates). |
| `ginger` | Ginger | 薑 | 老薑 / 薑母 | https://imec.imeifoods.com.tw/products/imeipremium-fine-ginger-powder | kept, for the Taigi language PR | NOT A RENAME. I-Mei uses 老薑 (細老薑粉) and 薑母 (黑糖薑母片). 薑母 (old ginger) is a Taigi-flavoured word (kiunn-bó), not checked in MOE: unsure. Old ginger is a narrower product than the template 薑. |
