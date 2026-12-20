# More food batch: rows, names and sources (plan PR T1b)

Date: 2026-12-21. Branch: `feature/templates-t1b-food`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.4
and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #699. Status: 🚧 waiting for the owner's review (Q28). Changed after the owner's first
review (2026-12-21): a Baking Supplies tag, 5 more rows, 香菇（乾）, and the older fresh food
rows track their date. See *Owner review of 2026-12-21*.

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 100 (93, then 7 the owner asked for) | the end of `apps/web/src/data/template/items/food.ts` |
| New tag | Baking Supplies 烘焙材料 (icon `chef-hat`), a child of Food & Dining | `tags.ts`, `tagIcons.ts` |
| New stores, units, item kinds | none | |
| Older rows changed | 8 fresh food rows track their date: 牛奶, 雞蛋, 豆腐, 豆干, 豆漿, 優格（無糖）, 仙草茶, 甜粿 | `food.ts` |
| Template after the batch | 502 items (402 + 100), 38 tags | |

Rows by area:

| Area | Rows |
|---|---|
| Seasonings and sauces | 25 |
| Baking supplies | 10 |
| Noodles, grains and dry goods | 18 |
| Eggs, tofu and dairy | 8 |
| Meat and seafood | 14 |
| Frozen vegetables, fruit and wrappers | 7 |
| Canned and pickled | 3 |
| Drinks | 13 |
| Bread | 2 |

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
  brackets but 香菇（乾） and 藍莓（冷凍） (owner, 2026-12-21: how it is kept). No row is a general category, so no row has a description. 鮪魚罐頭 is one of
  the examples in the description of the older general entry 罐頭.
- **Healthier eating** (design 6.3.1 rule 2). Seasonings and toppings are eaten in small
  amounts (美乃滋, 烤肉醬, 黑糖, 蜂蜜). 冬瓜茶, 酸梅湯 and 青草茶 are Taiwanese traditional
  drinks. Left out for this rule: processed meat (貢丸, 香腸, 培根, 火腿), fried frozen food,
  sweet mixes (鬆餅粉, 可可粉), 湯圓. See *Open questions*.
- **Item kind.** Every row is `shopping: 'food'` (supermarkets, hypermarkets, warehouse
  stores), except 法國麵包: `bread` (bakeries, supermarkets), like 吐司.
- **Tags** follow the older food rows. Flours, starches, yeast and baking powder: Baking
  Supplies (owner, 2026-12-21); butter and cream: Produce and Baking Supplies. Seasonings:
  Seasonings. Noodles, rice, seeds, wrappers, 蘿蔔糕 and 餛飩: Grains. Eggs, tofu and
  dairy: Produce (like 雞蛋 and 優格（無糖）). Meat and seafood, dried shrimp and fish:
  Meat (like 鯖魚). Each row also has one preservation tag.
- **Units.** A seasoning is counted by the package (`consumeAmount` 0.1, like 米醋). Flour,
  rice, seeds, meat and seafood are counted in grams, like the older rows. Countable things
  are counted in pieces: eggs, cheese slices, wontons, fish balls, turnip cake slices, drip
  bags. The pack sizes are common sizes, not a source: a person changes them on the item
  page.
- **Expiry.** Only where a printed date matters: fresh dairy, eggs, fresh tofu skin, fresh
  wrappers, 蘿蔔糕, 酸梅湯 (a fresh drink) and yeast. 15 rows. Every other row is
  `disabled`. Since the owner's review, 8 older fresh food rows track their date too. No row sets `expirationThreshold` (Q35, Q63). See *Expiry check*.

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

## Owner review of 2026-12-21

| Question | Answer | What was done |
|---|---|---|
| 1. 奶油: one row or two | One row | No change |
| 2. Older fresh rows with no date | Yes, they track a date | 牛奶, 雞蛋, 豆腐, 豆干, 豆漿, 優格（無糖）, and by the same rule 仙草茶 (a cold fresh drink) and 甜粿 (kept cold) now have `expirationMode: 'date'`. Checked and left off: 草莓果醬 (keeps long once opened), 黑豆奶, 糙米奶, 保久乳 and the other long-life drinks, frozen rows, 酸菜, the bread rows (see the new question), the produce rows (no printed date) |
| 3. Frozen meat and seafood with no date | OK | No change |
| 4. 乾香菇, 水餃皮 | 香菇（乾）; keep 水餃皮 | 乾香菇 → 香菇（乾）, EN Shiitake (Dried) |
| 5. 美乃滋 | Keep | No change |
| 6. A baking tag | Yes | New tag Baking Supplies 烘焙材料, child of Food & Dining, icon `chef-hat` (added to the icon list). Moved into it: 中筋麵粉, 高筋麵粉, 低筋麵粉 (from Grains), 太白粉, 地瓜粉, 玉米粉, 酵母粉, 泡打粉 (from Seasonings). 奶油 and 鮮奶油 keep Produce and also get Baking Supplies |
| 7. Left-out rows | Add tea leaves, 雜糧麵包, frozen 藍莓 | 5 rows: 烏龍茶葉, 綠茶包, 紅茶包 (one thing each: loose oolong is how oolong is usually bought; green and black tea are usually bought as bags, W), 雜糧麵包 (bread kind; no shop page found), 藍莓（冷凍） (the bracket rule: frozen is how it is kept; a fresh 藍莓 row can sit next to it later) |
| 8. Search-only wrapper rows | Keep | No change |
| 9. 地瓜粉 | Use the common product name | Kept TW 地瓜粉 and EN Sweet Potato Starch. Taiwan packs print 地瓜粉 (W). In English, export packs print "Sweet Potato Starch" (Yi Feng, Imperial Taste) or "Sweet Potato Flour"; one shop notes a pack that prints "Tapioca Starch" for the same product (search: https://en.umall.com.au/products/yi-feng-sweet-potato-starch-400g, https://www.desertcart.tw/products/709398569-sweet-potato-starch-14oz.md). Sweet Potato Starch is the most common |

## Owner review of 2026-12-21, round 2

| Question | Answer | What was done |
|---|---|---|
| 1. Bread and the date | No date | No change: 吐司, 全麥吐司, 貝果, 蔥花麵包, 法國麵包 and 雜糧麵包 stay without a date |
| 2. The older 紅茶 row | Rename it so it reads apart from the tea bags; the owner also suggested 紅茶（茶包） | `black-tea` is now 紅茶（鋁箔包）, EN Black Tea (Drink Box). The row is counted in packs, one pack a time, so it is the small boxed drink. Taiwan shops call that pack a 鋁箔包 (the 麥香紅茶 kind). The bracket holds only the pack, by name rule 7. A household that added the old 紅茶 by name no longer matches this row; the owner accepted this (one active household) |
| 2b. The tea rows | 紅茶（茶包） (owner) | 紅茶包 → 紅茶（茶包） (Black Tea (Tea Bags)). For the same form, so all forms of one tea sort together: 綠茶包 → 綠茶（茶包） (Green Tea (Tea Bags)), 烏龍茶葉 → 烏龍茶（茶葉） (Oolong Tea (Loose Leaves)). The bracket holds only the form, by name rule 7 |
| 2c. Loose tea | Add 紅茶（茶葉） and 綠茶（茶葉）; keep the drink row | 2 new rows, Black Tea (Loose Leaves) and Green Tea (Loose Leaves), with the units, tags and no date of 烏龍茶（茶葉）. The drink row stays as 紅茶（鋁箔包） |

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

#### Baking supplies

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `all-purpose-flour` | All-Purpose Flour | 中筋麵粉 | pack of 1000 g | room-temperature, baking-supplies | disabled | M, CB, W |
| `bread-flour` | Bread Flour | 高筋麵粉 | pack of 1000 g | room-temperature, baking-supplies | disabled | M, CB, W |
| `cake-flour` | Cake Flour | 低筋麵粉 | pack of 1000 g | room-temperature, baking-supplies | disabled | M, W |
| `potato-starch` | Potato Starch | 太白粉 | pack | room-temperature, baking-supplies | disabled | M, W |
| `sweet-potato-starch` | Sweet Potato Starch | 地瓜粉 | pack | room-temperature, baking-supplies | disabled | W; search: Yi Feng and Imperial Taste packs print Sweet Potato Starch |
| `cornstarch` | Cornstarch | 玉米粉 | pack | room-temperature, baking-supplies | disabled | W |
| `yeast` | Yeast | 酵母粉 | pack | room-temperature, baking-supplies | date | M (酵母), W |
| `baking-powder` | Baking Powder | 泡打粉 | can | room-temperature, baking-supplies | disabled | W |
| `butter` | Butter | 奶油 | box | refrigerated, produce, baking-supplies | date | M, CR (無鹽奶油), W |
| `whipping-cream` | Whipping Cream | 鮮奶油 | box | refrigerated, produce, baking-supplies | date | M, W |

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
| `dried-shiitake` | Shiitake (Dried) | 香菇（乾） | pack | room-temperature, mushrooms | disabled | M (香菇), W (高山香菇) |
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

#### Frozen vegetables, fruit and wrappers

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `mixed-vegetables` | Mixed Vegetables | 三色豆 | pack of 500 g | frozen, vegetables | disabled | W (三色混蔬), S3, CV (冷凍蔬菜) |
| `corn-kernels` | Corn Kernels | 玉米粒 | pack of 500 g | frozen, vegetables | disabled | W |
| `frozen-blueberries` | Blueberries (Frozen) | 藍莓（冷凍） | pack of 500 g | frozen, fruits | disabled | W (冷凍藍莓); owner request (2026-12-21) |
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
| `oolong-tea-leaves` | Oolong Tea (Loose Leaves) | 烏龍茶（茶葉） | pack | room-temperature, drinks | disabled | M (烏龍茶, 茶葉), W (凍頂烏龍茶, 高山烏龍茶); owner request (2026-12-21) |
| `black-tea-leaves` | Black Tea (Loose Leaves) | 紅茶（茶葉） | pack | room-temperature, drinks | disabled | M (紅茶, 茶葉); owner request (2026-12-21) |
| `green-tea-leaves` | Green Tea (Loose Leaves) | 綠茶（茶葉） | pack | room-temperature, drinks | disabled | M (綠茶, 茶葉); owner request (2026-12-21) |
| `green-tea-bags` | Green Tea (Tea Bags) | 綠茶（茶包） | box of 100 pack | room-temperature, drinks | disabled | M (綠茶, 茶包), W (茉香綠茶包); owner request (2026-12-21) |
| `black-tea-bags` | Black Tea (Tea Bags) | 紅茶（茶包） | box of 50 pack | room-temperature, drinks | disabled | M (紅茶, 茶包), W (阿薩姆紅茶防潮包); owner request (2026-12-21) |

#### Bread

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `baguette` | Baguette | 法國麵包 | piece-tiao | room-temperature, bakery | disabled | W |
| `multigrain-bread` | Multigrain Bread | 雜糧麵包 | piece-ge | room-temperature, bakery | disabled | owner request (2026-12-21); M (雜糧, 麵包); no shop page found |

