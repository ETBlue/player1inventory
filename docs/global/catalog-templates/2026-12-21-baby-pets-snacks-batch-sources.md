# Baby, kids, pets and snacks batch: rows, names and sources (plan PR T1b)

Date: 2026-12-21. Branch: `feature/templates-t1b-baby-pets-snacks`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.2, 6.3.1 and
6.6.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #700. Status: 🚧 waiting for the owner's review (Q28).

The owner picked the three areas on 2026-12-21: baby and kids, pet supplies, and snacks
("for snacks, focus on nuts or more natural/healthy items").

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 42 | `items/babyKids.ts` (16), `items/pets.ts` (16), the end of `items/food.ts` (10) |
| New tags | Baby & Kids 嬰幼兒用品 (icon `baby`), Pet Supplies 寵物用品 (icon `paw-print`), both top level | `tags.ts` (both icons were already in the icon list) |
| New item kind | `pet`, "Pet supplies" 寵物用品: supermarkets, hypermarkets, warehouse stores | `types.ts`, `lib/addFromTemplate.ts`, the locale files |
| New stores, units | none | |
| Older rows changed | 9 baby and kids rows get the Baby & Kids tag; 4 pet rows get the Pet Supplies tag and the `pet` kind. No older row is renamed | `emergency.ts`, `personalCare.ts` |
| Template after the batch | 544 items (502 + 42), 40 tags | |

Rows by area:

| Area | Rows |
|---|---|
| Baby and kids | 16 |
| Pet supplies (dogs and cats) | 16 |
| Snacks | 10 |

## Rules used

The rules of the earlier batches ([emergency](2026-12-19-emergency-batch-sources.md),
[household](2026-12-19-household-batch-sources.md),
[personal care](2026-12-20-personal-care-batch-sources.md),
[more food](2026-12-21-food-batch-sources.md)) and their owner reviews, with these points for
this batch:

- **What is new.** The emergency batch already has 嬰兒奶粉, 奶瓶, 紙尿褲, 嬰兒食品, 奶嘴,
  嬰兒背帶, 寵物食品, 寵物廁所, 牽繩 and 寵物外出籠. The personal care batch has
  嬰兒洗髮沐浴精, 兒童牙刷, 兒童牙膏 and 爽身粉. The food rows have 杏仁果, 腰果, 夏威夷豆,
  核桃, 開心果, 南瓜子, 花生, 綜合堅果（無調味）, 葡萄乾, 紅棗, 枸杞, 海苔 and 米餅. No new row
  repeats them. The new rows are the everyday gaps, and the real products that the general
  rows 嬰兒食品, 寵物食品 and 寵物廁所 name in their descriptions (米精, 果泥, 貓罐頭, 貓砂,
  尿布墊…). The general rows stay, with their descriptions.
- **Names** (design 6.3.1 rules 3, 4, 7 and 8). The generic word in Taiwan shop product names
  or in 萌典, with no brand. Own names stay own names: 拉拉褲 (not 紙尿褲（褲型）), 成長奶粉,
  狗飼料, 貓罐頭, 潔牙骨, 甘栗仁, 柿餅. Brackets only for a small difference:
  - the three cat litters differ only by material, so they sort together:
    貓砂（豆腐砂）, 貓砂（礦砂）, 貓砂（木屑砂）;
  - 優酪乳（無糖）, like the older 優格（無糖）.
- **奶瓶奶嘴, not 奶嘴.** In TW 奶嘴 means both the bottle nipple and the pacifier (萌典). The
  older row 奶嘴 is the pacifier (EN Pacifier). The new row for the bottle nipple uses the
  shop word 奶瓶奶嘴, so the two never mix. See open question 2.
- **Healthier eating** (design 6.3.1 rule 2; owner for this batch: "nuts or more
  natural/healthy items"). Dried fruit that is usually sold with no added sugar, nuts and
  seeds sold plain, and a plain yoghurt drink. Left out: see *Left out on purpose*. A
  content test fails if a left-out name comes back.
- **Item kinds.** Baby care goods are `personal-care` (drugstores, supermarkets,
  hypermarkets, Costco), like the older 奶瓶 and 紙尿褲. Baby food is `food`. 奶瓶清潔劑 and
  嬰兒洗衣精 are `household`, like 洗碗精 and 洗衣精. Every pet row is the new `pet` kind.
- **Why a `pet` item kind.** Before this batch the pet rows were `food` or `household`, so
  "Pick your stores" linked 貓砂 and 牽繩 to IKEA, NITORI and the drugstores, which do not
  sell them. Pet goods are sold in the pet aisle of supermarkets and hypermarkets, and at
  Costco (CP). The kind is ready for a pet store kind later (open question 1).
- **Why no baby item kind.** Baby goods are sold where personal care goods are sold:
  drugstores, supermarkets, hypermarkets and Costco (CB, CW). The baby stores are an open
  question.
- **Tags.** Two new top-level categories, because these rows are food, care and household
  goods at once. A row keeps its usual category too where it has one (米精 also Grains,
  成長奶粉 also Drinks, 奶瓶清潔劑 also Cleaning & Sanitizing, 兒童口罩 also Medical Supplies,
  嬰兒洗衣精 also Laundry), like 奶油 has Produce and Baking Supplies. The older baby, kids
  and pet rows get the new tag and keep their old tags.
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

Stores checked but not added (open question 1): 寵物公園 (萬達寵物, Taiwan, listed 6968;
about 145 stores; 統一 bought about 10% in 2025-07) and 東森寵物 (東森 group, Taiwan; over
110 stores). Their own sites could not be found or opened by a script; only news pages and
their App Store pages were found (search: https://wantrich.chinatimes.com/news/20251021900589-420101,
https://www.bnext.com.tw/article/72967/et-pet-dec-22-mag). 麗嬰房's site refused the fetch
(HTTP 403). No owner from China was found for any of them, but the shareholder lists were
not checked.

## Expiry check

Owner rule: a date only where a printed date really matters (food, baby food, formula,
medicines). No row sets `expirationThreshold` (Q35, Q63).

| Rows | Date printed | Why it matters | Set | Source |
|---|---|---|---|---|
| 成長奶粉, 米精, 果泥, 寶寶米餅 | yes | baby food and formula; like 嬰兒奶粉 and 嬰兒食品 | `date` | CW, E |
| 優酪乳（無糖） | yes | fresh dairy, like 優格（無糖） | `date` | M |
| 狗飼料, 貓飼料, 狗罐頭, 貓罐頭, 貓餐包, 貓肉泥, 潔牙骨 | yes | pet food goes stale or bad; like the emergency 寵物食品 row | `date` | CD, CT |
| Dried fruit, nuts, 甘栗仁 | yes | they keep for months; like the older nut and dried fruit rows | `disabled` | none |
| 護臀膏 | yes | a cream used up in weeks; like the older creams | `disabled` (open question 4) | none |
| Wipes, diapers, litter, pads, care goods, tools | some | they keep, or only dry out | `disabled` | none |

## Left out on purpose

| Left out | Why |
|---|---|
| 洋芋片, 爆米花, 香蕉乾 (usually fried), 杏仁小魚 (sugared) | deep-fried or sugared snacks (rule 2) |
| 蔓越莓乾, 藍莓乾 | almost always sold with added sugar (CN: even the "減少砂糖" pack has sugar). Open question 3 |
| 葵瓜子 | in Taiwan 瓜子 are cooked with seasoning (萌典). Open question 3 |
| 牛肉乾, 豬肉乾, 鱈魚香絲 | processed meat, like the food batch |
| 蜜餞, 話梅 | sugared and salted |
| 榛果, 美國胡桃 | not found as a plain product in a Taiwan shop; 胡桃 in 萌典 is the walnut (核桃 is already a row) |
| 嬰兒乳液 | no source found that Taiwan shops sell it apart from 乳液 |
| 紙尿褲 by size | open question 5 |

## Open questions for the owner

1. **Pet stores.** Add a store kind `pet-store` and the chains 寵物公園 and 東森寵物, and link
   the `pet` kind to it? Both are Taiwan companies with over 100 stores each. Their official
   sites could not be checked by a script, so the links would need a check by hand.
   Recommend: yes, in a small follow-up after you confirm the two sites.
2. **The older 奶嘴 row.** It is the pacifier (EN Pacifier), but in TW 奶嘴 is also the bottle
   nipple. Rename it to 安撫奶嘴, the shop word for the pacifier? A household that added 奶嘴
   would no longer match (one active household). Recommend: yes.
3. **Borderline snacks.** Add 蔓越莓乾 (usually sweetened), 葵瓜子 (usually seasoned), or
   plain 爆米花? Recommend: no.
4. **護臀膏 and the date.** Some are sold as medicines (藥膏). Track the date? Recommend: no,
   like the other creams.
5. **Diaper sizes.** Rows by size (紙尿褲（NB）, 紙尿褲（S）, … 紙尿褲（XXL）, and 拉拉褲 by
   size)? A baby changes size every few months, so a household would add a new item each
   time. The batch keeps one 紙尿褲 row (the older emergency row) and one 拉拉褲 row; the size
   can go in the item's own name or description. Recommend: no size rows.
6. **Baby stores.** Add a baby store kind with chains such as 麗嬰房? Baby goods sell well at
   drugstores, supermarkets and Costco already. Recommend: not now.
7. **Older pet rows.** 寵物食品, 寵物廁所, 牽繩 and 寵物外出籠 now have the `pet` kind and the
   Pet Supplies tag, and keep Household Supplies. Drop Household Supplies from them?
   Recommend: yes, but it is your call.

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces or grams. Tags: the template tag keys (every row also has
`room-temperature`, except 優酪乳（無糖）: `refrigerated`). Tool = `consumable: false`.

#### Baby and kids

| Key | EN | TW | Unit | Tags | Kind | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|---|
| `diaper-pants` | Diaper Pants | 拉拉褲 | pack of 36 片 | baby-and-kids | personal-care |  | disabled | CB |
| `baby-wipes` | Baby Wipes | 嬰兒濕紙巾 | pack | baby-and-kids | personal-care |  | disabled | CB (純水嬰兒濕巾) |
| `diaper-rash-cream` | Diaper Rash Cream | 護臀膏 | 條 | baby-and-kids | personal-care |  | disabled | S1 (search only) |
| `bottle-nipples` | Bottle Nipples | 奶瓶奶嘴 | pack of 2 個 | baby-and-kids | personal-care |  | disabled | M (奶嘴), S1 (search only) |
| `bottle-brush` | Bottle Brush | 奶瓶刷 | 支 | baby-and-kids | personal-care |  | disabled | S1 (search only) |
| `bottle-cleanser` | Baby Bottle Cleanser | 奶瓶清潔劑 | bottle | baby-and-kids, cleaning-and-sanitizing | household |  | disabled | S1 (search only) |
| `breast-milk-storage-bags` | Breast Milk Storage Bags | 儲乳袋 | box of 30 個 | baby-and-kids | personal-care |  | disabled | S1 (母乳袋; search only) |
| `nursing-pads` | Nursing Pads | 防溢乳墊 | box of 36 片 | baby-and-kids | personal-care |  | disabled | S1 (溢乳墊; search only) |
| `bibs` | Bibs | 圍兜 | 件 | baby-and-kids | personal-care | tool | disabled | M |
| `gauze-washcloths` | Gauze Washcloths | 紗布巾 | 條 | baby-and-kids | personal-care | tool | disabled | S1 (search only) |
| `growing-up-milk` | Growing-Up Milk | 成長奶粉 | can | baby-and-kids, drinks | food |  | date | M (奶粉), CW (成長配方) |
| `rice-cereal` | Rice Cereal | 米精 | box | baby-and-kids, grains | food |  | date | E |
| `fruit-puree` | Fruit Purée | 果泥 | pack | baby-and-kids, prepared | food |  | date | E |
| `baby-rice-crackers` | Baby Rice Crackers | 寶寶米餅 | pack | baby-and-kids, snacks | food |  | date | E (寶寶餅乾) |
| `kids-face-masks` | Kids' Face Masks | 兒童口罩 | box of 50 片 | baby-and-kids, medical-supplies | personal-care |  | disabled | M (口罩); like 兒童牙膏 |
| `baby-laundry-detergent` | Baby Laundry Detergent | 嬰兒洗衣精 | bottle | baby-and-kids, laundry | household |  | disabled | S5 (search only) |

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
`consumeAmount` 0.1 and no date, like the older nut rows.

| Key | EN | TW | Expiry | Sources |
|---|---|---|---|---|
| `dried-mango` | Dried Mango | 芒果乾 | disabled | S3 (search only) |
| `dried-pineapple` | Dried Pineapple | 鳳梨乾 | disabled | S3, S4 (search only) |
| `dried-figs` | Dried Figs | 無花果乾 | disabled | M (無花果), S3 |
| `dates` | Dates | 椰棗 | disabled | S3; CN (棗乾) |
| `dried-longan` | Dried Longan | 龍眼乾 | disabled | M |
| `dried-persimmons` | Dried Persimmons | 柿餅 | disabled | M |
| `dried-sweet-potato` | Dried Sweet Potato | 地瓜乾 | disabled | S4 (search only) |
| `roasted-chestnuts` | Roasted Chestnuts | 甘栗仁 | disabled | M (栗子), CN (有機甘栗仁), S4 |
| `pine-nuts` | Pine Nuts | 松子 | disabled | M |
| `drinkable-yogurt-plain` | Drinkable Yogurt (Plain) | 優酪乳（無糖） | date | M (優酪乳); bottle of 900 mL, `refrigerated`, `drinks` |

#### Older rows changed

| Row | Change |
|---|---|
| 嬰兒奶粉, 奶瓶, 紙尿褲, 嬰兒食品, 奶嘴, 嬰兒背帶 (emergency); 嬰兒洗髮沐浴精, 兒童牙刷, 兒童牙膏 (personal care) | + Baby & Kids tag |
| 寵物食品 (was `food`), 寵物廁所, 牽繩, 寵物外出籠 (were `household`) | + Pet Supplies tag; item kind `pet` |
