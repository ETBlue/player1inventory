# More food batch: rows, names and sources (plan PR T1b)

Date: 2026-12-21. Branch: `feature/templates-t1b-food`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.4
and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #699. Status: 🚧 waiting for the owner's review (Q28).

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 93 | the end of `apps/web/src/data/template/items/food.ts` |
| New tags, stores, units, item kinds | none | |
| Older rows changed | none | |
| Template after the batch | 495 items (402 + 93), 37 tags | |

Rows by area:

| Area | Rows |
|---|---|
| Seasonings and sauces | 25 |
| Baking and cooking powders | 10 |
| Noodles, grains and dry goods | 18 |
| Eggs, tofu and dairy | 8 |
| Meat and seafood | 14 |
| Frozen vegetables and wrappers | 6 |
| Canned and pickled | 3 |
| Drinks | 8 |
| Bread | 1 |

## Rules used

The rules of the earlier batches ([household](2026-12-19-household-batch-sources.md),
[personal care](2026-12-20-personal-care-batch-sources.md)), with these points for this
batch:

- **What is new.** Before the batch, `food.ts` had 84 rows and `produce.ts` 72. The batch
  fills the gaps: Taiwanese sauces and spices (沙茶醬, 豆瓣醬, 蠔油, 香油, 黑麻油, 米酒,
  五香粉), flours and starches, dry goods (麵線, 米粉, 冬粉, 蝦米, 乾香菇), pork cuts and
  seafood, eggs (皮蛋, 鹹蛋, 茶葉蛋), dairy, wrappers, coffee and Taiwanese traditional
  drinks. No row repeats an older row of any items file (the template test checks every
  name).
- **Names** (design 6.3.1 rules 3, 4, 7 and 8; design guide *Voice & Tone › Copy
  Guidelines › Item names*). Each TW name is the generic word in a Taiwan shop's product
  names or in 萌典, with no brand. Items with their own name keep it: 中筋麵粉, 高筋麵粉 and
  低筋麵粉 (three different flours), 黑麻油, 豬梅花, 鮪魚罐頭, 希臘優格. No row needs
  brackets. No row is a general category, so no row has a description. 鮪魚罐頭 is one of
  the examples in the description of the older general entry 罐頭.
- **Healthier eating** (design 6.3.1 rule 2). Seasonings and toppings are eaten in small
  amounts (美乃滋, 烤肉醬, 黑糖, 蜂蜜). 冬瓜茶, 酸梅湯 and 青草茶 are Taiwanese traditional
  drinks. Left out for this rule: processed meat (貢丸, 香腸, 培根, 火腿), fried frozen food,
  sweet mixes (鬆餅粉, 可可粉), 湯圓. See *Open questions*.
- **Item kind.** Every row is `shopping: 'food'` (supermarkets, hypermarkets, warehouse
  stores), except 法國麵包: `bread` (bakeries, supermarkets), like 吐司.
- **Tags** follow the older food rows. Seasonings, starches, yeast and baking powder:
  Seasonings. Flours, noodles, rice, seeds, wrappers, 蘿蔔糕 and 餛飩: Grains. Eggs, tofu and
  dairy: Produce (like 雞蛋 and 優格（無糖）). Meat and seafood, dried shrimp and fish:
  Meat (like 鯖魚). Each row also has one preservation tag.
- **Units.** A seasoning is counted by the package (`consumeAmount` 0.1, like 米醋). Flour,
  rice, seeds, meat and seafood are counted in grams, like the older rows. Countable things
  are counted in pieces: eggs, cheese slices, wontons, fish balls, turnip cake slices, drip
  bags. The pack sizes are common sizes, not a source: a person changes them on the item
  page.
- **Expiry.** Only where a printed date matters: fresh dairy, eggs, fresh tofu skin, fresh
  wrappers, 蘿蔔糕, 酸梅湯 (a fresh drink) and yeast. 15 rows. Every other row is
  `disabled`. No row sets `expirationThreshold` (Q35, Q63). See *Expiry check*.

## Sources

Pages read on 2026-12-21. "Search" = read only in a web search result; the page itself was
not opened. Costco Taiwan category pages: the product names on the first pages.
萬家福 (the online shop of the template store PROSPERiTY PLAZA): its search page for the
word, `https://online.uni-prosperity.com.tw/zh/search?q=<word>`; the row is kept when
product names on it contain the word.

| Letter | Page |
|---|---|
| CS | Costco Taiwan, 油調味: https://www.costco.com.tw/c/90702 |
| CB | Costco Taiwan, 烘焙、南北雜貨: https://www.costco.com.tw/c/90701 |
| CN | Costco Taiwan, 米、麵: https://www.costco.com.tw/c/90601 |
| CC | Costco Taiwan, 罐頭、調理食品: https://www.costco.com.tw/c/90703 |
| CM | Costco Taiwan, 冷凍海鮮、肉品: https://www.costco.com.tw/c/90801 |
| CV | Costco Taiwan, 冷凍蔬果: https://www.costco.com.tw/c/90803 |
| CF | Costco Taiwan, 冷凍調理: https://www.costco.com.tw/c/90804 |
| CR | Costco Taiwan, 冷藏生鮮: https://www.costco.com.tw/c/90901 |
| CD | Costco Taiwan, 沖泡、沖調: https://www.costco.com.tw/c/90101 |
| CK | Costco Taiwan, 咖啡: https://www.costco.com.tw/c/90206 |
| CJ | Costco Taiwan, 飲料、果汁: https://www.costco.com.tw/c/90208 |
| CT | Costco Taiwan, 堅果、肉乾: https://www.costco.com.tw/c/90104 |
| CW | Costco Taiwan menu, 礦泉水、氣泡水 (c/90304), on https://www.costco.com.tw/ |
| W | 萬家福 online shop search, `https://online.uni-prosperity.com.tw/zh/search?q=<word>` |
| M | 萌典 (MOE dictionary), `https://www.moedict.tw/<word>`: 沙茶, 番茄醬, 豆瓣醬, 蠔油, 香油, 麻油, 米酒, 八角, 花椒, 味噌, 柴魚, 昆布, 冰糖, 黑糖, 蜂蜜, 芝麻醬, 豆腐乳, 辣椒醬, 白醋, 豆豉, 中筋麵粉, 高筋麵粉, 低筋麵粉, 太白粉, 酵母, 奶油, 鮮奶油, 麵線, 米粉, 冬粉, 糯米, 薏仁, 小米, 潤餅, 香菇, 蝦米, 枸杞, 白木耳, 紫菜, 海苔, 蓮子, 開心果, 蝦仁, 花枝, 鱈魚, 蛤蜊, 里肌, 排骨, 魚丸, 餛飩, 蘿蔔糕, 起司, 奶粉, 皮蛋, 鹹蛋, 茶葉蛋, 酸梅湯, 鮪魚, 花瓜, 麵筋, 豆皮 |
| S1 | Search: uptogo, 家樂福 sells 餃子皮 and 餛飩皮, cold and frozen: https://uptogo.com.tw/?p=1722925 |
| S2 | Search: Costco Taiwan 潤餅皮 product page: https://www.costco.com.tw/p/47077 |
| S3 | Search: TVBS 健康2.0, 三色豆 (peas, carrot, corn; usually frozen): https://health.tvbs.com.tw/nutrition/362336 |
| S4 | Search: Costco Taiwan 希臘優格 product page: https://www.costco.com.tw/p/599369 |
| S5 | Search: Costco Taiwan 牛肉火鍋片 product page: https://www.costco.com.tw/p/134541-B |
| S6 | Search: 農業部, 青草茶 and 冬瓜茶 as Taiwanese drinks: https://kmweb.moa.gov.tw/redirect_files.php?id=156916 ; 天下, 冬瓜茶: https://www.cw.com.tw/article/5083238 |

Not used: the 萬家福 category pages show only 24 products each, and the Costco search page
does not show products without a browser.

## Expiry check

| Rows | Date printed | Why it matters | Recommend | Source |
|---|---|---|---|---|
| 奶油, 鮮奶油, 起司片, 起司絲, 希臘優格 | yes | fresh dairy goes bad | track | W (product pages show 到貨效期) |
| 皮蛋, 鹹蛋, 茶葉蛋 | yes | egg products go bad | track | W, CC |
| 豆皮 | yes | fresh tofu skin goes bad in days | track | W |
| 水餃皮, 餛飩皮, 潤餅皮 | yes | fresh dough dries and spoils; Costco promises only 2 days before the date (S2) | track | S1, S2 |
| 蘿蔔糕 | yes | cold or frozen; spoils after the date | track | W |
| 酸梅湯 | yes | a fresh drink; W says about 4 days | track | W |
| 酵母粉 | yes | old yeast does not raise the dough | track | W |
| Frozen meat and seafood | yes | kept frozen for months; the older frozen meat rows track no date | leave off (open question 3) | CM |
| 美乃滋, 味噌 | yes | keep long in the fridge | leave off | W |
| Seasonings, flours, dry goods, canned food, coffee, bottled drinks | yes | they keep long, or only get weaker | leave off | none |
| 蛤蜊 | no (sold live) | bought fresh, eaten the same day | off | none |

## Open questions for the owner

1. **Butter.** One row 奶油, or two rows 奶油（有鹽） and 奶油（無鹽）? Shops sell both (W:
   安佳有鹽奶油; CR: 無鹽奶油).
2. **Older food rows with no expiry setting.** 牛奶, 雞蛋, 豆腐, 豆干, 豆漿, 優格（無糖）,
   仙草茶 and the older frozen meat rows have no `expirationMode`, so they track no date.
   Should the fresh ones (milk, eggs, tofu, yogurt, soy milk) track a date like this batch?
3. **Frozen meat and seafood.** This batch tracks no date on them, like the older frozen
   meat rows. OK?
4. **乾香菇 and 水餃皮.** The bracket rule puts "how it is kept" in brackets (烏龍麵（冷凍）),
   but people say 乾香菇 and buy it as its own product, so the row is 乾香菇. The search
   source writes 餃子皮; the row is 水餃皮, the everyday word, next to the older 水餃 row.
   Keep both names?
5. **美乃滋.** Costco writes 美奶滋; 萬家福 and most products write 美乃滋. The row is 美乃滋.
6. **A Baking tag?** Flours are under Grains; starches, yeast and baking powder under
   Seasonings. Add a Baking Supplies 烘焙材料 tag instead?
7. **Left out.** Add any of these? Processed meat: 貢丸, 香腸, 培根, 火腿 (health rule 2);
   湯圓 (a traditional sweet); 米漿 (W lists only 糙米漿, close to the older 糙米奶 row);
   tea leaves such as 烏龍茶 (the name is also a bottled drink); 脆瓜 (next to 花瓜);
   雜糧麵包 (no source found); frozen 藍莓 (fruit, a produce row).
8. **Search-only rows.** 水餃皮, 餛飩皮 and 潤餅皮 come only from search results (S1, S2;
   潤餅 is in 萌典). Keep them?
9. **地瓜粉.** Most 地瓜粉 sold in Taiwan is tapioca starch (W: 日正寶島地瓜粉 (木薯粉)).
   The row keeps the word people use; the EN name is Sweet Potato Starch. OK?

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces or grams. Tags: the template tag keys. Item kind: `food`, except
`baguette` (`bread`).

#### Seasonings and sauces

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `shacha-sauce` | Shacha Sauce | 沙茶醬 | can | room-temperature, seasonings | disabled | CS (青花椒沙茶醬), W |
| `ketchup` | Ketchup | 番茄醬 | bottle | room-temperature, seasonings | disabled | M, W |
| `chili-bean-paste` | Chili Bean Paste | 豆瓣醬 | can | room-temperature, seasonings | disabled | M, W |
| `oyster-sauce` | Oyster Sauce | 蠔油 | bottle | room-temperature, seasonings | disabled | M, W |
| `sesame-oil` | Sesame Oil | 香油 | bottle | room-temperature, seasonings | disabled | M, W |
| `black-sesame-oil` | Black Sesame Oil | 黑麻油 | bottle | room-temperature, seasonings | disabled | M (麻油), W |
| `rice-cooking-wine` | Rice Cooking Wine | 米酒 | bottle | room-temperature, seasonings | disabled | M |
| `white-pepper` | White Pepper | 白胡椒粉 | bottle | room-temperature, seasonings | disabled | CS, W |
| `black-pepper` | Black Pepper | 黑胡椒 | bottle | room-temperature, seasonings | disabled | CS, W |
| `five-spice-powder` | Five-Spice Powder | 五香粉 | bottle | room-temperature, seasonings | disabled | W |
| `star-anise` | Star Anise | 八角 | pack | room-temperature, seasonings | disabled | M, W |
| `sichuan-pepper` | Sichuan Pepper | 花椒 | pack | room-temperature, seasonings | disabled | M, W |
| `miso` | Miso | 味噌 | box | refrigerated, seasonings | disabled | M, W |
| `bonito-flakes` | Bonito Flakes | 柴魚片 | pack | room-temperature, seasonings | disabled | M (柴魚), CB, W |
| `kombu` | Kombu | 昆布 | pack | room-temperature, seasonings | disabled | M, W |
| `rock-sugar` | Rock Sugar | 冰糖 | pack | room-temperature, seasonings | disabled | M, CB, W |
| `brown-sugar` | Brown Sugar | 黑糖 | pack | room-temperature, seasonings | disabled | M, CB, W |
| `honey` | Honey | 蜂蜜 | bottle | room-temperature, sweets | disabled | M, CB, W |
| `sesame-paste` | Sesame Paste | 芝麻醬 | can | room-temperature, seasonings | disabled | M, W |
| `mayonnaise` | Mayonnaise | 美乃滋 | bottle | refrigerated, seasonings | disabled | W (Costco CS writes 美奶滋) |
| `fermented-tofu` | Fermented Tofu | 豆腐乳 | can | room-temperature, seasonings | disabled | M, W |
| `chili-sauce` | Chili Sauce | 辣椒醬 | bottle | room-temperature, seasonings | disabled | M, W |
| `barbecue-sauce` | Barbecue Sauce | 烤肉醬 | bottle | room-temperature, seasonings | disabled | W |
| `white-vinegar` | White Vinegar | 白醋 | bottle | room-temperature, seasonings | disabled | M, W |
| `fermented-black-beans` | Fermented Black Beans | 豆豉 | pack | room-temperature, seasonings | disabled | M, W |

#### Baking and cooking powders

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `all-purpose-flour` | All-Purpose Flour | 中筋麵粉 | pack of 1000 g | room-temperature, grains | disabled | M, CB, W |
| `bread-flour` | Bread Flour | 高筋麵粉 | pack of 1000 g | room-temperature, grains | disabled | M, CB, W |
| `cake-flour` | Cake Flour | 低筋麵粉 | pack of 1000 g | room-temperature, grains | disabled | M, W |
| `potato-starch` | Potato Starch | 太白粉 | pack | room-temperature, seasonings | disabled | M, W |
| `sweet-potato-starch` | Sweet Potato Starch | 地瓜粉 | pack | room-temperature, seasonings | disabled | W |
| `cornstarch` | Cornstarch | 玉米粉 | pack | room-temperature, seasonings | disabled | W |
| `yeast` | Yeast | 酵母粉 | pack | room-temperature, seasonings | date | M (酵母), W |
| `baking-powder` | Baking Powder | 泡打粉 | can | room-temperature, seasonings | disabled | W |
| `butter` | Butter | 奶油 | box | refrigerated, produce | date | M, CR (無鹽奶油), W |
| `whipping-cream` | Whipping Cream | 鮮奶油 | box | refrigerated, produce | date | M, W |

#### Noodles, grains and dry goods

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `thin-wheat-noodles` | Thin Wheat Noodles | 麵線 | pack | room-temperature, grains | disabled | M, W |
| `rice-vermicelli` | Rice Vermicelli | 米粉 | pack | room-temperature, grains | disabled | M, CN, W |
| `glass-noodles` | Glass Noodles | 冬粉 | pack | room-temperature, grains | disabled | M, W |
| `pasta` | Pasta | 義大利麵 | pack of 500 g | room-temperature, grains | disabled | CN, W |
| `flat-rice-noodles` | Flat Rice Noodles | 粄條 | pack | room-temperature, grains | disabled | W; CN (客家板條) |
| `glutinous-rice` | Glutinous Rice | 糯米 | pack of 600 g | room-temperature, grains | disabled | M |
| `jobs-tears` | Job's Tears | 薏仁 | pack of 600 g | room-temperature, grains | disabled | M, W |
| `millet` | Millet | 小米 | pack of 600 g | room-temperature, grains | disabled | M, W |
| `quinoa` | Quinoa | 藜麥 | pack of 500 g | room-temperature, grains | disabled | CN |
| `lotus-seeds` | Lotus Seeds | 蓮子 | pack | room-temperature, grains | disabled | M, W |
| `dried-shiitake` | Dried Shiitake | 乾香菇 | pack | room-temperature, mushrooms | disabled | M (香菇), W (高山香菇) |
| `white-fungus` | White Fungus | 白木耳 | pack | room-temperature, mushrooms | disabled | M, W |
| `dried-shrimp` | Dried Shrimp | 蝦米 | pack | room-temperature, meat | disabled | M |
| `dried-anchovies` | Dried Anchovies | 小魚乾 | pack | room-temperature, meat | disabled | W (two rows only) |
| `dried-laver` | Dried Laver | 紫菜 | pack | room-temperature, vegetables | disabled | M, W |
| `roasted-seaweed` | Roasted Seaweed | 海苔 | pack | room-temperature, snacks | disabled | M, CT, W |
| `goji-berries` | Goji Berries | 枸杞 | pack | room-temperature, snacks | disabled | M, CB, W |
| `pistachios` | Pistachios | 開心果 | pack | room-temperature, snacks | disabled | M, CT, W |

#### Eggs, tofu and dairy

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `century-eggs` | Century Eggs | 皮蛋 | pack of 4 piece-ke | room-temperature, produce | date | M, W |
| `salted-eggs` | Salted Eggs | 鹹蛋 | pack of 4 piece-ke | refrigerated, produce | date | M, W |
| `tea-eggs` | Tea Eggs | 茶葉蛋 | pack of 8 piece-ke | refrigerated, cooked | date | M, CC, W |
| `tofu-skin` | Tofu Skin | 豆皮 | pack | refrigerated, produce | date | M, W |
| `cheese-slices` | Cheese Slices | 起司片 | pack of 12 slice | refrigerated, produce | date | M (起司), W |
| `shredded-cheese` | Shredded Cheese | 起司絲 | pack | refrigerated, produce | date | W |
| `greek-yogurt` | Greek Yogurt | 希臘優格 | box of 450 g | refrigerated, produce | date | W, S4 |
| `milk-powder` | Milk Powder | 奶粉 | can | room-temperature, drinks | disabled | M, CD, W |

#### Meat and seafood

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `ground-pork` | Ground Pork | 豬絞肉 | pack of 300 g | frozen, meat | disabled | CM, W |
| `pork-loin` | Pork Loin | 豬里肌 | pack of 300 g | frozen, meat | disabled | M (里肌), CM, W |
| `pork-shoulder` | Pork Shoulder | 豬梅花 | pack of 300 g | frozen, meat | disabled | CM, W |
| `pork-ribs` | Pork Ribs | 排骨 | pack of 500 g | frozen, meat | disabled | M, W |
| `beef-slices` | Beef Slices | 牛肉片 | pack of 200 g | frozen, meat | disabled | W, S5 |
| `chicken-wings` | Chicken Wings | 雞翅 | pack of 300 g | frozen, meat | disabled | CM (翅中), W |
| `peeled-shrimp` | Peeled Shrimp | 蝦仁 | pack of 300 g | frozen, meat | disabled | M, CM, W |
| `squid` | Squid | 透抽 | pack of 300 g | frozen, meat | disabled | CM, W |
| `cuttlefish` | Cuttlefish | 花枝 | pack of 300 g | frozen, meat | disabled | M, CM, W |
| `tilapia-fillet` | Tilapia Fillet | 鯛魚片 | pack of 300 g | frozen, meat | disabled | CM, W |
| `cod` | Cod | 鱈魚 | pack of 300 g | frozen, meat | disabled | M |
| `clams` | Clams | 蛤蜊 | pack of 600 g | refrigerated, meat | disabled | M |
| `fish-balls` | Fish Balls | 魚丸 | pack of 20 piece-ke | frozen, prepared | disabled | M, W |
| `wontons` | Wontons | 餛飩 | pack of 20 piece-ge | frozen, grains | disabled | M, CF (鮮蝦雲吞), W |

#### Frozen vegetables and wrappers

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `mixed-vegetables` | Mixed Vegetables | 三色豆 | pack of 500 g | frozen, vegetables | disabled | W (三色混蔬), S3, CV (冷凍蔬菜) |
| `corn-kernels` | Corn Kernels | 玉米粒 | pack of 500 g | frozen, vegetables | disabled | W |
| `dumpling-wrappers` | Dumpling Wrappers | 水餃皮 | pack | refrigerated, grains | date | S1 (餃子皮) |
| `wonton-wrappers` | Wonton Wrappers | 餛飩皮 | pack | refrigerated, grains | date | S1 |
| `spring-roll-wrappers` | Spring Roll Wrappers | 潤餅皮 | pack | refrigerated, grains | date | M (潤餅), S2 |
| `turnip-cake` | Turnip Cake | 蘿蔔糕 | pack of 10 slice | refrigerated, grains | date | M, W |

#### Canned and pickled

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `canned-tuna` | Canned Tuna | 鮪魚罐頭 | can | room-temperature, prepared | disabled | M (鮪魚), W (水煮鮪魚) |
| `canned-gluten` | Canned Gluten | 麵筋 | can | room-temperature, prepared | disabled | M, W |
| `pickled-cucumbers` | Pickled Cucumbers | 花瓜 | can | room-temperature, prepared | disabled | M, W |

#### Drinks

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `coffee-beans` | Coffee Beans | 咖啡豆 | bag of 450 g | room-temperature, drinks | disabled | CK, W |
| `drip-bag-coffee` | Drip Bag Coffee | 濾掛咖啡 | box of 10 pack | room-temperature, drinks | disabled | CK, W |
| `instant-coffee` | Instant Coffee | 即溶咖啡 | can | room-temperature, drinks | disabled | CK, W |
| `sparkling-water` | Sparkling Water | 氣泡水 | bottle | room-temperature, drinks | disabled | CW, W |
| `coconut-water` | Coconut Water | 椰子水 | bottle | room-temperature, drinks | disabled | CJ (椰子汁, 西瓜椰子水), W |
| `winter-melon-tea` | Winter Melon Tea | 冬瓜茶 | pack | room-temperature, drinks | disabled | W; S6 |
| `sour-plum-drink` | Sour Plum Drink | 酸梅湯 | bottle of 946 ml | refrigerated, drinks | date | M, CJ (酸梅汁), W |
| `green-herb-tea` | Green Herb Tea | 青草茶 | bottle | room-temperature, drinks | disabled | W; S6 |

#### Bread

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `baguette` | Baguette | 法國麵包 | piece-tiao | room-temperature, bakery | disabled | W |
