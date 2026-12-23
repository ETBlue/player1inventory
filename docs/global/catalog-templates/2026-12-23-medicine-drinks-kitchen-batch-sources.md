# Medicine, drinks and kitchen batch: rows, names and sources (plan PR T1b)

Date: 2026-12-23. Branch: `feature/templates-t1b-medicine-drinks-kitchen`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1 and
6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #701. Status: 🚧 owner review round 1 applied (2026-12-23); see *Owner review, round 1*
at the end. The counts below are from before that round.

The owner picked the three areas on 2026-12-23: medicine and first aid, drinks, and kitchen
supplies.

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 71 | `items/medicine.ts` (28), the end of `items/food.ts` (17 drinks), the end of `items/household.ts` (26 kitchen rows) |
| New tags | none: Medicines, Medical Supplies, Drinks, Kitchen Supplies and Cleaning & Sanitizing already exist | |
| New item kind | `medicine`, "Medicines" 藥品: pharmacies only | `types.ts`, `lib/addFromTemplate.ts`, the locale files |
| New store kind | `pharmacy`: the key of the [vendor categories design](../../features/vendors/2026-12-19-vendor-categories-design.md), section 3 (its examples: 大樹, 杏一) | `types.ts` |
| Stores changed | 大樹藥局 and 杏一 move from `drugstore` to `pharmacy`. No new store | `vendors.ts`; design 6.6.1 |
| Item kinds changed | `personal-care`, `household` and `baby` also link `pharmacy`, so 大樹藥局 and 杏一 keep every item they had | `lib/addFromTemplate.ts`; design 6.2 |
| Older rows changed | the 6 older medicine rows (常用藥物, 止痛藥, 止瀉藥, 胃藥, 軟便劑, 處方藥) move from `personal-care` to `medicine`. No row renamed or removed | `emergency.ts` |
| New units | none | |
| Template after the batch | 614 items (543 + 71), 40 tags, 55 stores | |

Rows by area:

| Area | Rows | Older rows in the same area |
|---|---|---|
| Medicine and first aid | 28 (11 medicines, 17 medical supplies) | 6 medicines; 優碘, 紗布, 彈性繃帶, 三角巾, 外傷藥膏, 急救箱, 體溫計 (emergency); OK繃, 酒精棉片, 透氣膠帶, 生理食鹽水, 退熱貼, 耳溫槍耳套, 口罩 (personal care) |
| Drinks | 17 | 30 drink rows (milk, soy milk, teas, coffee, Taiwanese drinks) |
| Kitchen supplies | 26 (12 used up, 14 tools) | 洗碗精, 洗碗錠, 菜瓜布, 鋼絲球, 抹布, 保鮮膜, 鋁箔紙, 烘焙紙, 保鮮盒, 免洗筷, 紙杯… |

Drinks are fewer than the 30 to 50 the brief aimed at. The older batches already have 30
drink rows, and the health rule leaves out most other bottled drinks (soda, milk tea, juice,
sweetened tea). See *Left out on purpose*.

## Rules used

The rules of the earlier batches and their owner reviews
([baby, kids, pets and snacks](2026-12-21-baby-pets-snacks-batch-sources.md) is the last),
with these points for this batch:

- **What is new.** Each name was checked against the 543 older rows by its TW name and its
  match key. The first draft had 鋼絲球, which the household batch already has; it was
  dropped. No new row repeats an older one.
- **Medicines** (owner brief): only medicines sold without a prescription, by their generic
  TW name, no brand. No prescription medicine. Each medicine form is its own row: one row,
  one thing (design 6.3.1 rule 8).
- **Why a `medicine` item kind.** Taiwan has three classes of medicine (TFDA, source F1):
  處方藥 (prescription), 指示藥 (sold without a prescription, but only where a pharmacist
  or 藥劑生 works) and 成藥 (甲類 only at a pharmacy, or a drugstore where a pharmacist
  works; 乙類 also at general shops). Most
  medicines a household keeps (cold medicine, fever and pain medicine, eye drops) are
  指示藥 (F2). Before this batch the medicine rows had the `personal-care` kind, so "Pick
  your stores" linked 止痛藥 to 全聯, 寶雅 and Costco, which do not sell it. The `medicine`
  kind links only `pharmacy` stores. A test checks that the kind and the Medicines tag always
  go together.
- **Why a `pharmacy` store kind.** The vendor categories design already has the key
  `pharmacy` (藥局), with 大樹 and 杏一 as its examples. A template store has one kind
  today, so 大樹藥局 and 杏一 move to `pharmacy`, and the three item kinds that linked
  drugstores (`personal-care`, `household`, `baby`) also link pharmacies. So the two stores
  lose no item. 康是美, 寶雅, 丁丁, 日藥本舖 and 松本清 stay `drugstore`: see question 2.
- **Medical supplies** keep the `personal-care` kind and the Medical Supplies tag, like the
  older OK繃 and 酒精棉片 (personal care batch). The First Aid tag stays on the emergency
  rows only.
- **Expiry** (owner rule: a date only where a printed date matters). Every medicine tracks
  its date (a test checks it). Sterile wound care and test kits track their date, like the
  older OK繃 and 紗布. Tools never do. No row sets warning days (Q35, Q63).
- **Drinks** (design 6.3.1 rule 2). Bottled drinks only in their unsweetened form, in
  brackets like the older 綠茶（無糖）. Fresh milk and soy milk in a plain or unsweetened
  form. 米漿 and 洛神花茶 are Taiwanese traditional drinks, which the rule allows.
- **Not mostly made in China** (design 6.3.1 rule 2, food only). Checked for every drink row:
  see *Origin check*. 普洱茶 is left out: almost all 普洱茶 Taiwan imports comes from China
  (O1). The rule does not apply to medicine devices or kitchen goods (owner, round 3 of
  #700).
- **Names** (design 6.3.1 rules 3, 4, 7). Own names stay own names (感冒藥, 人工皮, 砧板,
  米漿). Brackets only for a small difference: OK繃（防水） sorts with OK繃,
  烏龍茶（無糖） with 烏龍茶（茶葉）, 烘焙紙（氣炸鍋用） with 烘焙紙.
- **Units.** Counted in pieces when one is used at a time: OK繃（防水）, 人工皮, 優碘棉片 and
  血糖試紙 (片), 採血針 (支), 醫用手套 (雙), 快篩試劑 (套), 咖啡膠囊 (顆), 咖啡濾紙 and
  烘焙紙（氣炸鍋用） (張), 水槽濾網 (個). The pack sizes are common sizes, not a source: a
  person changes them on the item page. 菜刀 and 料理剪刀 use 個: the unit table has 把 only
  as "bunch" (see question 9).
- **Tools** (`consumable: false`): 冰敷袋, 耳溫槍, 額溫槍, 血壓計, 藥盒, and the pots, pans,
  knives, boards, utensils and tableware. 洗碗刷 wears out and is bought again, so it stays
  consumable.

## Sources

Pages read on 2026-12-23. "Search" = read only in a web search result; the page itself was
not opened.

| Letter | Page |
|---|---|
| GT | 大樹藥局 online shop, menu 醫材用品 (opened by a script): https://shop.greattree.com.tw . 醫療常備品: 一般／防水OK繃, 紗布／繃帶, 藥盒, 酒精／優碘棉片, 人工皮, 口內凝膠, 洗吸鼻器／鹽, 醫用手套. 保健用品: 體溫計, 額溫槍, 耳溫槍, 檢測試紙. 冷熱敷墊舒緩: 舒緩藥膏／貼布. Its pet menu has 血糖機／試片 and 血壓計 |
| F1 | Search: TFDA, 處方藥, 指示藥 and 成藥 (甲類, 乙類), and where each may be sold: https://www.fda.gov.tw/TC/newsContent.aspx?cid=4&id=t623365 ; https://www.fda.gov.tw/tc/faqContent.aspx?id=220 |
| F2 | Search: TVBS 健康2.0, 指示藥 vs 成藥: 綜合感冒藥, 止痛藥 and 退燒藥 are 指示藥; 乙類成藥 examples 藥用酒精, 綠油精: https://health.tvbs.com.tw/medical/352344 |
| F3 | Search: TFDA, 指示藥品審查基準 (the classes: 鎮咳祛痰, 胃腸製劑, 綜合感冒劑, 眼用製劑 …): https://www.fda.gov.tw/tc/siteListContent.aspx?id=21925 |
| F4 | Search: TVBS 健康2.0, 家庭醫藥箱 (TFDA: no prescription medicine in the home kit; keep oral and topical medicines apart): https://health.tvbs.com.tw/nutrition/323038 ; 蕃新聞, a pharmacist's home kit (感冒藥, 消炎止痛退燒藥, 胃腸藥, 外用藥, 包紮用品): https://n.yam.com/Article/20160505688338 |
| CJ | Costco Taiwan, 飲料、果汁 (opened): https://www.costco.com.tw/c/90208 (格力高 無糖杏仁果飲, 愛之味 純濃燕麥, 桂格 有機燕麥飲, 果汁, 調味乳) |
| CC | Costco Taiwan, 咖啡 (opened): https://www.costco.com.tw/c/90206 (category 咖啡粉/濾掛, 咖啡膠囊, 雀巢無糖黑咖啡 900 mL) |
| CT | Costco Taiwan, 茶葉、茶包 (opened): https://www.costco.com.tw/c/90207 (日月潭台茶十八號紅茶（無糖）, 原萃 白毫烏龍茶, 伊藤園 金萱烏龍茶, 金烏龍立體茶包, 將軍牛蒡茶, TEAZEN 玉米鬚茶, Carmien 南非博士茶) |
| CK | Costco Taiwan, 鍋/刀具、砧板 (opened): https://www.costco.com.tw/c/60108 (炒鍋, 平底煎鍋, 雙耳湯鍋 & 不鏽鋼湯勺, 料理剪刀, 砧板, 鍋鏟) ; 料理用具: https://www.costco.com.tw/c/60105 (隔熱手套) ; the category name 保鮮盒、便當盒: https://www.costco.com.tw/c/60101 |
| DW | Search: PChome, finish 洗碗粉 + 軟化鹽 + 光潔劑 set: https://24h.pchome.com.tw/prod/DAAZ5P-1900H3WM4 ; momo, 軟水鹽 for a dishwasher with a salt tank: https://www.momoshop.com.tw/product/14055440 |
| KP | Search: Yahoo 購物 and momo product pages for 蒸籠紙 and 氣炸鍋烘焙紙 (one paper for oven, air fryer and steamer): https://tw.buy.yahoo.com/category/31658858?pg=2 |
| BB | Search: Dcard, 中秋烤肉 list: https://www.dcard.tw/f/talk/p/232071509 ; uptogo, 烤肉食材表: https://uptogo.com.tw/美食/烹飪料理/烤肉食材表/ (竹籤 for skewers) |
| M | 萌典 (MOE dictionary), checked with its JSON API (`https://www.moedict.tw/a/<word>.json`, HTTP 200): 菜刀, 砧板, 鍋鏟, 筷子, 碗, 盤子, 湯匙, 湯鍋, 平底鍋, 剪刀, 量杯, 抹布, 濾紙, 蒸籠, 止咳, 藥膏, 雙氧水, 棉球, 冰袋, 血壓計, 試紙, 痔瘡, 香港腳, 燙傷, 止癢, 過敏, 豆漿, 止痛藥, 普洱茶. Not in 萌典 (404): 感冒藥, 眼藥水, 暈車藥, 人工皮, 耳溫槍, 驗孕棒, 藥盒, 竹籤, 炒鍋, 便當盒, 米漿, 燕麥奶, 黑咖啡 and the other shop words |
| O1 | Search: 食力 foodNEXT, Taiwan's tea imports: about 28,185 t in 2023, Vietnam about 52%; "進口普洱茶則幾乎全來自中國": https://www.foodnext.net/issue/paper/4616129664 ; the MOHW page on the same data: https://www.mohw.gov.tw/cp-2628-19170-1.html |

## Expiry check

| Rows | Date printed | Why it matters | Set | Source |
|---|---|---|---|---|
| The 11 new medicines | yes | a medicine must not be used after its date | `date` | owner brief; like the older medicines |
| OK繃（防水）, 人工皮, 優碘棉片, 雙氧水, 人工淚液 | yes | sterile wound and eye care; like OK繃, 紗布 and 酒精棉片 | `date` | GT |
| 血糖試紙, 採血針, 新冠快篩試劑, 驗孕棒 | yes | an old test strip or test kit gives a wrong result | `date` | GT (檢測試紙) |
| 棉球, 醫用手套, 洗鼻鹽 | some | they keep | `disabled` | none |
| 牛奶（低脂）, 豆漿（無糖）, 羊奶, 米漿 | yes | fresh drinks; like 牛奶 and 豆漿 | `date` | none needed |
| Bottled teas, 黑咖啡 | yes | they keep for months; like 綠茶（無糖） (no setting) | not set | none |
| Plant milks, coffee, tea bags, cocoa | yes | they keep for months | `disabled` | none |
| Kitchen rows and every tool | no | | `disabled` | none |

## Left out on purpose

| Left out | Why |
|---|---|
| 普拿疼, 斯斯, 綠油精, 白花油, 正露丸, 曼秀雷敦, 撒隆巴斯, 凡士林 | brand names; questions 4 and 5. A test blocks them |
| 退燒藥 | the same medicine as the older 止痛藥 (acetaminophen or ibuprofen treat both); question 3 |
| 鼻噴劑 | many nasal sprays in Taiwan are prescription medicines; not checked |
| 喉糖 | many are candy (rule 2); the medicated ones are hard to tell apart by name |
| 口服電解液 | a special food, not a medicine; question 6 |
| Prescription medicines | owner brief. The older general row 處方藥 stays, with its description |
| 汽水, 可樂, 奶茶, 乳酸飲料, sweetened bottled tea, 調味乳 | sugary drinks that are not Taiwanese traditional drinks (rule 2). A test blocks them |
| 100% 果汁, 番茄汁 | questions 7 and 8 |
| 啤酒, 紅酒, 高粱酒 and other alcohol | the brief: ask, do not add. Question 1. A test blocks them |
| 普洱茶 | almost all comes from China (O1). The China test blocks it |
| 包種茶, 東方美人茶, 菊花茶, 洋甘菊茶, 抹茶粉 | no source opened for this batch; can be added after the owner's review |
| 鋁箔烤盤, 封口夾, 料理夾, 削皮刀, 拋棄式抹布 | no source found in this batch; can be added after the owner's review |
| 桶裝瓦斯 | sold by gas companies, not by any store kind of the template; question 10 |
| Kitchen appliances (電鍋, 氣炸鍋, 熱水瓶) | appliances, not supplies; question 11 |

## Origin check (design 6.3.1 rule 2, food and drinks only)

"Not found" = no source found; the row stays until a source shows it is mostly made in
China. These are "unconfirmed".

| Row | Usually made in | Result | Source |
|---|---|---|---|
| 烏龍茶（無糖）, 紅茶（無糖）, 烏龍茶（茶包） | Taiwan tea, or imported tea mostly from Vietnam (52% of imports); Taiwan products name Taiwan teas (金萱, 台茶十八號) | kept | CT, O1 |
| 黑咖啡, 咖啡粉, 咖啡膠囊 | coffee from many countries | kept; not found | CC |
| 牛奶（低脂）, 豆漿（無糖）, 羊奶, 米漿 | Taiwan dairies and makers (the beans of 豆漿 are mostly imported from the US and Canada; not checked) | kept | none |
| 燕麥奶, 杏仁奶（無糖） | Sweden, Taiwan, Japan, the US | kept; not found | CJ |
| 牛蒡茶 | Taiwan (屏東) or imported | **unconfirmed**: kept | CT |
| 玉米鬚茶 | a Korean brand at Costco; the source of the corn silk is not given | **unconfirmed**: kept | CT |
| 南非國寶茶 | South Africa | kept | CT |
| 洛神花茶 | Taiwan (台東), or imported dried roselle | **unconfirmed**: kept | none |
| 可可粉（無糖） | the Netherlands, Malaysia, Indonesia | kept; not found | none |
| 普洱茶 | China (almost all imports) | **left out** | O1 |

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces or grams. Every row has `room-temperature`, except the rows marked
"fridge" (`refrigerated`). Tool = `consumable: false`.

#### Medicines (tag `medicines`, kind `medicine`, every row `date`)

| Key | EN | TW | Unit | Sources |
|---|---|---|---|---|
| `cold-medicine` | Cold Medicine | 感冒藥 | box | F2, F3, F4 |
| `cough-syrup` | Cough Syrup | 止咳藥水 | bottle | M (止咳), F3 (鎮咳祛痰) |
| `allergy-medicine` | Allergy Medicine | 過敏藥 | box | M (過敏); the older 常用藥物 description |
| `motion-sickness-medicine` | Motion Sickness Medicine | 暈車藥 | box | the older 常用藥物 description |
| `eye-drops` | Eye Drops | 眼藥水 | bottle | F3 (眼用製劑) |
| `anti-itch-cream` | Anti-Itch Cream | 止癢藥膏 | 條 | M (止癢, 藥膏) |
| `pain-relief-cream` | Pain Relief Cream | 痠痛藥膏 | 條 | GT (舒緩藥膏); like the older 痠痛貼布 |
| `burn-ointment` | Burn Ointment | 燙傷藥膏 | 條 | M (燙傷, 藥膏) |
| `mouth-ulcer-gel` | Mouth Ulcer Gel | 口內膏 | 條 | GT (口內凝膠); question 12 |
| `hemorrhoid-cream` | Hemorrhoid Cream | 痔瘡藥膏 | 條 | M (痔瘡, 藥膏) |
| `athletes-foot-cream` | Athlete's Foot Cream | 香港腳藥膏 | 條 | M (香港腳, 藥膏) |

#### Medical supplies (tag `medical-supplies`, kind `personal-care`)

| Key | EN | TW | Unit | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|
| `plasters-waterproof` | Plasters (Waterproof) | OK繃（防水） | box of 20 片 |  | date | GT (防水OK繃) |
| `hydrocolloid-dressings` | Hydrocolloid Dressings | 人工皮 | box of 10 片 |  | date | GT |
| `hydrogen-peroxide` | Hydrogen Peroxide | 雙氧水 | bottle |  | date | M |
| `povidone-iodine-pads` | Povidone-Iodine Pads | 優碘棉片 | box of 50 片 |  | date | GT (酒精／優碘棉片) |
| `cotton-balls` | Cotton Balls | 棉球 | pack |  | disabled | M |
| `medical-gloves` | Medical Gloves | 醫用手套 | box of 50 雙 |  | disabled | GT |
| `artificial-tears` | Artificial Tears | 人工淚液 | box |  | date | F3 (眼用製劑); search only |
| `nasal-rinse-salt` | Nasal Rinse Salt | 洗鼻鹽 | box |  | disabled | GT (洗吸鼻器／鹽) |
| `blood-glucose-test-strips` | Blood Glucose Test Strips | 血糖試紙 | box of 50 片 |  | date | GT (檢測試紙, 血糖機／試片), M (試紙) |
| `lancets` | Lancets | 採血針 | box of 100 支 |  | date | none opened; sold with 血糖試紙 |
| `covid-rapid-tests` | COVID-19 Rapid Tests | 新冠快篩試劑 | box of 5 套 |  | date | none opened |
| `pregnancy-tests` | Pregnancy Tests | 驗孕棒 | box |  | date | none opened (GT has an ovulation test system) |
| `ice-pack` | Ice Pack | 冰敷袋 | 個 | tool | disabled | M (冰袋) |
| `ear-thermometer` | Ear Thermometer | 耳溫槍 | 支 | tool | disabled | GT |
| `forehead-thermometer` | Forehead Thermometer | 額溫槍 | 支 | tool | disabled | GT |
| `blood-pressure-monitor` | Blood Pressure Monitor | 血壓計 | 台 | tool | disabled | M, GT |
| `pill-organizer` | Pill Organizer | 藥盒 | 個 | tool | disabled | GT |

#### Drinks (tag `drinks`, kind `food`)

| Key | EN | TW | Unit | Expiry | Sources |
|---|---|---|---|---|---|
| `unsweetened-oolong-tea` | Oolong Tea (Unsweetened) | 烏龍茶（無糖） | bottle of 580 mL | not set | CT |
| `unsweetened-black-tea` | Black Tea (Unsweetened) | 紅茶（無糖） | bottle of 490 mL | not set | CT |
| `black-coffee` | Black Coffee | 黑咖啡 | bottle of 900 mL | not set | CC |
| `milk-low-fat` | Milk (Low-Fat) | 牛奶（低脂） | bottle of 936 mL, fridge | date | like 牛奶 |
| `soy-milk-unsweetened` | Soy Milk (Unsweetened) | 豆漿（無糖） | bottle of 900 mL, fridge | date | M (豆漿) |
| `goat-milk` | Goat Milk | 羊奶 | bottle of 930 mL, fridge | date | none opened |
| `rice-peanut-milk` | Peanut Rice Milk | 米漿 | bottle of 900 mL, fridge | date | none opened; a Taiwanese traditional drink |
| `oat-milk` | Oat Milk | 燕麥奶 | pack of 1000 mL | disabled | CJ (燕麥飲); question 13 |
| `almond-milk-unsweetened` | Almond Milk (Unsweetened) | 杏仁奶（無糖） | pack of 200 mL | disabled | CJ (無糖杏仁果飲) |
| `ground-coffee` | Ground Coffee | 咖啡粉 | bag of 250 g | disabled | CC |
| `coffee-capsules` | Coffee Capsules | 咖啡膠囊 | box of 10 顆 | disabled | CC |
| `oolong-tea-bags` | Oolong Tea (Tea Bags) | 烏龍茶（茶包） | box | disabled | CT |
| `burdock-tea` | Burdock Tea | 牛蒡茶 | box | disabled | CT |
| `corn-silk-tea` | Corn Silk Tea | 玉米鬚茶 | box | disabled | CT |
| `rooibos-tea` | Rooibos Tea | 南非國寶茶 | box | disabled | CT (南非博士茶); question 14 |
| `roselle-tea` | Roselle Tea | 洛神花茶 | pack | disabled | none opened; a Taiwanese traditional drink |
| `cocoa-powder-unsweetened` | Cocoa Powder (Unsweetened) | 可可粉（無糖） | pack | disabled | none opened |

#### Kitchen supplies (kind `household`)

| Key | EN | TW | Unit | Tags | Tool | Sources |
|---|---|---|---|---|---|---|
| `dish-brush` | Dish Brush | 洗碗刷 | 支 | cleaning-and-sanitizing |  | none opened |
| `dishwasher-salt` | Dishwasher Salt | 洗碗機軟化鹽 | bag | cleaning-and-sanitizing |  | DW |
| `rinse-aid` | Rinse Aid | 洗碗機光潔劑 | bottle | cleaning-and-sanitizing |  | DW |
| `sink-strainer-bags` | Sink Strainer Bags | 水槽濾網 | pack of 100 個 | kitchen-supplies |  | none found |
| `steamer-paper` | Steamer Paper | 蒸籠紙 | pack | kitchen-supplies |  | KP, M (蒸籠) |
| `air-fryer-liners` | Baking Paper (Air Fryer) | 烘焙紙（氣炸鍋用） | pack of 50 張 | kitchen-supplies |  | KP |
| `coffee-filters` | Coffee Filters | 咖啡濾紙 | pack of 100 張 | kitchen-supplies |  | M (濾紙) |
| `bamboo-skewers` | Bamboo Skewers | 竹籤 | pack | kitchen-supplies |  | BB |
| `paper-plates` | Paper Plates | 紙盤 | pack | kitchen-supplies |  | none opened; like the older 紙杯 |
| `paper-bowls` | Paper Bowls | 紙碗 | pack | kitchen-supplies |  | none opened; like the older 紙杯 |
| `disposable-spoons` | Disposable Spoons | 免洗湯匙 | pack | kitchen-supplies |  | none opened; like the older 免洗筷 |
| `wok` | Wok | 炒鍋 | 個 | kitchen-supplies | tool | CK |
| `frying-pan` | Frying Pan | 平底鍋 | 個 | kitchen-supplies | tool | M, CK |
| `soup-pot` | Soup Pot | 湯鍋 | 個 | kitchen-supplies | tool | M, CK |
| `kitchen-knife` | Kitchen Knife | 菜刀 | 個 | kitchen-supplies | tool | M, CK |
| `cutting-board` | Cutting Board | 砧板 | 塊 | kitchen-supplies | tool | M, CK |
| `spatula` | Spatula | 鍋鏟 | 支 | kitchen-supplies | tool | M, CK |
| `ladle` | Ladle | 湯勺 | 支 | kitchen-supplies | tool | CK |
| `kitchen-scissors` | Kitchen Scissors | 料理剪刀 | 個 | kitchen-supplies | tool | CK, M (剪刀) |
| `measuring-cup` | Measuring Cup | 量杯 | 個 | kitchen-supplies | tool | M |
| `oven-mitts` | Oven Mitts | 隔熱手套 | 雙 | kitchen-supplies | tool | CK |
| `lunch-box` | Lunch Box | 便當盒 | 個 | kitchen-supplies | tool | CK (category) |
| `bowls` | Bowls | 碗 | 個 | kitchen-supplies | tool | M |
| `plates` | Plates | 盤子 | 個 | kitchen-supplies | tool | M |
| `chopsticks` | Chopsticks | 筷子 | 雙 | kitchen-supplies | tool | M |
| `spoons` | Spoons | 湯匙 | 支 | kitchen-supplies | tool | M |

#### Older rows changed

| Row | Change |
|---|---|
| 常用藥物, 止痛藥, 止瀉藥, 胃藥, 軟便劑, 處方藥 (emergency) | item kind `personal-care` → `medicine` (pharmacies only) |
| 大樹藥局, 杏一 (stores) | store kind `drugstore` → `pharmacy` |

## Questions for the owner

1. **Alcohol.** Add 啤酒, 紅酒, 米酒 for drinking, 高粱酒? Not added (the cooking 米酒 is
   already a seasoning row).
2. **Which stores are pharmacies.** Only 大樹藥局 and 杏一 are `pharmacy` now. 丁丁,
   日藥本舖, 康是美 and 松本清 have a pharmacist in many stores. Should they also get the
   medicines? (When vendor categories ship, a store can have both kinds.)
3. **退燒藥.** Add it apart from 止痛藥, or rename 止痛藥 to cover both? Most are the same
   medicine (acetaminophen or ibuprofen).
4. **普拿疼.** People often say 普拿疼 for acetaminophen. Keep the generic 止痛藥 only, or add
   it?
5. **Other brand-like names:** 綠油精, 白花油, 正露丸, 曼秀雷敦 (薄荷膏), 撒隆巴斯, 凡士林.
   Add any by name, or keep them out?
6. **口服電解液** (oral rehydration solution, for diarrhoea and fever). Add it? It is a
   special food sold at pharmacies, not a medicine.
7. **100% fruit juice.** Out under the health rule, or in?
8. **番茄汁（無加鹽）** (unsalted tomato juice). Add it?
9. **The unit 把** (knives, scissors). The unit table has 把 only as "bunch". Add a 把 row
   for tools (EN "piece")? That needs a change to the unit rule "a unique TW name on every
   row". Now 菜刀 and 料理剪刀 use 個.
10. **桶裝瓦斯** (LPG cylinder). Add it, with no store kind (gas companies deliver it)?
11. **Kitchen appliances** (電鍋, 氣炸鍋, 熱水瓶): in or out of the template?
12. **口內膏 or 口內凝膠?** People say 口內膏; 大樹藥局 writes 口內凝膠.
13. **燕麥奶.** Some oat drinks add sugar (愛之味 純濃燕麥). Keep the plain name, or use
    燕麥奶（無加糖）?
14. **南非國寶茶 or 南非博士茶?** Both are used; Costco writes 南非博士茶.
15. **Older medicine rows to supermarkets?** The 6 older medicine rows now go to
    pharmacies only. Is that right for 胃藥 and 痠痛 goods sold as 乙類成藥 in supermarkets?
    (痠痛貼布 keeps `personal-care`.)

## Owner review, round 1

Date: 2026-12-23. The owner answered the 15 questions above. This section is the record.
After this round the template has **628 items** (614 + 14), 40 tags, 55 stores, and **59
units** (58 + 1).

### Answers and what changed

| Q | Answer | Change |
|---|---|---|
| 1 | No alcohol | 啤酒, 紅酒, 高粱酒 are on the blocked list in `template.test.ts` |
| 2 | Yes | 康是美, 丁丁連鎖藥妝, 日藥本舖 and 松本清 move from `drugstore` to `pharmacy`. Every item kind that linked `drugstore` also links `pharmacy`, so each store keeps every item it had. 寶雅 stays `drugstore` (no pharmacist) |
| 3 | A separate row | New row 退燒藥 |
| 4 | Add it by name | New row 普拿疼 |
| 5 | Add them, they are widely used | New rows 綠油精, 白花油, 正露丸, 曼秀雷敦, 撒隆巴斯. 凡士林 is skin care: a `personal-care` row (no earlier row had it) |
| 6 | Add it; not sports drinks | New row 口服電解液 (medical supplies, `personal-care` kind, tracks its date). 寶礦力 and 舒跑 are on the blocked list |
| 7 | In | New rows 柳橙汁（100%）, 蘋果汁（100%）, 葡萄汁（100%） |
| 8 | OK | New row 番茄汁（無加鹽） |
| 9 | 把 as a unit | New unit row `piece-ba` (EN "piece", TW 把). 菜刀 and 料理剪刀 use it. The unit test now allows 把 on two rows (`bunch-ba` and `piece-ba`). For a household unit named 把, the Missing names page proposes no EN name, because it cannot tell which row it is |
| 10 | Yes | New row 桶裝瓦斯, item kind `no-store` (links no store) |
| 11 | Out | 電鍋, 氣炸鍋, 熱水瓶 are on the blocked list |
| 12 | 口內膏 | No change |
| 13 | With the postfix | 燕麥奶 → 燕麥奶（無加糖）, EN "Oat Milk (Unsweetened)" |
| 14 | 國寶茶 | No change (南非國寶茶) |
| 15 | The law | A second medicine kind, `otc-medicine`, for 乙類成藥 only (round 2 renamed its labels to 乙類成藥 / "Class B over-the-counter medicines"). Design 6.3.1 rule 9 |

### The law: where a medicine may be sold

藥事法 (the Pharmaceutical Affairs Act) and the Ministry of Health and Welfare (MOHW):
- 處方藥 and 指示藥: sold only by a pharmacist.
- 甲類成藥: sold only at a pharmacy, or at a drugstore where a pharmacist works.
- 乙類成藥: safer; general shops may sell them, without a pharmacist.

(Round 1 first wrote 甲類成藥 together with 指示藥. Round 2 corrected it.)
Source: MOHW, https://mohw.gov.tw/cp-16-25008-1.html.

- `medicine` kind → pharmacies only.
- `otc-medicine` kind → pharmacies, drugstores, supermarkets, hypermarkets, convenience
  stores.
- A row whose level no source confirms keeps `medicine`. This is the safe side: a
  pharmacy may sell every level.

### The level of each medicine row

| Row | Level | Kind | Source |
|---|---|---|---|
| 綠油精 | 乙類成藥 | `otc-medicine` | Taipei City health page ([L1]) |
| 白花油 | 乙類成藥 | `otc-medicine` | [L1]; 杏一 lists 萬應 白花油 as 乙類成藥 |
| 曼秀雷敦 (the ointment) | 乙類成藥 | `otc-medicine` | [L1] (曼秀雷敦軟膏, 乙類成藥, 外用軟膏劑) |
| 普拿疼 | 指示藥 | `medicine` | CommonHealth drug database, from TFDA open data ([L2]): 普拿疼止痛加強錠 衛部藥輸字第026245號 and 普拿疼伏冒加強錠 衛署藥輸字第023784號 are 醫師藥師藥劑生指示藥品 |
| 正露丸 | not confirmed; one report says 指示藥 | `medicine` | TVBS ([L3]) |
| 撒隆巴斯 | not confirmed; the products differ. 撒隆巴斯-益噴劑 is 指示藥 | `medicine` | CommonHealth ([L4]); TFDA ([L5]) lists the products |

[L1]: https://www-ws.gov.taipei/001/Upload/446/relfile/42512/7680967/acda8cd6-319f-493f-9ce3-d437e8a969b2.pdf
[L2]: https://kb.commonhealth.com.tw/drugs/22292.html
[L3]: https://health.tvbs.com.tw/medical/353981
[L4]: https://kb.commonhealth.com.tw/drugs/1494.html
[L5]: https://www.fda.gov.tw/TC/newsContent.aspx?cid=5049&id=13497

**Rows whose level no source confirms** (they stay `medicine`, pharmacies only):

- 正露丸 and 撒隆巴斯 (see the table).
- The generic rows: 感冒藥, 退燒藥, 止痛藥, 過敏藥, 暈車藥, 止咳藥水, 眼藥水, 止癢藥膏,
  痠痛藥膏, 燙傷藥膏, 口內膏, 痔瘡藥膏, 香港腳藥膏, 常用藥物, 止瀉藥, 胃藥, 軟便劑.
  Each names a group of products. One group has products at several levels (for example
  some 胃藥 are 甲類成藥 and some are 指示藥), so no single level fits the row.
- 處方藥 is a prescription medicine by its name.

I could not reach the TFDA licence search page (it needs a browser form). A check there,
product by product, could move more rows to `otc-medicine`.

### The China rule and the juices

No source found gives the share of China in Taiwan's juice concentrate imports. The
Agriculture Ministry figures in the news give only all apple goods together: in 2025 the
first three sources by value were New Zealand, the USA and Japan
(https://ec.ltn.com.tw/article/breakingnews/5307648). So the rule does not apply, and the
three juices stay in.

### Questions left for the owner

1. **口服電解液** has the `personal-care` kind, so it also links supermarkets, hypermarkets
   and Costco, not only pharmacies and drugstores. Is that right, or should it be pharmacies
   and drugstores only (a new kind)?
2. **正露丸 and 撒隆巴斯** stay pharmacies only, because no source gives their level. Move
   them to general shops?
3. **Generic rows with 乙類成藥 products** (for example 痠痛藥膏, some 胃藥): they stay
   pharmacies only. Is that right?

## Owner review, round 2

Date: 2026-12-23. The owner answered the three questions of round 1, and corrected the
law text. Template counts do not change (628 items, 59 units).

| Point | Answer | Change |
|---|---|---|
| 口服電解液 | Pharmacies and drugstores only. A 2026 article says 全聯 does not sell it and points to pharmacies ([R1]) | New item kind `special-food` (特殊營養食品, EN "Special nutrition foods"): `pharmacy`, `drugstore`. The row keeps its date |
| 正露丸, 撒隆巴斯 | Keep at pharmacies only | No change (`medicine`) |
| 胃藥 | Keep at pharmacies only. TFDA: most 胃腸藥 are 甲類成藥, sold only at a pharmacy or a drugstore with a pharmacist; some are 指示藥 ([R2]) | No change (`medicine`) |
| 痠痛藥膏 | Move to 乙類成藥. External creams and balms are often 乙類成藥 ([R3], [R4]). **The level depends on the product** | `otc-medicine` |
| The law | Only 乙類成藥 may be sold in general shops. 甲類成藥 needs a pharmacy or a drugstore with a pharmacist | The `otc-medicine` labels: TW 乙類成藥, EN "Class B over-the-counter medicines". Design 6.3.1 rule 9 and this doc list the three levels |

[R1]: https://baliman.tw/blog/post/%E9%9B%BB%E8%A7%A3%E8%B3%AA%E7%B2%89%E5%85%A8%E8%81%AF
[R2]: https://www.fda.gov.tw/TC/newsContent.aspx?cid=4&id=t623365
[R3]: https://health.tvbs.com.tw/medical/352344
[R4]: https://www.mohw.gov.tw/cp-7183-81248-1.html

Row-level update to the table in round 1: 痠痛藥膏, 乙類成藥 for many products (the level
depends on the product), `otc-medicine`, sources [R3] and [R4].

**The key `otc-medicine` stays.** Only the labels changed. The key is never stored in a
database or sent to the server: it lives only in the template code and its tests. A rename
would be safe but would touch eight files and the docs for no change people see. The code
comment on the key says it holds 乙類 only.

No question is open after this round.

