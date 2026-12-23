# Frozen food, sauces and supplements batch: rows, names and sources (plan PR T1b)

Date: 2026-12-24. Branch: `feature/templates-t1b-frozen-sauces-supplements`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1 and
6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #702. Status: 🚧 owner review round 1 applied (2026-12-24); see *Owner review, round 1*
at the end. The counts and tables above that section are from before that round.

The owner picked the three areas on 2026-12-23: frozen and ready food, sauces and spices,
and health supplements.

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 94 | `items/frozenReady.ts` (33), `items/seasonings.ts` (35), `items/supplements.ts` (26) |
| New tags | none: Frozen, Prepared Food, Cooked Food, Seasonings and Supplements already exist | |
| New item kind | none. Supplements keep `personal-care`, like the older 維他命C. The 5 convenience store rows use `ready-meal` (convenience stores), which no row used before | |
| New store kind or store | none | |
| Older rows changed | the 9 older supplements (維他命C, 維他命D3, 維他命B群, 魚油, 益生菌, 綜合維他命, 鋅, 乳清蛋白, 膠原蛋白) now track their printed date. No row renamed or removed | `personalCare.ts` |
| New units | none | |
| Template after the batch | 722 items (628 + 94), 40 tags, 55 stores, 59 units | |

## Rules used

The rules of the earlier batches and their owner reviews
([medicine, drinks and kitchen](2026-12-23-medicine-drinks-kitchen-batch-sources.md) is the
last), with these points for this batch:

- **What is new.** Each name was checked against the 628 older rows by its TW name and its
  match key (the content test fails on a repeat). Older rows in the same areas: 水餃, 餛飩,
  魚丸, 蔥抓餅, 烏龍麵（冷凍）, 三色豆, 玉米粒, 藍莓（冷凍）, 蘿蔔糕, the frozen fish and
  seafood, 茶葉蛋 and 調理包 (frozen and ready food); 醬油, 蠔油, 沙茶醬, 豆瓣醬, the oils,
  五香粉, 八角, 花椒, 白胡椒粉, 黑胡椒 and more (sauces and spices); 維他命C, 維他命D3,
  維他命B群, 魚油, 益生菌, 綜合維他命, 鋅, 乳清蛋白, 膠原蛋白 (supplements). A frozen form of
  a fresh row is a variant in brackets (青花菜（冷凍） sorts with 青花菜), so no row repeats
  an older one.
- **Health** (design 6.3.1 rule 2). Frozen food only in plain, low-processed forms: frozen
  vegetables, fruit and fish, and dumplings that are boiled, steamed or pan-fried. Fried or
  heavily processed frozen food is left out. Sauces only in plain forms: no sauce that is
  mostly sugar. See *Left out on purpose* and the questions.
- **Supplements are food, not medicine.** The MOHW says 健康食品 and 膠囊錠狀食品 are food
  (L1). They may not claim to treat a disease (L1). "健康食品" is a legal name: a product
  needs a permit to use it (健康食品管理法, article 2; L2). So a supplement row never has a
  medicine kind or the Medicines tag. A test checks it.
- **Where supplements are sold.** They keep the `personal-care` kind of the older 維他命C:
  drugstores, pharmacies, supermarkets, hypermarkets and warehouse stores. Sources: Costco
  sells them (CS); 全聯 sells nearly 1,000 supplement products in 2025 (PX); pharmacies and
  drugstores sell them (CS lists the same brands). No new item kind is needed. Hypermarkets
  (家樂福) were not checked; see question 9.
- **No health claim** in a supplement name or description. The names are generic (葉黃素,
  鈣片, 魚肝油). Brand names are not used (善存, 挺立, 白蘭氏).
- **Expiry** (owner rule: a date only where a printed date matters). See *Expiry check*.
- **Not mostly made in China** (design 6.3.1 rule 2, food only). Checked for every food row
  of the batch: see *Origin check*. No source gives a market share for any row, so no row is
  left out under this rule.
- **Names** (design 6.3.1 rules 3, 4, 7). Own names stay own names (鍋貼, 苦茶油, 葉黃素).
  Brackets only for a small difference: the form (青花菜（冷凍）, 薑黃（膠囊）), how it is
  made (地瓜（蒸）), or a variant (醬油（薄鹽）, 鹽（海鹽））.
- **Units.** Counted in pieces where one is eaten at a time: dumplings (個), 貢丸 (顆), 秋刀魚
  (條), supplements in capsules or tablets (膠囊, 錠). The pack sizes are common sizes, not a
  source: a person changes them on the item page.

## Sources

Pages read on 2026-12-24. "Search" = read only in a web search result; the page itself was
not opened.

| Letter | Page |
|---|---|
| CF | Search: Costco Taiwan, 冷凍蔬果: https://www.costco.com.tw/c/90803 (冷凍花椰菜, 毛豆, 蘆筍, 地瓜, 菠菜, 玉米粒; 藍莓, 草莓, 綜合莓) |
| CM | Costco Taiwan, 冷凍調理 (opened): https://www.costco.com.tw/Food-Dining/Frozen-Fresh-Food/Frozen-Meals/c/90804 . Products: 冷凍豬肉水餃, 冷凍高麗韭菜餃, 冷凍火鍋料, 冷凍熬雞精; also 冷凍雞塊, 炸雞, 雞排, 比薩, 酥炸鱈魚條 (left out). Sibling categories: 冷凍海鮮、肉品, 冷凍蔬果 |
| CO | Search: Costco Taiwan, 食用油與調味料: https://www.costco.com.tw/c/90702 (醬油, 海鹽, 番茄醬, 辣椒醬, 胡椒粉, 咖哩, 芥末醬; 酪梨油 for high heat) |
| CS | Costco Taiwan, 保健食品 (opened): https://www.costco.com.tw/Health-Beauty/Supplements/c/701 . Types: 葉黃素, 魚油, 藻油, 益生菌, 薑黃, 膠原蛋白, 葡萄糖胺, 綜合維他命, 生物素, 紅蔘, 納豆紅麴 |
| PX | Search: 工商時報, 2025-06-09: 全聯 sells nearly 1,000 supplement products; its top five: 綜合維他命, 葉黃素, 行動保健品, 益生菌, B群: https://www.ctee.com.tw/news/20250609701020-430503 |
| FT | Search: 食尚玩家, 全聯 dumpling top 10 (水餃, 禎祥 鍋貼): https://supertaste.tvbs.com.tw/hot/358471 |
| HP | Search: mybest, hot pot foods (貢丸, 燕餃, 豆皮): https://tw.my-best.com/114923 ; TVBS (蛋餃, 凍豆腐): https://news.tvbs.com.tw/travel/3196631 ; udn (米血, 燕餃): https://udn.com/news/story/120912/7668035 |
| SE | Search: udn, 7-ELEVEN sells 蒸地瓜 and 蒸玉米 in more than 2,500 stores: https://udn.com/news/story/7270/9574458 |
| L1 | MOHW (opened), 2016-03-23: "市售健康食品及一般膠囊錠狀食品本質雖是食品"; "都不得宣稱療效且不可替代正常飲食及藥物治療": https://mohw.gov.tw/cp-2625-19359-1.html |
| L2 | Search: 健康食品管理法, article 2 (the definition of 健康食品): https://law.moj.gov.tw/LawClass/LawAll.aspx?pcode=l0040012 ; MOHW, "健康食品" is a legal name that needs a permit: https://www.mohw.gov.tw/fp-16-21850-1.html |
| L3 | Search: MOHW, products with melatonin (褪黑激素) are managed as medicine (notice of 1996-10-15): https://mohw.gov.tw/cp-16-23959-1.html |
| L4 | Search: TFDA, the 2024 recall of 紅麴 products made with 小林製藥 raw material: https://www.fda.gov.tw/TC/newsContent.aspx?cid=4&id=t622694 |
| O1 | Search: TFDA, one batch of frozen broccoli from China failed the border check (pesticide). One case, not a share: https://www.fda.gov.tw/UnsafeFood/UnsafeFoodContent.aspx?id=4885 |
| O2 | Search: CNA, India grows more than 70% of the world's cumin; China (新疆, 甘肅) about 1%: https://cna.com.tw/business/chinese/428171 |
| M | 萌典 (MOE dictionary), checked with its JSON API (`https://www.moedict.tw/a/<word>.json`, HTTP 200): 湯圓, 粽子, 鍋貼, 燒賣, 小籠包, 蒸餃, 餡餅, 油飯, 貢丸, 凍豆腐, 年糕, 白帶魚, 秋刀魚, 干貝, 草莓, 飯糰, 三明治, 沙拉, 香椿, 破布子, 芥末, 苦茶油, 花生油, 肉桂, 迷迭香, 海鹽, 葉黃素, 鈣片, 鎂, 葉酸, 卵磷脂, 魚肝油, 綠藻, 蜂膠, 酵素, 味精, 豬油, 紹興酒. Not in 萌典 (404): 蛋餃, 米血糕, 鴨血, 溫泉蛋, 魚露, 甜麵醬, 剝皮辣椒, 孜然, 咖哩粉, 辣椒粉, 胡椒鹽, 月桂葉, 七味粉, 滷包, 鹽麴, 素蠔油, 青醬, 番茄糊, 薑黃, 雞精, 滴雞精, 紅蔘, 啤酒酵母, 螺旋藻, 洋車前子, 乳鐵蛋白, 葡萄糖胺, 蜆精 and the other shop words |

## Expiry check

| Rows | Date printed | Why it matters | Set | Source |
|---|---|---|---|---|
| The 26 new supplements and the 9 older ones | yes | the owner brief: track the printed date of a supplement | `date` | owner brief |
| 年糕, 鴨血, 雞胸肉（即食）, 溫泉蛋 | yes | fresh, kept in the fridge for days or weeks; like 豆腐 and 茶葉蛋 | `date` | none needed |
| The 5 convenience store rows | yes | eaten the same day or the next | `date` | none needed |
| 鹽麴 | yes | kept in the fridge; it goes off | `date` | none; question 7 |
| Frozen vegetables, fruit, fish, dumplings and hot pot foods | yes | they keep for months in the freezer; like the older 三色豆 and 鯛魚片 | `disabled` | none; question 7 |
| Sauces, oils and spices | yes | they keep for months; like the older seasonings | `disabled` | none |

## Left out on purpose

| Left out | Why |
|---|---|
| 雞塊, 熱狗, 鑫鑫腸, 薯條, 炸雞, 雞排, 披薩, 酥炸魚條 | fried or heavily processed (rule 2). A test blocks the main ones |
| 甜不辣, 黑輪 | fried fish paste (rule 2). A test blocks them |
| 燕餃, 魚餃, 蟹肉棒, 百頁豆腐 | processed hot pot foods; question 2 |
| 冰淇淋 and frozen desserts | rule 2 |
| 蔥油餅, 手抓餅 | pan-fried in much oil; 蔥抓餅 is already a row; question 3 |
| 便當, 涼麵, 微波食品 | a category, not one product, or high in fat; question 4 |
| 韓式辣椒醬, 胡麻醬, 千島醬, 沙拉醬 | mostly sugar or oil; question 5. A test blocks them |
| 味精, 雞粉, 高湯塊, 香菇粉, 柴魚粉 | additives (MSG) as the main part; question 6 |
| 豬油, 白醬 | high in fat; question 6 |
| 紹興酒 (for cooking) | alcohol; question 6 (米酒 is already a seasoning row) |
| 蘋果醋 | in TW it is often a sweet drink, not a cooking vinegar |
| 二砂糖 | 糖 is already a row; question 6 |
| 陳皮, 甘草, 草果, 桂皮, 當歸 | Chinese herbal goods; their origin was not checked; question 8 |
| 褪黑激素 | a medicine in Taiwan, not a food (L3). A test blocks it |
| 紅麴 | the 2024 recall (L4); question 10. A test blocks it |
| 酵素 | the products make strong health claims; question 10. A test blocks it |
| 鐵劑 | some iron products are medicines; not checked; question 10 |
| Brand names: 白蘭氏, 善存, 挺立, 克補 | generic names only; question 11 |

## Origin check (design 6.3.1 rule 2, food only)

No source found gives China's share of Taiwan's market for any row of the batch. So every
row stays. These are "unconfirmed: kept". The rule does not apply where the row is made in
Taiwan or the source names other countries.

| Row | Usually made in | Result | Source |
|---|---|---|---|
| 青花菜（冷凍）, 菠菜（冷凍）, 蘆筍（冷凍） | Taiwan (contract-grown broccoli) and imports; one Chinese batch failed a border check | **unconfirmed**: kept | CF, O1 |
| 毛豆仁（冷凍）, 地瓜（冷凍） | Taiwan (屏東, 雲林) | kept | CF |
| 草莓（冷凍）, 綜合莓果（冷凍） | imported; countries not given | **unconfirmed**: kept | CF |
| 白蝦, 干貝, 秋刀魚, 白帶魚, 鱸魚片 | Taiwan fishing and farms; 干貝 often Japan | **unconfirmed**: kept | none |
| Dumplings, 湯圓, 粽子, 油飯, 年糕, hot pot foods | Taiwan makers | kept | FT, HP |
| 孜然粉 | India grows over 70% of the world's cumin | kept | O2 |
| 肉桂粉, 咖哩粉, 紅椒粉, 月桂葉, 迷迭香, 義式綜合香料, 七味粉 | Southeast Asia, India, Europe, Japan | **unconfirmed**: kept | none |
| 辣椒粉, 辣椒乾, 白芝麻, 滷包 | imported; countries not given | **unconfirmed**: kept | none |
| Sauces and oils | Taiwan makers, or imported from Europe, Japan, Thailand | **unconfirmed**: kept | none |
| Supplements | Taiwan, the US, Japan, Australia, Korea (紅蔘) | **unconfirmed**: kept | CS |

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces or grams. "fridge" = `refrigerated`, "freezer" = `frozen`, else
`room-temperature`.

#### Frozen and ready food (kind `food`, unless the row says `ready-meal`)

| Key | EN | TW | Unit | Tags | Expiry | Sources |
|---|---|---|---|---|---|---|
| `frozen-broccoli` | Broccoli (Frozen) | 青花菜（冷凍） | pack of 500 g | freezer, Vegetables | disabled | CF |
| `frozen-shelled-edamame` | Shelled Edamame (Frozen) | 毛豆仁（冷凍） | pack of 500 g | freezer, Vegetables | disabled | CF |
| `frozen-spinach` | Spinach (Frozen) | 菠菜（冷凍） | pack of 500 g | freezer, Vegetables | disabled | CF |
| `frozen-asparagus` | Asparagus (Frozen) | 蘆筍（冷凍） | pack of 500 g | freezer, Vegetables | disabled | CF |
| `frozen-sweet-potato` | Sweet Potato (Frozen) | 地瓜（冷凍） | pack of 1000 g | freezer, Vegetables | disabled | CF |
| `frozen-strawberries` | Strawberries (Frozen) | 草莓（冷凍） | pack of 500 g | freezer, Fruits | disabled | CF, M |
| `frozen-mixed-berries` | Mixed Berries (Frozen) | 綜合莓果（冷凍） | pack of 500 g | freezer, Fruits | disabled | CF |
| `white-shrimp` | White Shrimp | 白蝦 | pack of 500 g | freezer, Meat | disabled | CM (冷凍海鮮) |
| `scallops` | Scallops | 干貝 | pack of 300 g | freezer, Meat | disabled | M |
| `pacific-saury` | Pacific Saury | 秋刀魚 | pack of 3 條 | freezer, Meat | disabled | M |
| `hairtail` | Hairtail | 白帶魚 | pack of 500 g | freezer, Meat | disabled | M |
| `sea-bass-fillet` | Sea Bass Fillet | 鱸魚片 | pack of 300 g | freezer, Meat | disabled | none opened |
| `potstickers` | Potstickers | 鍋貼 | pack of 20 個 | freezer, Grains | disabled | M, FT |
| `steamed-dumplings` | Steamed Dumplings | 蒸餃 | pack of 20 個 | freezer, Grains | disabled | M |
| `shumai` | Shumai | 燒賣 | pack of 20 個 | freezer, Grains | disabled | M |
| `xiaolongbao` | Soup Dumplings | 小籠包 | pack of 20 個 | freezer, Grains | disabled | M |
| `meat-pies` | Meat Pies | 餡餅 | pack of 10 個 | freezer, Grains | disabled | M |
| `glutinous-rice-balls` | Glutinous Rice Balls | 湯圓 | pack of 300 g | freezer, Grains | disabled | M; question 1 |
| `zongzi` | Zongzi | 粽子 | pack of 5 個 | freezer, Grains | disabled | M |
| `oil-rice` | Taiwanese Oil Rice | 油飯 | pack of 500 g | freezer, Grains | disabled | M |
| `sliced-rice-cakes` | Sliced Rice Cakes | 年糕 | pack of 500 g | fridge, Grains | date | M |
| `pork-balls` | Pork Balls | 貢丸 | pack of 20 顆 | freezer, Prepared Food | disabled | M, HP; question 2 |
| `egg-dumplings` | Egg Dumplings | 蛋餃 | pack of 20 個 | freezer, Prepared Food | disabled | HP; question 2 |
| `frozen-tofu` | Frozen Tofu | 凍豆腐 | pack | freezer, Produce | disabled | M, HP |
| `rice-blood-cake` | Rice Blood Cake | 米血糕 | pack of 10 塊 | freezer, Prepared Food | disabled | HP |
| `duck-blood` | Duck Blood | 鴨血 | box | fridge, Produce | date | none opened |
| `ready-to-eat-chicken-breast` | Chicken Breast (Ready to Eat) | 雞胸肉（即食） | pack | fridge, Cooked Food | date | none opened |
| `onsen-eggs` | Onsen Eggs | 溫泉蛋 | pack of 2 顆 | fridge, Cooked Food | date | none opened |
| `rice-balls` | Rice Balls | 飯糰 | 個 (`ready-meal`) | fridge, Cooked Food | date | M; question 4 |
| `sandwiches` | Sandwiches | 三明治 | 個 (`ready-meal`) | fridge, Cooked Food | date | M; question 4 |
| `green-salad` | Green Salad | 生菜沙拉 | box (`ready-meal`) | fridge, Cooked Food | date | M (沙拉); question 4 |
| `steamed-sweet-potato` | Sweet Potato (Steamed) | 地瓜（蒸） | 條 (`ready-meal`) | Cooked Food | date | SE; question 4 |
| `steamed-corn` | Corn (Steamed) | 玉米（蒸） | 根 (`ready-meal`) | Cooked Food | date | SE; question 4 |

#### Sauces, oils and spices (kind `food`, tag Seasonings unless noted, expiry `disabled` unless noted)

| Key | EN | TW | Unit | Sources |
|---|---|---|---|---|
| `soy-sauce-low-sodium` | Soy Sauce (Low Sodium) | 醬油（薄鹽） | bottle | CO (醬油) |
| `bonito-soy-sauce` | Bonito Soy Sauce | 鰹魚醬油 | bottle | none opened |
| `fish-sauce` | Fish Sauce | 魚露 | bottle | none opened |
| `sweet-bean-sauce` | Sweet Bean Sauce | 甜麵醬 | can | none opened |
| `vegetarian-oyster-sauce` | Vegetarian Oyster Sauce | 素蠔油 | bottle | none opened |
| `toona-sauce` | Toona Sauce | 香椿醬 | can | M (香椿) |
| `yellow-mustard` | Yellow Mustard | 黃芥末醬 | bottle | CO (芥末醬) |
| `wasabi` | Wasabi | 山葵醬 | 條 | M (芥末); question 12 |
| `tomato-paste` | Tomato Paste | 番茄糊 | can | none opened |
| `pasta-sauce-tomato` | Pasta Sauce (Tomato) | 義大利麵醬（番茄） | can | none opened |
| `pesto` | Pesto | 青醬 | can | none opened; question 5 |
| `balsamic-vinegar` | Balsamic Vinegar | 巴薩米克醋 | bottle | none opened |
| `shio-koji` | Shio Koji | 鹽麴 | bottle, fridge, `date` | none opened |
| `pickled-cordia` | Pickled Cordia | 破布子 | can, tag Prepared Food | M |
| `pickled-chili-peppers` | Pickled Chili Peppers | 剝皮辣椒 | can, tag Prepared Food | none opened |
| `camellia-oil` | Camellia Oil | 苦茶油 | bottle | M |
| `rice-bran-oil` | Rice Bran Oil | 玄米油 | bottle | none opened |
| `peanut-oil` | Peanut Oil | 花生油 | bottle | M |
| `avocado-oil` | Avocado Oil | 酪梨油 | bottle | CO |
| `grapeseed-oil` | Grapeseed Oil | 葡萄籽油 | bottle | none opened |
| `sea-salt` | Salt (Sea Salt) | 鹽（海鹽） | pack | CO (海鹽), M |
| `pepper-salt` | Pepper Salt | 胡椒鹽 | bottle | none opened |
| `ground-cumin` | Ground Cumin | 孜然粉 | bottle | O2 |
| `ground-cinnamon` | Ground Cinnamon | 肉桂粉 | bottle | M (肉桂) |
| `curry-powder` | Curry Powder | 咖哩粉 | bottle | CO (咖哩) |
| `chili-powder` | Chili Powder | 辣椒粉 | bottle | none opened |
| `paprika` | Paprika | 紅椒粉 | bottle | none opened |
| `garlic-powder` | Garlic Powder | 香蒜粉 | bottle | none opened |
| `dried-chili` | Dried Chili Peppers | 辣椒乾 | pack | none opened |
| `bay-leaves` | Bay Leaves | 月桂葉 | pack | none opened |
| `rosemary` | Rosemary | 迷迭香 | bottle | M |
| `italian-seasoning` | Italian Seasoning | 義式綜合香料 | bottle | none opened |
| `shichimi` | Shichimi Togarashi | 七味粉 | bottle | none opened |
| `braising-spice-bags` | Braising Spice Bags | 滷包 | pack | none opened |
| `white-sesame-seeds` | White Sesame Seeds | 白芝麻 | pack | none opened |

#### Health supplements (tag Supplements, kind `personal-care`, every row `date`)

| Key | EN | TW | Unit | Sources |
|---|---|---|---|---|
| `lutein` | Lutein | 葉黃素 | bottle of 60 膠囊 | CS, PX, M |
| `calcium-tablets` | Calcium Tablets | 鈣片 | bottle of 100 錠 | M |
| `magnesium` | Magnesium | 鎂 | bottle of 60 錠 | M |
| `vitamin-e` | Vitamin E | 維他命E | bottle of 100 膠囊 | none opened; like the older 維他命C |
| `folic-acid` | Folic Acid | 葉酸 | bottle of 100 錠 | M |
| `biotin` | Biotin | 生物素 | bottle of 60 錠 | CS |
| `algal-oil` | Algal Oil | 藻油 | bottle of 60 膠囊 | CS |
| `cod-liver-oil` | Cod Liver Oil | 魚肝油 | bottle of 100 膠囊 | M |
| `lecithin` | Lecithin | 卵磷脂 | bottle of 100 膠囊 | M |
| `coq10` | CoQ10 | 輔酶Q10 | bottle of 60 膠囊 | none opened |
| `glucosamine` | Glucosamine | 葡萄糖胺 | bottle of 150 錠 | CS |
| `turmeric-capsules` | Turmeric (Capsules) | 薑黃（膠囊） | bottle of 60 膠囊 | CS; the brackets tell it from the spice |
| `nattokinase` | Nattokinase | 納豆激酶 | bottle of 60 膠囊 | CS (納豆紅麴); question 10 |
| `cranberry-capsules` | Cranberry (Capsules) | 蔓越莓（膠囊） | bottle of 60 膠囊 | none opened |
| `soy-isoflavones` | Soy Isoflavones | 大豆異黃酮 | bottle of 60 膠囊 | none opened |
| `lactoferrin` | Lactoferrin | 乳鐵蛋白 | bottle of 60 膠囊 | none opened |
| `red-ginseng` | Red Ginseng | 紅蔘 | box | CS |
| `spirulina` | Spirulina | 螺旋藻 | bottle of 300 錠 | none opened |
| `chlorella` | Chlorella | 綠藻 | bottle of 300 錠 | M |
| `brewers-yeast` | Brewer's Yeast | 啤酒酵母 | bottle of 300 錠 | none opened |
| `propolis` | Propolis | 蜂膠 | bottle | M |
| `psyllium-husk` | Psyllium Husk | 洋車前子 | bag | none opened |
| `soy-protein` | Soy Protein | 大豆蛋白 | bag | none opened; like the older 乳清蛋白 |
| `chicken-essence` | Chicken Essence | 雞精 | bottle | CM (冷凍熬雞精); question 11 |
| `drip-chicken-essence` | Drip Chicken Essence | 滴雞精 | pack, freezer | none opened |
| `clam-essence` | Clam Essence | 蜆精 | bottle | none opened |

#### Older rows changed

| Row | Change |
|---|---|
| 維他命C, 維他命D3, 維他命B群, 魚油, 益生菌, 綜合維他命, 鋅, 乳清蛋白, 膠原蛋白 (personal care) | expiry `date` (was not set) |

## Questions for the owner

1. **湯圓.** Plain small 湯圓 is a staple; filled ones (芝麻, 花生) are sweet. Keep one row
   湯圓, or split into 湯圓（原味） and leave out the sweet ones?
2. **Processed hot pot foods.** 貢丸 and 蛋餃 are in (like the older 魚丸). Add 燕餃, 魚餃,
   蟹肉棒, 百頁豆腐 too, or take 貢丸 and 蛋餃 out?
3. **蔥油餅 and 手抓餅.** Pan-fried with much oil; 蔥抓餅 is already a row. Add them?
4. **Convenience store food.** 飯糰, 三明治, 生菜沙拉, 地瓜（蒸）, 玉米（蒸） use the
   `ready-meal` kind (convenience stores only). Keep them? Should they also link
   supermarkets? Add 便當 as a general row with a description?
5. **Sauces with sugar or much oil.** 青醬 is in. Add 胡麻醬 (sesame dressing), 韓式辣椒醬
   (gochujang), 沙拉醬, 千島醬? Now blocked by a test, except 青醬.
6. **Other seasonings left out:** 味精, 雞粉, 高湯塊, 香菇粉, 柴魚粉 (MSG and additives);
   豬油, 白醬 (fat); 紹興酒 for cooking (alcohol); 二砂糖 (糖 is a row). Add any?
7. **Expiry.** Frozen rows and sauces track no date (like the older rows). 鹽麴 (fridge) and
   滴雞精 (freezer) do. Is that right?
8. **Chinese herbal goods for cooking** (陳皮, 甘草, 草果, 桂皮, 當歸). Add them? Their
   origin was not checked; many may come from China.
9. **Supplements at hypermarkets.** They use the `personal-care` kind, so 家樂福 also gets
   them. Not checked. Keep it, or make a new kind without hypermarkets?
10. **紅麴, 酵素, 鐵劑, 納豆激酶.** 紅麴 is out after the 2024 recall; 酵素 products make
    strong health claims; some iron products are medicines. 納豆激酶 is in. Is that right?
11. **Brand names.** People often say 白蘭氏 for 雞精. Keep the generic 雞精 only, or add the
    brand? Any other brand (善存, 挺立)?
12. **山葵醬 or 芥末 or 哇沙米?** People say 芥末 for wasabi, but 黃芥末醬 is also 芥末.
    Now 山葵醬.
13. **The 9 older supplements now track their date.** Is that right?

## Owner review, round 1

Date: 2026-12-24. The owner answered the 13 questions above. This section is the record.
After this round the batch has **107 new items** (34 frozen and ready food, 48 sauces, oils
and spices, 25 supplements). The template has **735 items** (628 + 107), 40 tags, 55
stores and 59 units.

### Answers and what changed

| Q | Answer | Change |
|---|---|---|
| 1 | Keep one row | 湯圓 stays as it is |
| 2 | Keep and add all | New rows 燕餃, 魚餃, 蟹肉棒, 百頁豆腐 (frozen) |
| 3 | Add | New rows 蔥油餅 (EN "Scallion Oil Pancakes") and 手抓餅 ("Hand-Pulled Pancakes"), frozen. EN differs from the older 蔥抓餅 "Scallion Pancakes" |
| 4 | Leave convenience store food out: it is eaten at once, not kept at home | 飯糰, 三明治, 生菜沙拉, 地瓜（蒸）, 玉米（蒸） removed. No 便當. No row has the `ready-meal` kind again. A test checks it |
| 5 | Add | New rows 胡麻醬, 韓式辣椒醬, 沙拉醬 (EN "Sweet Salad Dressing", apart from the older 美乃滋), 千島醬. The test no longer blocks them |
| 6 | Add all | New rows 味精, 雞粉, 高湯塊, 香菇粉, 柴魚粉 (EN "Dashi Powder", apart from the older 柴魚片), 豬油, 白醬, 紹興酒 (for cooking), 二砂糖. None was an older row |
| 7 | Not sure; check | No change. See *Expiry: the law* |
| 8 | No: they are used as 中藥 and many come from China | 陳皮, 甘草, 草果, 桂皮, 當歸 stay out. A test blocks them |
| 9 | Check its shop | No change: supplements keep the hypermarket link. See *Hypermarkets and supplements* |
| 10 | All out | 納豆激酶 removed. 紅麴, 酵素, 鐵劑 and 納豆激酶 are blocked by a test |
| 11 | No brand names; 雞精 and 綜合維他命 are clear enough | No change. 綜合維他命 is an older row (`multivitamin`, personal care batch) |
| 12 | 芥末 | 山葵醬 → 芥末 (EN "Wasabi") |
| 13 | Keep | The 9 older supplements keep their date |

### Expiry: the law

TW law requires a printed 有效日期 on every packaged food, frozen food too
(市售包裝冷凍食品標示規定: https://faolex.fao.org/docs/pdf/tw171462.pdf). But a frozen pack
keeps for many months, and the owner chose no date for frozen meat in #699. So the frozen
rows and the sauces still track no date; fridge rows (鹽麴, 年糕, 鴨血) and 滴雞精 do. The
owner may still change this.

### Hypermarkets and supplements

Carrefour Taiwan was renamed on 2026-07-01: its hypermarkets are 萬家福 and its supermarkets
樂家康 (https://finance.technews.tw/2026/06/30/costco-becomes-taiwan-only-foreign-owned-hypermarket-chain/).
Its online shop (online.carrefour.com.tw now goes to https://online.uni-prosperity.com.tw/)
has the categories 保健食品 and 葉黃素．維他命. So hypermarkets sell supplements, and the
`personal-care` kind stays. This PR renames no store: the owner decides that separately.

### Origin check of the new rows

No source found gives China's share for any new row: all **unconfirmed: kept**. 紹興酒 sold in
Taiwan is mostly made by 台酒 in 埔里 (not checked with a source). 味精 is made by Taiwan
makers (味丹, 味全; not checked with a source).

### New rows

Every row: kind `food`, expiry `disabled`. Sauces have Room Temperature and Seasonings.

| Key | EN | TW | Unit | Tags |
|---|---|---|---|---|
| `scallion-oil-pancakes` | Scallion Oil Pancakes | 蔥油餅 | pack of 5 片 | Frozen, Grains |
| `hand-pulled-pancakes` | Hand-Pulled Pancakes | 手抓餅 | pack of 5 片 | Frozen, Grains |
| `swallow-dumplings` | Swallow Dumplings | 燕餃 | pack of 20 個 | Frozen, Prepared Food |
| `fish-dumplings` | Fish Dumplings | 魚餃 | pack of 20 個 | Frozen, Prepared Food |
| `crab-sticks` | Crab Sticks | 蟹肉棒 | pack of 20 條 | Frozen, Prepared Food |
| `baiye-tofu` | Baiye Tofu | 百頁豆腐 | pack of 1 條 | Frozen, Produce |
| `white-sauce` | White Sauce | 白醬 | can | Seasonings |
| `sesame-dressing` | Sesame Dressing | 胡麻醬 | bottle | Seasonings |
| `gochujang` | Gochujang | 韓式辣椒醬 | can | Seasonings |
| `sweet-salad-dressing` | Sweet Salad Dressing | 沙拉醬 | bottle | Seasonings |
| `thousand-island-dressing` | Thousand Island Dressing | 千島醬 | bottle | Seasonings |
| `shaoxing-wine` | Shaoxing Wine | 紹興酒 | bottle | Seasonings |
| `lard` | Lard | 豬油 | can | Seasonings |
| `msg` | MSG | 味精 | pack | Seasonings |
| `chicken-powder` | Chicken Powder | 雞粉 | can | Seasonings |
| `stock-cubes` | Stock Cubes | 高湯塊 | box | Seasonings |
| `mushroom-seasoning` | Mushroom Seasoning | 香菇粉 | can | Seasonings |
| `dashi-powder` | Dashi Powder | 柴魚粉 | pack | Seasonings |
| `light-brown-sugar` | Light Brown Sugar | 二砂糖 | pack | Seasonings |

Removed: `rice-balls`, `sandwiches`, `green-salad`, `steamed-sweet-potato`, `steamed-corn`,
`nattokinase`. Renamed: `wasabi` 山葵醬 → 芥末.

No question is open after this round.
