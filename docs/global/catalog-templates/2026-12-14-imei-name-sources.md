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
- No existing template item was renamed. The 8 names that differ are in the
  table *Names that differ*, kept for the Taigi language PR. Seven existing
  items were removed for health (see *Removed from the existing template*).
- EN names are plain grocery names, with no parentheses (no existing template
  item name has them).
- The 義美 template rows are in `apps/web/src/data/template/items/food.ts` (39
  rows) and `apps/web/src/data/template/items/personalCare.ts` (2 rows: Whey
  Protein, Collagen, with the other supplements). 20 rows were removed on
  2026-12-14 (see *Removed*), and 16 healthy everyday items were added (see
  *Healthy everyday items*).

## Owner decisions of 2026-12-14 (health rule, v1 rule)

The owner's words: "remove unhealthy items from existing template please.
among the unhealthy items, seasoning like 果醬 肉鬆 are ok because they are not
consumed in a large amount. Taiwanese traditional sweet drinks are ok since
those are considered healthy in another way. but for food like 蜂蜜蛋糕 甜甜圈
that are consumed with high calories and have no other healthy composition...
let's remove them. change the app's v1 rule, as we are changing existing
template frequently. let's follow a general guideline instead of stick to the
existing template which was a hand made draft"

What was done:

- 7 items of the first template were removed (next section).
- The v1 frozen-name rule is gone. The template may change or remove any row.
  The general guideline is now
  [catalog templates design 6.3.1](2026-12-10-catalog-templates-design.md).
  The one-time name fill keeps its own frozen copy and is not changed.

## Removed from the existing template (owner, 2026-12-14)

These 7 rows were in the template before this PR (all are v1 rows). They are
high in calories and have no other healthy part. The frozen fill copy
(`apps/web/src/data/catalogNameFillPairs.ts`) still holds their names, so the
one-time name fill still works for an old household row.

| id | EN | TW | Why |
|---|---|---|---|
| `donut` | Donut | 甜甜圈 | fried sweet pastry |
| `castella` | Castella | 蜂蜜蛋糕 | cake |
| `pineapple-bun` | Pineapple Bun | 菠蘿麵包 | sweet bread |
| `red-bean-bun` | Red Bean Bun | 紅豆麵包 | sweet bread |
| `frozen-waffles` | Frozen Waffles | 冷凍鬆餅 | sweet frozen pastry |

Kept on purpose: the seasonings and toppings eaten in small amounts
(`strawberry-jam` 草莓果醬, `pork-floss` 肉鬆, `fish-floss` 魚鬆,
`seaweed-crisp` 海苔酥, `sweet-chili-sauce` 甜辣醬) and the Taiwanese
traditional sweet drinks (`longan-red-date-tea` 桂圓紅棗茶, `almond-tea` 杏仁茶,
`brown-sugar-ginger-tea` 黑糖薑茶, `herbal-jelly-tea` 仙草茶).

What referred to them: only the template file
(`apps/web/src/data/template/items/food.ts`). No recipe, store, pack, onboarding
default, story, test or E2E spec named these ids or names. (A vendor story
has an unrelated demo item named "Frozen Waffles"; it does not read the
template.) A household that already has one of these rows keeps it. "Add from
template" no longer offers it, and the "Missing names" page and the Info tab
dropdown no longer propose a template name for it.

## Dictionary

The Taigi notes use the 教育部臺灣台語常用詞辭典 (Ministry of Education
dictionary of common Taiwanese words): https://sutian.moe.edu.tw
"MOE" in the notes means this dictionary. A note that says "not checked in MOE"
means the word was not looked up there.

## 義美 items kept (41)

All source pages are on `imec.imeifoods.com.tw`, the 義美 online shop, read on
2026-12-14. One row (水餃) comes from a collection page, not a product page.

| # | id | EN | TW | 義美 word, as on the site | Source | Note |
|---|---|---|---|---|---|---|
| 1 | `black-soy-milk` | Black Soy Milk | 黑豆奶 | 黑豆奶 | https://imec.imeifoods.com.tw/products/blacksoymilk | drink |
| 2 | `brown-rice-milk` | Brown Rice Milk | 糙米奶 | 糙米奶 | https://imec.imeifoods.com.tw/products/lesssugarbrownricemil | drink |
| 3 | `uht-milk` | UHT Milk | 保久乳 | 保久乳 | https://imec.imeifoods.com.tw/products/longlifemilk125ml | different from fresh 牛奶; template milk is generic EN suggestion was "UHT Milk (shelf-stable)". |
| 4 | `black-tea` | Black Tea | 紅茶 | 紅茶 | https://imec.imeifoods.com.tw/products/ceylonblacktea | 錫蘭 is a place name (Ceylon); strip it EN suggestion was "Black Tea (bottled)". |
| 5 | `longan-red-date-tea` | Longan Red Date Tea | 桂圓紅棗茶 | 桂圓紅棗茶 | https://imec.imeifoods.com.tw/products/longan-red-date-drink | drink EN suggestion was "Longan and Red Date Tea". |
| 6 | `almond-tea` | Almond Tea | 杏仁茶 | 杏仁茶 | https://imec.imeifoods.com.tw/products/imeicrystalsugar-almondtea-reducedsugar | 杏仁 here = apricot kernel EN suggestion was "Almond Tea (apricot kernel)". |
| 7 | `barley-tea` | Barley Tea | 麥茶 | 麥茶 | https://imec.imeifoods.com.tw/products/healthimei-barley-tea | tea bags |
| 8 | `black-bean-tea` | Black Bean Tea | 黑豆茶 | 黑豆茶 | https://imec.imeifoods.com.tw/products/healthimei-black-soybean-tea | tea bags |
| 9 | `black-sesame-powder` | Black Sesame Powder | 黑芝麻粉 | 黑芝麻粉 | https://imec.imeifoods.com.tw/products/blacksesamepowder |  |
| 10 | `mung-beans` | Mung Beans | 綠豆 | 綠豆 | https://imec.imeifoods.com.tw/products/mungbeans | dry beans |
| 11 | `red-beans` | Red Beans | 紅豆 | 紅豆 | https://imec.imeifoods.com.tw/products/redbeans | dry beans EN suggestion was "Red Beans (Adzuki)". |
| 12 | `black-bean-soy-sauce` | Black Bean Soy Sauce | 蔭油 | 蔭油 | https://imec.imeifoods.com.tw/products/blackbeansoysauce | a different product from 醬油 (brewed from black beans). Taigi soy sauce in MOE is 豆油 tāu-iû; 蔭油 not found on MOE page 1: unsure |
| 13 | `thick-soy-sauce` | Thick Soy Sauce | 油膏 | 油膏 | https://imec.imeifoods.com.tw/products/sweetthicksoysauce420ml | also 黑豆蔭油膏. MOE gives 豆油膏 tāu-iû-ko for 醬油膏 EN suggestion was "Thick Soy Sauce (soy paste)". |
| 14 | `rice-vinegar` | Rice Vinegar | 米醋 | 米酢 / 米醋 | https://imec.imeifoods.com.tw/products/ricevinegar200ml | 義美 writes 米酢. The TW name uses 醋, the form the MOE Taigi dictionary writes (tshòo). 米酢 is kept for the planned Taigi language. |
| 15 | `black-vinegar` | Black Vinegar | 烏醋 | 烏酢 / 烏醋 | https://imec.imeifoods.com.tw/products/blackvinegar200ml | 義美 writes 烏酢. The TW name uses 醋 (MOE tshòo). 烏酢 is kept for the planned Taigi language. |
| 16 | `mirin` | Mirin | 味醂 | 味醂 | https://imec.imeifoods.com.tw/products/mirin200ml |  |
| 17 | `canola-oil` | Canola Oil | 芥花油 | 芥花油 | https://imec.imeifoods.com.tw/products/100percentcanolaoil | a specific kind of the template 油 (Cooking Oil) |
| 18 | `sunflower-oil` | Sunflower Oil | 葵花油 | 葵花油 | https://imec.imeifoods.com.tw/products/100-percent-sunflower-oil |  |
| 19 | `flaxseed-oil` | Flaxseed Oil | 亞麻仁油 | 亞麻仁油 | https://imec.imeifoods.com.tw/products/imeihealth_flaxseedoil |  |
| 20 | `fried-shallot-oil` | Fried Shallot Oil | 紅蔥酥油 | 紅蔥酥油 | https://imec.imeifoods.com.tw/products/friedshallotoil |  |
| 21 | `chili-oil` | Chili Oil | 辣油 | 辣油 | https://imec.imeifoods.com.tw/products/imeichilloil |  |
| 22 | `peanut-butter` | Peanut Butter | 花生醬 | 花生醬 | https://imec.imeifoods.com.tw/products/peanutbutter |  |
| 23 | `chia-seeds` | Chia Seeds | 奇亞籽 | 奇亞籽 | https://imec.imeifoods.com.tw/products/healthimei_chiaseed |  |
| 24 | `raisins` | Raisins | 葡萄乾 | 葡萄乾 | https://imec.imeifoods.com.tw/products/fewels-jumbo-raisins |  |
| 25 | `pumpkin-seeds` | Pumpkin Seeds | 南瓜子 | 南瓜子 | https://imec.imeifoods.com.tw/products/roastedpumpkinseeds |  |
| 26 | `peanuts` | Peanuts | 花生 | 花生 | https://imec.imeifoods.com.tw/products/friedsaltedpeanuts | I-Mei writes 花生, not the Taigi 塗豆 (MOE thôo-tāu) |
| 27 | `dried-red-dates` | Dried Red Dates | 紅棗 | 紅棗 | https://imec.imeifoods.com.tw/products/longan-red-date-drink | Dried red dates. A new row, separate from the existing 棗子 (Jujube, the fresh fruit). 義美 uses 紅棗 only as a tea ingredient. |
| 28 | `soda-crackers` | Soda Crackers | 蘇打餅 | 蘇打餅 | https://imec.imeifoods.com.tw/products/sodacracker3flavours |  |
| 29 | `sweet-rice-cake` | Sweet Rice Cake | 甜粿 | 甜粿 | https://imec.imeifoods.com.tw/products/stickyricecakeoriginal360g | Taigi: MOE gives 甜粿 tinn-kué for 年糕. Seasonal EN suggestion was "Sweet Rice Cake (nian gao)". |
| 30 | `taiwanese-sticky-rice` | Taiwanese Sticky Rice | 米糕 | 米糕 | https://imec.imeifoods.com.tw/products/traditional-rice-cake | frozen EN suggestion was "Sticky Rice (migao)". |
| 31 | `steamed-buns` | Steamed Buns | 饅頭 | 饅頭 | https://imec.imeifoods.com.tw/products/taiwanmilksteamedbread | frozen EN suggestion was "Steamed Buns (mantou)". |
| 32 | `stuffed-buns` | Stuffed Buns | 包子 | 包子 | https://imec.imeifoods.com.tw/products/frozenbunpork | frozen EN suggestion was "Stuffed Buns (baozi)". |
| 33 | `egg-pancake-wrappers` | Egg Pancake Wrappers | 蛋餅皮 | 蛋餅皮 | https://imec.imeifoods.com.tw/products/imei_oriental_plain_pancake | frozen |
| 34 | `scallion-pancakes` | Scallion Pancakes | 蔥抓餅 | 蔥抓餅 | https://imec.imeifoods.com.tw/products/flaky_scallion_pancake | frozen; template has 蔥花麵包 (bread), a different item EN suggestion was "Scallion Pancakes (frozen)". |
| 35 | `gua-bao` | Gua Bao | 刈包 | 刈包 | https://imec.imeifoods.com.tw/products/刈包套組 | Taigi word (koah-pau), not checked in MOE EN suggestion was "Gua Bao (folded buns)". |
| 36 | `pickled-mustard-greens` | Pickled Mustard Greens | 酸菜 | 酸菜 | https://imec.imeifoods.com.tw/products/pickled_mustard_green |  |
| 37 | `dumplings` | Dumplings | 水餃 | 水餃 | https://imec.imeifoods.com.tw/collections/fried-rice-and-noodles-and-dumplings | From a collection page (a list of products), not a product page. Only the collection name was read. EN suggestion was "Dumplings (frozen)". |
| 38 | `ginger-powder` | Ginger Powder | 薑粉 | 薑粉 | https://imec.imeifoods.com.tw/products/imeipremium-fine-ginger-powder |  |
| 39 | `brown-sugar-ginger-tea` | Brown Sugar Ginger Tea | 黑糖薑茶 | 黑糖薑茶 | https://imec.imeifoods.com.tw/products/imeipremiumbrownsugarandgingertea |  |
| 40 | `whey-protein` | Whey Protein | 乳清蛋白 | 乳清蛋白 | https://imec.imeifoods.com.tw/products/biomedimei_wproteinpowder_wpc_300g | supplement (personal care); W PROTEIN is a line name |
| 41 | `collagen` | Collagen | 膠原蛋白 | 膠原蛋白 | https://imec.imeifoods.com.tw/products/biomedimei_fish_collagen | supplement |

## Removed (owner, 2026-12-14: encourage healthier eating)

The owner removed these 20 rows before the PR merged: "I would like to encourage
our users to eat healthier." They are not in the template. The research is
kept here. The refined-flour staples and festival foods (饅頭, 包子, 刈包, 蔥抓餅,
蛋餅皮, 蘇打餅, 米糕, 甜粿) and 紅蔥酥油 stay.

| id | EN | TW | Reason group | Source |
|---|---|---|---|---|
| `puff-pastry-sticks` | Puff Pastry Sticks | 千層派 | Pastries and cookies | https://imec.imeifoods.com.tw/products/almondpuffpastry |
| `cream-wafers` | Cream Wafers | 夾心酥 | Pastries and cookies | https://imec.imeifoods.com.tw/products/creamwafervaluepackmilk |
| `mini-cream-puffs` | Mini Cream Puffs | 小泡芙 | Pastries and cookies | https://imec.imeifoods.com.tw/products/milkpuff-milk |
| `wafer-rolls` | Wafer Rolls | 威化捲 | Pastries and cookies | https://imec.imeifoods.com.tw/products/waffleroll-chocolate-72g |
| `thin-crisp-cookies` | Thin Crisp Cookies | 煎餅 | Pastries and cookies | https://imec.imeifoods.com.tw/products/imeicookiepeanut |
| `egg-roll-cookies` | Egg Roll Cookies | 蛋捲 | Pastries and cookies | https://imec.imeifoods.com.tw/products/eggroll |
| `pineapple-cake` | Pineapple Cake | 鳳梨酥 | Pastries and cookies | https://imec.imeifoods.com.tw/products/traditionalpineapplecake |
| `silver-thread-rolls` | Silver Thread Rolls | 銀絲捲 | Pastries and cookies | https://imec.imeifoods.com.tw/products/steamedsliceroll |
| `milk-caramels` | Milk Caramels | 牛奶糖 | Candy and sweets | https://imec.imeifoods.com.tw/products/softchewy-caramel-lightly-salted |
| `gummies` | Gummies | 軟糖 | Candy and sweets | https://imec.imeifoods.com.tw/products/fruitchewcandystrawberrygrapelemon |
| `walnut-date-candy` | Walnut Date Candy | 核棗糕 | Candy and sweets | https://imec.imeifoods.com.tw/products/walnutdatebar |
| `sesame-rice-crisps` | Sesame Rice Crisps | 麻粩 | Candy and sweets | https://imec.imeifoods.com.tw/products/sesamericecrispy |
| `konjac-jelly` | Konjac Jelly | 蒟蒻果凍 | Candy and sweets | https://imec.imeifoods.com.tw/products/konjac-jelly-apple |
| `rice-crackers` | Rice Crackers | 米果 | High-GI snack | https://imec.imeifoods.com.tw/products/healthimei_curry-rice-crunch |
| `milk-tea` | Milk Tea | 奶茶 | Sweet drinks and desserts | https://imec.imeifoods.com.tw/products/milktealight |
| `juice` | Juice | 果汁 | Sweet drinks and desserts | https://imec.imeifoods.com.tw/products/applejuice |
| `ice-cream` | Ice Cream | 冰淇淋 | Sweet drinks and desserts | https://imec.imeifoods.com.tw/collections/ice-cream |
| `instant-tapioca-pearls` | Instant Tapioca Pearls | 即食珍珠 | Sweet drinks and desserts | https://imec.imeifoods.com.tw/products/instantbrownsugarpearls |
| `fried-rice` | Fried Rice | 炒飯 | Frozen ready meals | https://imec.imeifoods.com.tw/products/set_3pc_ip_fried_rice |
| `braised-pork-belly` | Braised Pork Belly | 爌肉 | Frozen ready meals | https://imec.imeifoods.com.tw/products/braised_pork |

## Healthy everyday items (owner, 2026-12-14)

The owner asked for healthy everyday items common in Taiwanese households. These
16 rows are NOT 義美 names. The TW name is the everyday Taiwan Mandarin word.
Taigi words wait for the planned `taigi` language (design #642). Each word was
looked up by hand, one at a time: in 萌典 (moedict.tw, the MOE Mandarin
dictionary) when it has the word, else on a Taiwan government or Taiwanese
retailer page that uses it. Read on 2026-12-14.

Rows in `food.ts` (13) and `produce.ts` (3, fresh vegetables).

| id | EN | TW | Source for the TW word | Why it is healthy |
|---|---|---|---|---|
| `plain-yogurt` | Plain Yogurt | 無糖優格 | https://www.moedict.tw/優格 (優格; 無糖 = no sugar). Unsweetened milk advice: https://mohw.gov.tw/cp-16-37231-1.html | protein and calcium, no added sugar |
| `unsweetened-green-tea` | Unsweetened Green Tea | 無糖綠茶 | https://www.moedict.tw/綠茶 (綠茶). "Choose 無糖" advice: https://mohw.gov.tw/cp-16-37231-1.html | a drink with no sugar |
| `dried-tofu` | Dried Tofu | 豆干 | https://www.moedict.tw/豆干 | plant protein |
| `mackerel` | Mackerel | 鯖魚 | https://fae.moa.gov.tw/redirect_files.php?id=17955 (農業部 food education page). Not in 萌典 | fish with omega-3 (DHA, EPA) |
| `salmon` | Salmon | 鮭魚 | https://www.moedict.tw/鮭魚 | fish with omega-3 |
| `milkfish` | Milkfish | 虱目魚 | https://www.moedict.tw/虱目魚 | lean fish, a Taiwanese staple |
| `multigrain-rice` | Multigrain Rice | 五穀米 | https://mohw.gov.tw/dl-85742-19ab0dfa-2bbf-437c-bf4b-0263118e323f.html. Not in 萌典. UNSURE: the search summary says the page writes 五穀飯 (the cooked dish); 五穀米 (the raw mix) was not seen on a government page | whole grains, more fibre than white rice |
| `black-beans` | Black Beans | 黑豆 | https://www.moedict.tw/黑豆 | legume: protein and fibre |
| `soybeans` | Soybeans | 黃豆 | https://www.moedict.tw/黃豆 | legume: protein and fibre |
| `chickpeas` | Chickpeas | 鷹嘴豆 | https://www.moa.gov.tw/ws.php?id=2509800 (農業部). Not in 萌典 | legume: protein and fibre |
| `whole-wheat-bread` | Whole Wheat Bread | 全麥吐司 | https://www.moedict.tw/吐司 (吐司). UNSURE: no government or retailer page with 全麥吐司 was read; 全麥 is not a 萌典 entry | whole grain bread instead of white |
| `unsalted-mixed-nuts` | Unsalted Mixed Nuts | 無調味綜合堅果 | https://www.costco.com.tw/p/1671929 (Costco Taiwan, "無調味綜合堅果"). 堅果: https://www.moedict.tw/堅果 | nuts with no added salt or sugar |
| `walnuts` | Walnuts | 核桃 | https://www.moedict.tw/核桃 | nuts with omega-3 (ALA) |
| `chinese-yam` | Chinese Yam | 山藥 | https://www.moedict.tw/山藥 | a whole starchy vegetable |
| `amaranth` | Amaranth | 莧菜 | https://www.moedict.tw/莧菜 | Taiwanese leafy green: iron, calcium |
| `chinese-kale` | Chinese Kale | 芥藍菜 | https://kmweb.moa.gov.tw/knowledgebase.php?id=166059 (農業部 knowledge base; its title reads "採收時間及遮陰對芥藍菜…"). Not in 萌典 (芥藍 and 芥蘭 not found) | Taiwanese leafy green |

### Skipped: the template already has them

燕麥片 (Oats), 糙米 (Brown Rice), 豆腐 (Tofu), 雞蛋 (Eggs), 牛奶 (Milk), 豆漿
(Soy Milk; 無糖豆漿 would be a near-synonym), 毛豆 (Edamame), 綠豆 and 紅豆 (Mung
Beans, Red Beans), 地瓜 (Sweet Potato), 地瓜葉 (Sweet Potato Leaves), 空心菜
(Water Spinach), 菠菜 (Spinach), 青江菜 (Bok Choy), 青菜 (Leafy Greens), 萵苣
(Lettuce), 秋葵 (Okra), 青花菜 (Broccoli), 香蕉 (Banana), 芭樂 (Guava), 杏仁果
(Almonds), 腰果 (Cashews), 南瓜子 (Pumpkin Seeds), 花生 (Peanuts), 奇亞籽 (Chia
Seeds), 雞胸肉 (Chicken Breast), 瓶裝水 (Bottled Water), 麥茶 (Barley Tea).

## Words for the planned Taigi language

| id | Word | Note |
|---|---|---|
| `rice-vinegar` | 米酢 | 義美's spelling. MOE writes 醋. |
| `black-vinegar` | 烏酢 | 義美's spelling. MOE writes 醋. |

## Names that differ from existing items (8): kept, for the Taigi language PR

No existing item was renamed in this PR. When this table was written, design
6.2 froze the 84 v1 name pairs. The owner dropped that rule on 2026-12-14
(design 6.3.1), so the rows marked BLOCKED below may now be renamed in a later
PR. A later PR will add these words in a NEW language, with aliases.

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

### Kept after all (owner, 2026-12-14)

Owner: "keep 運動飲料 because there are compositions essential to human body (similar to 鹽糖, necessary when doing sports). keep 泡麵 because it's very widely used everyday items, even though it's unhealthy. remove the rest."

| id | EN | TW | Why it stays |
|---|---|---|---|
| `sports-drink` | Sports Drink | 運動飲料 | salts and sugar the body needs during sports, like 鹽糖 |
| `instant-noodles` | Instant Noodles | 泡麵 | a very common everyday item, even though it is unhealthy |
