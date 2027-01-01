# Emergency supplies batch: rows, names and sources (plan PR T1b)

Date: 2026-12-19. Branch: `feature/templates-t1b-emergency`. Design:
[emergency supplies addendum](2026-12-10-emergency-supplies-addendum.md), sections 3, 4.6,
4.7 and 4.8; [catalog templates design](2026-12-10-catalog-templates-design.md), sections
6.3 and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
Status: 🚧 waiting for the owner's review (Q28). Changed after the owner's first review
(2026-12-19): candy added, the name rule "variant last, in brackets", a sports and
outdoor store kind for DECATHLON, 14 new units. Second review (2026-12-19): only a small
difference is a variant, older rows renamed, 6 joined rows split into 14, "jar" on 罐.
Third review (2026-12-19): an item uses its own name (草莓果醬, 保久乳 back). Fourth review
(2026-12-19): 防災食品 broken into real items (餅乾 added); 11 general entries, 常用藥物 and
外傷藥膏 among them, are items with a description that asks for a real product; a new tag
Medicines 藥品. Then: 止痛藥, 止瀉藥, 胃藥 and 軟便劑 added from Ready.gov (owner decision
2026-12-19, over Q41 for these four).

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 99 | `apps/web/src/data/template/items/emergency.ts` |
| Older items that gain an `emergency` entry | 11 | their own area files (`food.ts`, `personalCare.ts`, `household.ts`) |
| New tags | 7: Emergency Supplies 防災用品 and 6 child tags | `tags.ts` |
| New stores | 2: Showba 小北百貨 (home-goods), DECATHLON 迪卡儂 (a new kind, sports-outdoor) | `vendors.ts` |
| New units | 14 (58 in all), and "jar" as a second EN word of 罐 (a unit of its own since 2026-12-31: see *Units* below) | `data/units.ts` |
| New item kind for "Pick your stores" | `outdoor` (Outdoor gear 戶外用品) | `lib/addFromTemplate.ts` |
| Older items renamed to the name rule | 6 | `food.ts`, `household.ts` |
| Template items after the batch | 276 (177 + 99) | |

98 rows of the addendum = 87 new + 11 older rows. Six of the 87 held several things; they
became 14 rows. 防災食品 is a category: it is broken into the real foods of the lists, and
餅乾 is the one not in the batch yet. Then the four medicines Ready.gov names were added
(owner decision 2026-12-19, over Q41). So the batch has 99 new rows. The addendum counted 10 older rows; since
then the template got `instant-rice` and `unsalted-mixed-nuts` (PR #643), so the batch links
those two instead of adding a copy.

## Units: "jar" is its own unit (owner request, 2026-12-31)

This batch added "jar" as a second EN word (an alias) of the can row 罐. On 2026-12-31 the
owner asked for "jar" as a unit of its own: when the owner typed 罐 in a unit field, only
"can" showed.

- `data/units.ts` has a new row `jar`, `{ en: 'jar', tw: '罐' }`, right after `can`. The
  table has 60 rows. The can row has no alias now. The alias feature stays in the code,
  unused (owner decision, 2026-12-31).
- Typing 罐 shows "罐 · can" and "罐 · jar". Typing "jar" finds the jar row.
- The Missing names page proposes both "can" and "jar" for a household unit 罐. The field
  starts empty, and the person picks one. The same rule now holds for 把 ("bunch" and
  "piece"), which got no proposal before (owner approved, review of #766). EN "jar" and EN "can" both propose 罐.
- The one-time fill does not change: it reads its frozen copy (`FILL_UNITS`, 44 rows, no
  jar), and 罐 there is still one row.
- 24 template items moved from `can` to `jar`; 18 stay `can` (16 sealed metal containers,
  tins and spray cans, and 2 that are sold both ways). "jar" is the shape (a wide mouth
  with a screw or push lid), in any material. Owner review of #766, round 1: 肉鬆 and 魚鬆
  back to `can` (metal containers); 花瓜, 韓式辣椒醬 and 豬油 to `jar`.
  `data/template/jarUnit.test.ts` pins both lists. The rule is in the content guideline,
  design 6.3.1, rule 12.

| Unit | Items |
|---|---|
| `jar` (24) | 海苔酥, 紅蔥酥油, 花生醬, 豆瓣醬, 芝麻醬, 豆腐乳, 即溶咖啡, 花瓜, 甜麵醬, 香椿醬, 義大利麵醬（番茄）, 青醬, 白醬, 韓式辣椒醬, 破布子, 剝皮辣椒, 豬油, 雞粉, 香菇粉, 曼秀雷敦, 護髮膜, 髮蠟, 面霜, 凡士林 |
| `can`, sealed metal containers, tins and spray cans (16) | 罐頭, 鮪魚罐頭, 麵筋, 狗罐頭, 貓罐頭, 番茄汁（無加鹽）, 番茄糊, 奶粉, 成長奶粉, 嬰兒奶粉, 肉鬆, 魚鬆, 卡式瓦斯罐, 殺蟲劑, 刮鬍泡, WD-40 |
| `can`, unclear (2) | 沙茶醬, 泡打粉 |

The batch tables below show the units as they were on 2026-12-19.

## Sources, checked again on 2026-12-19

Every source of addendum section 2 was opened again. Each still loads and still names the
items the batch takes from it.

| Key in the data | Letter in the tables | What was checked |
|---|---|---|
| `mnd` | M | the go bag page and the home stockpile page of prepare.mnd.gov.tw. Same items as on 2026-12-10, water 2 × 600 mL (go bag) and 3 L a person a day for at least 7 days (home) |
| `mnd-en` | ME | the English guide PDF, pages "Preparing a Go Bag": pain relief patch or ointment, tissues, pacifiers, baby carrier, light blankets, reading glasses, pet carrier |
| `nfa` | N | the district office PDF: page 1 (text) and page 2 (the NFA poster, 15 items and 3 for small children: 礦泉水, 餅乾, 泡麵, 巧克力, 罐頭, 證件影本, 現金, 急救用品, 粗棉手套, 手電筒, 收音機, 電池, 禦寒衣物, 內衣褲, 小毛毯, 輕便型雨衣, 暖暖包, 面紙, 毛巾, 口罩, 筆記本, 筆, 備份鑰匙, 瑞士刀, 哨子, 奶粉, 紙尿褲, 奶瓶; shoes and a helmet in the note) |
| `nfa-news` | Nn | NOWnews 2025-06-17: 防災食品 (keeps half a year at room temperature, no heating or hot water only), and the items for older adults and pets |
| `kuma-news` | K | NOWnews: the Kuma Academy kit, NT$1,380, 11 items |
| `ready-gov` | R | ready.gov/kit, "last updated 07/01/2026" |

The `emergencySources` URLs did not change.

## Rules used

- **Names** (owner decisions 2026-12-19; design guide, *Voice & Tone › Copy Guidelines*,
  *Item names*). In TW an item usually has its own name: 營養口糧, 老花眼鏡, 輕便雨衣,
  卡式瓦斯爐. A variant in brackets is only for a plain name plus a small difference people
  really say: 瓶裝水（小）, 電池（3號）. A general category is never an item. A name never
  claims more than the thing does: wet wipes only clean, so the row is 濕紙巾. EN: the MND
  English guide where it has the item, else a plain grocery name.
- **One row, one thing.** A list entry that names several things is one row each (owner,
  2026-12-19). Each new row keeps the sources, tag, pack and unit of the entry.
- **No brands, no product origin** (design 6.1, Q41).
- **Amounts only from a source** (addendum 4.4, Q34). Only the two water rows have one. The
  other rows have none, so the packs (PR T4) give them "1 package per person".
- **Expiry.** `expirationMode: 'date'` where the addendum says "Expires: yes";
  `'disabled'` everywhere else. No row sets `expirationThreshold` (Q35, Q63).
- **Tools** (`consumable: false`): things that are counted, not used up (flashlight, radio,
  helmet). Things that are used up (matches, tape, gauze) stay consumable.
- **Tags.** Non-food rows of groups C to G go under the new branch (Q37). Food and hygiene
  rows keep their usual tags. Glasses, lenses and hearing-aid batteries go under Medical
  Supplies. Baby, older adult and pet rows get the usual tags too (Q37 has no tag for them).
- **Nutrients: none.** Each food row is a group of foods (canned food, ration biscuits,
  dried fruit), not one food with a TFDA or FDC entry (design 10.3).
- **Older rows** only gain an `emergency` entry. Their names, units and tags do not change.
- **Units** come from the unit table (`data/units.ts`), which this PR grew from 44 to 58 rows:
  shoes and gloves 雙, glasses and goggles 副, clothes 件, radio, stove and generator 台,
  helmet and hat 頂, lantern 盞, spare keys and utensils 套, tape 卷.
- **Outdoor gear** (flashlight, headlamp, sleeping bag, raincoat, camping stove and so on)
  has the item kind `outdoor`. "Pick your stores" offers sports and outdoor stores
  (DECATHLON), home-goods stores and hypermarkets for it.

## Changes from the addendum

| Row | Addendum | Batch | Why |
|---|---|---|---|
| Candy 糖果 | new row | new row | design 6.3.1 names candy, but the official lists recommend it: owner decision 2026-12-19, now written in 6.3.1 |
| Instant rice 即食飯 | new row | links the older row `instant-rice` | the template has it since PR #643 |
| Mixed nuts 綜合堅果 | new row | links the older row `unsalted-mixed-nuts` (now 綜合堅果（無調味）) | the template has it since PR #643; the unsalted one fits the health rule |
| Small water bottle | "飲用水（小瓶）", 2 bottles a person | 瓶裝水（小） Bottled Water (Small), counted in mL: 600 mL a bottle, 1,200 mL a person | the name rule; and a test allows only `alcohol-75` to have a measurement unit and be counted by the bottle (decision D21). 1,200 mL = 2 × 600 mL, the same amount |
| Large water bottle | "飲用水（大瓶）" | 瓶裝水（大） Bottled Water (Large), 2 L a bottle (the Q33 default), 3 L a person a day | the name rule |
| Pain reliever 止痛藥 | ME and R | 痠痛貼布 Pain Relief Patches, ME only | ME names a "pain relief patch or ointment", not a pill. R names only "non-prescription medications" |
| Helmet 頭盔（安全帽） | | 安全帽 Helmet | the everyday word; the NFA poster says 安全帽 |
| Rope 繩索（傘繩） | | 繩索 Rope | no parentheses |
| Work gloves | 工作手套（防切割、耐磨） | 工作手套 Work Gloves | no parentheses |
| Foil blanket | 緊急保暖毯（鋁箔毯） | 緊急保暖毯 Emergency Foil Blanket | no parentheses |
| Small variants | 小毛巾, 小毛毯 | 毛巾（小）, 毛毯（小） | the name rule (open question 1) |
| 防災食品 (owner decision 2026-12-19) | 防災食品 (Nn) | no row: the real foods instead. MND names 罐頭, 即食飯, 米餅, 口糧餅乾, 營養棒, 果乾, 堅果, 巧克力, 糖果, 調理包, 米, 泡麵, 乾麵條 (all in the batch); NFA and Nn name 餅乾 (new row `biscuits`) | a category names many foods; tags hold the category |
| 外傷藥膏, 常用藥物 (owner decision 2026-12-19) | 外傷藥膏 (M), 常用藥物 (M, Nn) | items with a description that asks for the real products, with examples. Tags: First Aid 急救; 常用藥物 and 處方藥 also Medicines 藥品 (new) | no Taiwan list names a single ointment or medicine |
| Medicines named only by Ready.gov (owner decision 2026-12-19, over Q41 for these four) | pain relievers, anti-diarrhea medication, antacids, laxatives (R) | 止痛藥 Pain Relievers, 止瀉藥 Anti-Diarrhea Medicine, 胃藥 Antacids, 軟便劑 Laxatives: group C, tags First Aid and Medicines, drugstores, go bag and home | 胃藥 is the word people use in Taiwan; 制酸劑 is the pharmacy term. 常用藥物 now asks for the other medicines |
| Wet wipes | 濕紙巾, 消毒濕紙巾 | 濕紙巾 Wet Wipes | wet wipes are not sterile; they only clean (owner, 2026-12-19) |
| Joined entries | 內衣褲、襪子; 紙筆; 少量現金與零錢; 避難地圖與聯絡資訊; 身分證、健保卡、存摺影本; 個人處方藥 | 14 rows: 內衣, 內褲, 襪子; 筆記本, 筆; 現金, 零錢; 避難地圖, 緊急聯絡資訊; 身分證影本, 健保卡影本, 存摺影本; 處方藥 (常用藥物 later left out as a category) | one row, one thing |
| Portable water filter | 簡易式淨水器, `personal-care` | 簡易淨水器, a tool, `outdoor` | a tool more than a hygiene item |
| Infant formula 奶粉 | | 嬰兒奶粉 | 奶粉 alone is also adult milk powder |
| Baby, older adult and pet food | `personal-care` (4.8) | `food` | they are food; the stores that sell food sell them |
| AA batteries | | 電池（3號）, tag Light and Power | the older AAA row is renamed 電池（4號） and keeps its tag |
| Leash 牽繩 | | EN Pet Leash | so the EN name says what it is |

## Stores (owner answer Q40)

The ownership rule of design 6.1 and 6.6.0, checked on 2026-12-19.

| Store | Owner | Result | Sources |
|---|---|---|---|
| 小北百貨 Showba | a Taiwan company, founded 1994 in Tainan by 黃卜文 (he died in 2017); 197 stores (its own site). No foreign owner found. The current shareholder list was not checked | **in**, kind `home-goods` | the official site (showba.com.tw: "創立於民國83年"); [CNA 2017-10-23](https://www.cna.com.tw/news/firstnews/201710230215.aspx) (the founder; read through a search summary) |
| 迪卡儂 DECATHLON | Decathlon SA, France, held by the Mulliez family (Association Familiale Mulliez). Its China business is a subsidiary, not an owner. It sells sports and outdoor gear (decathlon.tw: "超過80種運動", hiking and camping) | **in**, a new kind `sports-outdoor` | [Wikipedia: Decathlon](https://en.wikipedia.org/wiki/Decathlon_(retailer)); [Wikipedia: Association Familiale Mulliez](https://en.wikipedia.org/wiki/Association_Familiale_Mulliez) |

Links (official domains only): Showba, website `https://www.showba.com.tw`, online shop
`https://shop.showba.com.tw/v2/official` (its title is "Showba Online Shop", the source of
the EN name) and store list `https://www.showba.com.tw/store_page?menuid=9` (the owner's
links, 2026-12-19). DECATHLON, website `https://www.decathlon.tw` (the site is also its
online shop); no store list link was found.

## Older rows renamed (owner decision, 2026-12-19)

| Key | EN before → after | TW before → after |
|---|---|---|
| `frozen-udon` | Frozen Udon → Udon (Frozen) | 冷凍烏龍麵 → 烏龍麵（冷凍） |
| `plain-yogurt` | Plain Yogurt → Yogurt (Plain) | 無糖優格 → 優格（無糖） |
| `unsweetened-green-tea` | Unsweetened Green Tea → Green Tea (Unsweetened) | 無糖綠茶 → 綠茶（無糖） |
| `unsalted-mixed-nuts` | Unsalted Mixed Nuts → Mixed Nuts (Unsalted) | 無調味綜合堅果 → 綜合堅果（無調味） |
| `aaa-batteries` | AAA Batteries → Batteries (AAA) | 4號電池 → 電池（4號） |
| `alcohol-75` | 75% Alcohol → Alcohol (75%) | 75%酒精 → 酒精（75%） |

Kept on purpose, because the item has its own name: 草莓果醬 and 保久乳 (renamed in the
second review, back in the third), the oils (橄欖油
and the others), the vinegars (米醋, 烏醋), 全麥吐司, 黑豆奶, 雞胸肉, 即食飯.

**Why no list of old names:** the template finds a household item by its name (design 6.4).
A household that added 無糖優格 from the template no longer matches 優格（無糖）: "Add from
template" may offer it again, and the Missing names page and the template nutrients no longer
find it. The owner accepted this (2026-12-19) because production has one active household,
the owner's own.

## Descriptions of the general entries (owner decision, 2026-12-19)

A general entry stays an item only with a description that asks the person to replace it
with a real product, with examples. "Add from template" writes the app language's text to
the new item's description, in local and cloud mode.

| Key | TW | EN |
|---|---|---|
| `canned-food` | 換成你常買的罐頭，例如：肉醬罐頭、鮪魚罐頭、玉米粒罐頭、水果罐頭、粥罐頭。 | Replace this with the canned food you buy, for example: meat sauce, tuna, corn, fruit, congee. |
| `dried-fruit` | 換成你常買的果乾，例如：芒果乾、香蕉乾、蔓越莓乾。 | Replace this with the dried fruit you buy, for example: dried mango, banana chips, dried cranberries. |
| `retort-pouch-meals` | 換成你常買的調理包，例如：咖哩調理包、滷肉調理包、粥品調理包。 | Replace this with the ready meals you buy, for example: curry, braised pork, congee. |
| `prescription-medicines` | 換成每位家人自己的處方藥，一種藥一個品項。 | Replace this with each family member's own prescription medicines, one item for each medicine. |
| `feminine-hygiene-products` | 換成你用的生理用品，例如：衛生棉、衛生棉條、月亮杯。 | Replace this with the period products you use, for example: pads, tampons, a menstrual cup. |
| `baby-food` | 換成寶寶吃的食品，例如：果泥、米精、寶寶餅乾。 | Replace this with the food your baby eats, for example: fruit purée, rice cereal, baby snacks. |
| `senior-friendly-food` | 換成長輩吃的食品，例如：軟質食品、增稠飲品、營養補充飲品。 | Replace this with the food your older family members eat, for example: soft food, thickened drinks, nutrition drinks. |
| `pet-food` | 換成你的寵物吃的食品，每種動物一個品項，例如：狗乾糧、貓罐頭。 | Replace this with your pet's food, one item for each animal, for example: dry dog food, wet cat food. |
| `pet-toilet` | 換成你的寵物用的廁所用品，例如：貓砂、尿布墊、貓砂盆。 | Replace this with your pet's toilet supplies, for example: cat litter, pee pads, a litter box. |
| `daily-medicines` | 換成家人常用的其他藥品，一種藥一個品項，例如：退燒藥、感冒藥、過敏藥、暈車藥。 | Replace this with the other medicines your family uses, one item for each medicine, for example: a fever reducer, a cold medicine, an allergy medicine, a motion sickness medicine. |
| `wound-ointment` | 換成你常備的藥膏，例如：抗生素藥膏、燙傷藥膏、凡士林。 | Replace this with the ointment you keep, for example: antibiotic ointment, burn cream, petroleum jelly. |

## Open questions for the owner

None. The owner answered both on 2026-12-19: add the four Ready.gov medicines; 外傷藥膏
stays one item with a description.

## The rows

Letters: M = MND guide (zh), ME = MND guide (en), N = NFA, Nn = NFA as reported, K = Kuma
Academy kit as reported, R = Ready.gov. Packs: G = go bag, H = home stockpile. "tool" =
`consumable: false`. Tags are the template tag keys.










#### A. Water and food

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `drinking-water-small` | Bottled Water (Small) | 瓶裝水（小） | bottle 瓶 of 600 mL | drinks | G (2 × 600 mL a person) | M, N, R |
| `drinking-water-large` | Bottled Water (Large) | 瓶裝水（大） | bottle 瓶 of 2 L | drinks | H (3 L a person a day) | M, R |
| `canned-food` | Canned Food | 罐頭 | can 罐 | prepared | G, H | M, N |
| `rice-crackers` | Rice Crackers | 米餅 | pack 包 | snacks | G, H | M |
| `biscuits` | Biscuits | 餅乾 | pack 包 | snacks | G, H | N, Nn |
| `ration-biscuits` | Ration Biscuits | 營養口糧 | pack 包 | snacks | G, H | M, N |
| `nutrition-bars` | Nutrition Bars | 營養棒 | pack 包 | snacks | G, H | M |
| `dried-fruit` | Dried Fruit | 果乾 | pack 包 | snacks | G, H | M |
| `chocolate` | Chocolate | 巧克力 | pack 包 | sweets | G, H | M, N |
| `candy` | Candy | 糖果 | pack 包 | sweets | G, H | M |
| `retort-pouch-meals` | Retort Pouch Meals | 調理包 | pack 包 | prepared | H | M |
| `noodles` | Noodles | 麵條 | pack 包 | grains | H | M |
| `sugar` | Sugar | 糖 | pack 包 | seasonings | H | M |
| `rice` (older row) | Rice | 米 | as before | as before | H | M |
| `instant-noodles` (older row) | Instant Noodles | 泡麵 | as before | as before | H | M, N |
| `cooking-oil` (older row) | Cooking Oil | 油 | as before | as before | H | M |
| `salt` (older row) | Salt | 鹽 | as before | as before | H | M |
| `instant-rice` (older row) | Instant Rice | 即食飯 | as before | as before | G, H | M |
| `unsalted-mixed-nuts` (older row) | Mixed Nuts (Unsalted) | 綜合堅果（無調味） | as before | as before | G, H | M |

#### B. Hygiene

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `tissues` | Tissues | 面紙 | pack 包 | cleansing | G | N, ME |
| `wet-wipes` | Wet Wipes | 濕紙巾 | pack 包 | cleansing | G, H | M, N, R |
| `feminine-hygiene-products` | Feminine Hygiene Products | 生理用品 | pack 包 | cleansing | G, H; period | M, N, R |
| `soap` | Soap | 肥皂 | piece 塊 | cleansing | G | N, R |
| `small-towel` | Towel (Small) | 毛巾（小） | piece 條 | cleansing, tool | G | M, N |
| `portable-water-filter` | Portable Water Filter | 簡易淨水器 | piece 個 | tools, tool; outdoor gear | G, H | M, K |
| `face-masks` (older row) | Face Masks | 口罩 | as before | as before | G, H | M, N, R |
| `toilet-paper` (older row) | Toilet Paper | 衛生紙 | as before | as before | G, H | M |
| `alcohol-75` (older row) | Alcohol (75%) | 酒精（75%） | as before | as before | G, H | M |

#### C. First aid and medicine

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `first-aid-kit` | First Aid Kit | 急救箱 | piece 個 | first-aid, tool | H | M, R |
| `wound-ointment` | Wound Ointment | 外傷藥膏 | piece 條 | first-aid | G, H | M, ME |
| `povidone-iodine` | Povidone-Iodine | 優碘 | bottle 瓶 | first-aid | G | N |
| `gauze` | Gauze | 紗布 | pack 包 | first-aid | G, H | M, N, K |
| `elastic-bandage` | Elastic Bandage | 彈性繃帶 | roll 捲 | first-aid | G, H | M, K |
| `triangular-bandage` | Triangular Bandage | 三角巾 | piece 條 | first-aid | G | K |
| `cotton-swabs` | Cotton Swabs | 棉花棒 | pack 包 | first-aid | G | N, K |
| `daily-medicines` | Daily Medicines | 常用藥物 | box 盒 | first-aid,medicines | G, H | M, N, R |
| `pain-relievers` | Pain Relievers | 止痛藥 | box 盒 | first-aid,medicines | G, H | R |
| `anti-diarrhea-medicine` | Anti-Diarrhea Medicine | 止瀉藥 | box 盒 | first-aid,medicines | G, H | R |
| `antacids` | Antacids | 胃藥 | box 盒 | first-aid,medicines | G, H | R |
| `laxatives` | Laxatives | 軟便劑 | box 盒 | first-aid,medicines | G, H | R |
| `prescription-medicines` | Prescription Medicines | 處方藥 | box 盒 | first-aid,medicines | G, H | M, R |
| `pain-relief-patches` | Pain Relief Patches | 痠痛貼布 | pack 包 | first-aid | G, H | ME |
| `thermometer` | Thermometer | 體溫計 | piece 支 | first-aid, tool | G | M, N, ME |
| `spare-glasses` | Spare Glasses | 備用眼鏡 | pair 副 | medical-supplies, tool | G, H | M, R |
| `disposable-contact-lenses` | Disposable Contact Lenses | 拋棄式隱形眼鏡 | box 盒 | medical-supplies | G, H | M |
| `goggles` | Goggles | 護目鏡 | pair 副 | tools, tool; outdoor gear | G | K |

#### D. Light, power and heat

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `flashlight` | Flashlight | 手電筒 | piece 支 | light-and-power, tool; outdoor gear | G, H | M, N, R |
| `headlamp` | Headlamp | 頭燈 | piece 個 | light-and-power, tool; outdoor gear | G, H | M |
| `led-lantern` | LED Lantern | LED手提燈 | piece 盞 | light-and-power, tool; outdoor gear | H | M |
| `water-activated-lamp` | Water-Activated Lamp | 水光燈 | piece 個 | light-and-power, tool | G | K |
| `aa-batteries` | Batteries (AA) | 電池（3號） | pack 包 of 4 piece | light-and-power | G, H | M, N, R |
| `power-bank` | Power Bank | 行動電源 | piece 個 | light-and-power, tool | G, H | M, Nn, R |
| `charging-cable` | Charging Cable | 充電線 | piece 條 | light-and-power, tool | G, H | M, R |
| `hand-crank-generator` | Hand-Crank Generator | 手搖發電機 | piece 台 | light-and-power, tool | G, H | M |
| `lighter` | Lighter | 打火機 | piece 個 | light-and-power | G | M, N, ME |
| `matches` | Matches | 火柴 | box 盒 | light-and-power | G | M, R |
| `portable-gas-stove` | Portable Gas Stove | 卡式瓦斯爐 | piece 台 | light-and-power, tool; outdoor gear | H | M |
| `gas-canisters` | Gas Canisters | 卡式瓦斯罐 | can 罐 | light-and-power; outdoor gear | H | M |
| `aaa-batteries` (older row) | Batteries (AAA) | 電池（4號） | as before | as before | G, H | M, N, R |

#### E. Communication and documents

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `portable-radio` | Portable Radio | 攜帶式收音機 | piece 台 | communication, tool | G, H | M, N, R |
| `whistle` | Whistle | 哨子 | piece 個 | communication, tool; outdoor gear | G | M, N, K, R |
| `evacuation-map` | Evacuation Map | 避難地圖 | sheet 張 | documents, tool | G | M, N, R |
| `emergency-contacts` | Emergency Contact List | 緊急聯絡資訊 | sheet 張 | documents, tool | G | M, ME |
| `notebook` | Notebook | 筆記本 | piece 本 | documents, tool | G | M, N, R |
| `pens` | Pens | 筆 | piece 支 | documents, tool | G | M, N, R |
| `id-card-copy` | ID Card Copy | 身分證影本 | sheet 張 | documents, tool | G | M, N |
| `nhi-card-copy` | NHI Card Copy | 健保卡影本 | sheet 張 | documents, tool | G | M, N |
| `bankbook-copy` | Bankbook Copy | 存摺影本 | sheet 張 | documents, tool | G | M, N |
| `cash` | Cash | 現金 | sheet 張 | documents, tool | G | M, N, R |
| `coins` | Coins | 零錢 | piece 枚 | documents, tool | G | M, N, ME |
| `spare-keys` | Spare Keys | 備用鑰匙 | set 套 | documents, tool | G | N |

#### F. Tools

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `backpack` | Backpack | 後背包 | piece 個 | tools, tool; outdoor gear | G | M, N |
| `work-gloves` | Work Gloves | 工作手套 | pair 雙 | tools, tool | G, H | M, N, K |
| `plastic-bags` | Plastic Bags | 塑膠袋 | pack 包 | tools | G, H | M, R |
| `cling-wrap` | Cling Wrap | 保鮮膜 | roll 捲 | kitchen-supplies | H | M |
| `cloth-tape` | Cloth Tape | 布膠帶 | roll 卷 | tools | H | M, R |
| `helmet` | Helmet | 安全帽 | piece 頂 | tools, tool | G | M, N |
| `swiss-army-knife` | Swiss Army Knife | 瑞士刀 | piece 個 | tools, tool; outdoor gear | G | M, N, ME |
| `can-opener` | Can Opener | 開罐器 | piece 個 | tools, tool | G | M, N, R |
| `reusable-utensils` | Reusable Utensils | 環保餐具 | set 套 | tools, tool; outdoor gear | G | M, R |
| `rope` | Rope | 繩索 | piece 條 | tools, tool; outdoor gear | G | N, K |
| `zipper-bags` (older row) | Zipper Bags | 夾鏈袋 | as before | as before | G | M |

#### G. Clothing and warmth

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `light-raincoat` | Light Raincoat | 輕便雨衣 | piece 件 | clothing-and-warmth; outdoor gear | G | M, N, ME |
| `light-jacket` | Light Jacket | 薄外套 | piece 件 | clothing-and-warmth, tool; outdoor gear | G | M, N, ME |
| `undershirts` | Undershirts | 內衣 | piece 件 | clothing-and-warmth, tool | G | N |
| `underpants` | Underpants | 內褲 | piece 件 | clothing-and-warmth, tool | G | N, Nn |
| `socks` | Socks | 襪子 | pair 雙 | clothing-and-warmth, tool | G | N |
| `emergency-foil-blanket` | Emergency Foil Blanket | 緊急保暖毯 | sheet 張 | clothing-and-warmth, tool; outdoor gear | G | M, K |
| `small-blanket` | Blanket (Small) | 毛毯（小） | piece 條 | clothing-and-warmth, tool | G | N, ME |
| `compact-sleeping-bag` | Compressible Sleeping Bag | 壓縮睡袋 | piece 個 | clothing-and-warmth, tool; outdoor gear | G | M, N, ME, R |
| `hand-warmers` | Hand Warmers | 暖暖包 | pack 包 | clothing-and-warmth | G | N |
| `hat` | Hat | 帽子 | piece 頂 | clothing-and-warmth, tool; outdoor gear | G | M |
| `umbrella` | Umbrella | 雨傘 | piece 個 | clothing-and-warmth, tool | G | M |
| `sunscreen` | Sunscreen | 防曬乳 | piece 條 | personal-care | G | M |
| `walking-shoes` | Walking Shoes | 輕便耐走鞋 | pair 雙 | clothing-and-warmth, tool; outdoor gear | G | M, N, ME, R |

#### H. Babies

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `infant-formula` | Infant Formula | 嬰兒奶粉 | can 罐 | drinks | G, H; baby | M, N, R |
| `baby-bottles` | Baby Bottles | 奶瓶 | piece 個 | household-supplies, tool | G, H; baby | M, N, R |
| `diapers` | Diapers | 紙尿褲 | pack 包 | personal-care | G, H; baby | M, N, R |
| `baby-food` | Baby Food | 嬰兒食品 | pack 包 | prepared | G, H; baby | N, ME |
| `pacifier` | Pacifier | 奶嘴 | piece 個 | household-supplies, tool | G; baby | ME |
| `baby-carrier` | Baby Carrier | 嬰兒背帶 | piece 個 | household-supplies, tool | G; baby | N, ME |

#### I. Older adults

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `senior-friendly-food` | Senior-Friendly Food | 銀髮友善食品 | pack 包 | prepared | G, H; older-adult | M, Nn |
| `denture-cleaner` | Denture Cleaner | 假牙清潔劑 | box 盒 | oral-health | G, H; older-adult | M |
| `hearing-aid-batteries` | Hearing Aid Batteries | 助聽器電池 | pack 包 | medical-supplies | G, H; older-adult | M, ME |
| `adult-diapers` | Adult Diapers | 成人紙尿褲 | pack 包 | personal-care | G, H; older-adult | Nn, ME |
| `reading-glasses` | Reading Glasses | 老花眼鏡 | pair 副 | medical-supplies, tool | G; older-adult | Nn, ME |

#### J. Pets

| Key | EN | TW | Unit | Tag | Packs | Sources |
|---|---|---|---|---|---|---|
| `pet-food` | Pet Food | 寵物食品 | bag 袋 | household-supplies | G, H; pet | M, ME, R |
| `pet-toilet` | Pet Toilet | 寵物廁所 | pack 包 | household-supplies | G, H; pet | M |
| `pet-leash` | Pet Leash | 牽繩 | piece 條 | household-supplies, tool | G; pet | M, Nn, ME |
| `pet-carrier` | Pet Carrier | 寵物外出籠 | piece 個 | household-supplies, tool | G; pet | Nn, ME |
