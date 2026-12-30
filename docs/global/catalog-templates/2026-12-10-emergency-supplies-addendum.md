# Emergency supplies (防災物資) in the template: design addendum

Date: 2026-12-10, section 8 added 2026-12-11. Status: 🔲 design written. The owner answered
every question, Q30 to Q66, on 2026-12-11 (sections 6, 8.3, 8.5, 8.7). Q35 and Q54 were
refined the same day (section 4.5, section 8.6). Q56 and Q66 were changed on 2026-12-11
(ninth round): with "This location only", bag warnings are hidden too (section 8.6). No
question is open.
This is an addendum to the template v2 design
([`2026-12-10-catalog-templates-design.md`](2026-12-10-catalog-templates-design.md), sections 6
and 7) and its plan ([`2026-12-10-catalog-templates-plan.md`](2026-12-10-catalog-templates-plan.md)).
Brainstorming log: [`2026-12-10-brainstorming-catalog-templates.md`](2026-12-10-brainstorming-catalog-templates.md),
section *Fifth request: emergency supplies*.

## 1. The request

Owner, 2026-12-10 (owner's words):

> "feature request related to the catalog template: there's another scenario when preparing for
> EDC / bail out bag or home emergency supplies in case a natural disaster (typhoon, lost of
> power, flood, fire... etc.) or a war occurs. would you search on the internet for the 防災物資
> recommendation for Taiwanese? I remember our government has provided a website, and other
> 民防 related organizations like 黑熊學院 also provide some checklist. it would be great to
> have those 防災物資 in our template"

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | to add the items of the official Taiwan go-bag list (緊急避難包) in one step, into a location of its own | keep one bag per person ready, and see when food, water or batteries in it expire |
| household owner or manager | to add the official home stockpile list (日常居家儲備) with targets for my number of people and days | buy enough water and food for 7 days and see what is missing on the shopping list |
| household owner | each emergency item to say which official list names it | trust the list, and explain it to my family |
| local mode user | the same lists offline | prepare without an account |
| app coder (also an AI agent) | the lists as template data with sources, using the existing "Add from template" flow | add a scenario without a new server model |

## 2. Sources

Read on 2026-12-10. "Fetched" means the page or file was read in full. A list read only
through a news report is marked so.

### 2.1 Taiwan, government

| Key | Publisher | What | URL | Date or version | State |
|---|---|---|---|---|---|
| M | 國防部全民防衛動員署 (Ministry of National Defense, All-out Defense Mobilization Agency) | 《當危機來臨時：臺灣全民安全指引》 web pages: 日常居家儲備 (home stockpile) and 緊急避難包 (go bag) | https://prepare.mnd.gov.tw/emergency-supplies/household-supplies and https://prepare.mnd.gov.tw/emergency-supplies/go-bag | footer "© 2025–2026"; no version on the page | fetched |
| M | the same | the printable checklist PDF, 3 pages: 日常居家儲備清單, 緊急避難包清單, 避難地圖與聯絡資訊 | https://prepare.mnd.gov.tw/assets/pdf/emergency-response.zh-Hant.pdf | no date on the file | fetched (the same items as the web pages) |
| ME | the same | the English guide, *In Case of Crisis: Taiwan's National Public Safety Guide*, pages 04 (Household Supplies) and 05 (Preparing a Go Bag) | https://adma.mnd.gov.tw/files/web/191/file_up/100004/1355/InCaseofCrisisTaiwanPublicSafetyGuide.pdf | file parts made 2025-09-05 and 2025-09-09 (PDF metadata, not a publication date) | fetched; used for EN names |
| N | 內政部消防署 (National Fire Agency) | 「緊急避難包必需品」 text and the NFA poster 「防災須知：緊急避難包」 (15 items, plus 3 for small children), republished by a district office with "資料來源：內政部消防署" | https://www.linkou.ntpc.gov.tw/userfiles/3170700/files/%E7%B7%8A%E6%80%A5%E9%81%BF%E9%9B%A3%E5%8C%85%E5%BF%85%E9%9C%80%E5%93%81%E5%8F%8A%E5%AE%A3%E5%B0%8E%E6%91%BA%E9%A0%81.pdf (新北市林口區公所) | no date | fetched. The page on nfa.gov.tw itself was **not found** |
| Nn | 內政部消防署, as reported | the NFA advice on 防災食品 (keeps 6 months at room temperature, eat without heating or with hot water only), and extras for older adults and pets | https://www.nownews.com/news/6696402 (NOWnews, 2025-06-17) | 2025-06-17 | news report: **not verified** on an NFA page |
| – | 內政部消防署, as reported | the 6 groups (食物飲水, 醫療及清潔品, 禦寒保暖衣物, 貴重物品, 其他; and shoes), "about 3 days" | https://www.cna.com.tw/news/asoc/202508310032.aspx (CNA, 2025-08-31) | 2025-08-31 | news report; only confirms N |

Page 3 of the M PDF names the NFA app 「消防防災e點通」. Search results of other district
office pages name the web site 全民防災e點通 (https://bear.emic.gov.tw), with its own go-bag
check and a 6-month reminder. The site itself was not read.

### 2.2 Taiwan, civil defence groups

| Key | Group | What was found | URL | Date | State |
|---|---|---|---|---|---|
| K | 黑熊學院 (Kuma Academy) | No free checklist was found. Its web site (https://kuma-academy.org) renders with scripts and showed no text to the fetch. What was found is a **paid kit**, 「防災必BEAR盒 LIGHT版」, NT$1,380, 11 items: 紗布, 棉棒, 三角巾, 彈性繃帶, 鋁箔避難毯, 傘繩, 高音銅哨, 護目鏡, 水光燈, 輕量濾水器, 防護手套. Kuma says the items are not made in China | https://www.nownews.com/news/6696698 (NOWnews); price also in https://news.tvbs.com.tw/politics/2905221 (TVBS) | 2025-06-17 | news report: **not verified** on Kuma's own site |
| – | 黑熊學院 | A search summary said Kuma's CEO 朱福銘 advised dense, long-life food, a water filter and a tourniquet (止血帶) for longer evacuations | (search result only; the article was not read) | – | **not verified**. Not used for any row |
| – | 壯闊台灣 (Forward Alliance) | No checklist found. The group runs first-aid and community response training | https://ghostisland.media/en/shows/taiwan-forward (a show page) | – | **no list found** |

### 2.3 Foreign, for comparison only

| Key | Publisher | What | URL | Date | State |
|---|---|---|---|---|---|
| R | U.S. FEMA, Ready.gov | *Build a Kit*: basic kit and additional items | https://www.ready.gov/kit | page "last updated 07/01/2026" | fetched |
| – | 農林水産省 (Japan, MAFF) | 「災害時に備えた食品ストックガイド」 (平成31年3月 = 2019-03); rolling stock (ローリングストック) | https://www.maff.go.jp/j/zyukyu/foodstock/guidebook.html | 2019-03 | the index page was fetched; the chapters gave HTTP 403. **Content not verified** |

### 2.4 What the sources agree on

| Topic | M (MND) | N (NFA) | R (Ready.gov, foreign) |
|---|---|---|---|
| Go bag: days | at least 1 to 3 days, per person | about 3 days | – |
| Go bag: water | 2 bottles × 600 mL per person | 3 L per person ("每人最好準備 3 公升的礦泉水") | – |
| Home stockpile: days | at least 7 days, per household | – | "several days" |
| Home stockpile: water | at least 3 L per person per day | – | 1 gallon (about 3.8 L) per person per day |
| Bag weight | about 15 kg (men), 10 kg (women) | the same numbers, but only in news reports (經濟日報 via search) | – |
| Check | every 6 months; eat what is near its date, replace what is broken | at least every 6 months | – |
| Where | near the front door; spare small bags by the bed, in the car, at work | near the door, at home and at work | – |
| Home stock | **zh page:** keep disaster supplies apart from daily supplies, in several places. **EN guide p. 04:** "Keep a rolling stockpile, replenishing the supplies you regularly use" | – | – |

A news report (TVBS, 2025-11-28) wrote "2 L per person per day" for the guide. The guide's own
page and PDF say **3 L**. This addendum uses 3 L. The TVBS link to the guide PDF
(`/assets/pdf/manual.pdf`) gave HTTP 404.

## 3. The merged list

98 rows in 10 groups. 10 rows match items already in the template (marked "today"), so 88
rows are new. "Packs": **G** = go bag (緊急避難包), **H** = home stockpile (日常居家儲備).
"Expires" means the product has a printed date and must be rotated. "Food" means it is eaten
or drunk (by a person or a pet). Amounts appear only where a source gives one (design 6.3:
no guesses).

### 3.1 Count per group

| Group | Rows | Of them today in the template |
|---|---|---|
| A. Water and food | 19 | 4 (`rice`, `instant-noodles`, `cooking-oil`, `salt`) |
| B. Hygiene | 9 | 3 (`face-masks`, `toilet-paper`, `alcohol-75`) |
| C. First aid and medicine | 13 | 0 |
| D. Light, power and heat | 13 | 1 (`aaa-batteries`) |
| E. Communication and documents | 7 | 0 |
| F. Tools | 11 | 1 (`zipper-bags`) |
| G. Clothing and warmth | 11 | 0 |
| H. Babies | 6 | 0 |
| I. Older adults | 5 | 0 |
| J. Pets | 4 | 0 |
| **Total** | **98** | **10** |

### 3.2 A. Water and food

| EN | TW | Sources | Packs | Amount from a source | Expires | Food |
|---|---|---|---|---|---|---|
| Drinking water, small bottle | 飲用水（小瓶） | M, N, R | G | G: 2 × 600 mL per person (M); 3 L per person (N) | yes | yes |
| Drinking water, large bottle | 飲用水（大瓶） | M, R | H | H: 3 L per person per day, at least 7 days (M) | yes | yes |
| Canned food | 罐頭 | M, N | G, H | – | yes | yes |
| Instant rice | 即食飯 | M | G, H | – | yes | yes |
| Rice crackers | 米餅 | M | G, H | – | yes | yes |
| Ration biscuits | 口糧餅乾 | M, N (餅乾) | G, H | – | yes | yes |
| Long-life emergency food | 防災食品 | N, Nn | G, H | Nn: keeps 6 months or more at room temperature; no heating, or hot water only | yes | yes |
| Nutrition bars | 營養棒 | M | G, H | – | yes | yes |
| Dried fruit | 果乾 | M | G, H | – | yes | yes |
| Mixed nuts | 綜合堅果 | M | G, H | – | yes | yes |
| Chocolate | 巧克力 | M, N | G, H | – | yes | yes |
| Candy | 糖果 | M | G, H | – | yes | yes |
| Retort meal pouches | 調理包 | M | H | – | yes | yes |
| Rice (today: `rice`) | 米 | M | H | – | yes | yes |
| Instant noodles (today: `instant-noodles`) | 泡麵 | M, N | H | – | yes | yes |
| Dried noodles | 乾麵條 | M | H | – | yes | yes |
| Cooking oil (today: `cooking-oil`) | 食用油 | M | H | – | yes | yes |
| Salt (today: `salt`) | 鹽 | M | H | – | yes | yes |
| Sugar | 糖 | M | H | – | yes | yes |

### 3.3 B. Hygiene

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| Face masks (today: `face-masks`) | 口罩 | M, N, R | G, H | – | yes (printed date) | no |
| Toilet paper (today: `toilet-paper`) | 衛生紙 | M | G, H | – | no | no |
| Tissues | 面紙 | N | G | – | no | no |
| Disinfecting wet wipes | 消毒濕紙巾 | M, N (濕紙巾), R | G, H | – | yes (dry out) | no |
| 75% alcohol spray (today: `alcohol-75`) | 酒精噴霧 | M | G, H | – | yes | no |
| Feminine hygiene products | 生理用品 | M, N, R | G, H | "if needed" (M) | no | no |
| Soap | 肥皂 | N, R | G | – | no | no |
| Small towel | 小毛巾 | M, N | G | – | no | no |
| Portable water filter | 簡易式淨水器 | M, K (輕量濾水器) | G, H | – | the filter has a use limit | no |

### 3.4 C. First aid and medicine

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| First-aid kit | 急救箱 | M, R | H | M: "ointment, bandages, gauze" inside | contents do | no |
| Wound ointment | 外傷藥膏 | M | G, H | – | yes | no |
| Povidone-iodine | 優碘 | N | G | – | yes | no |
| Gauze | 紗布 | M, N, K | G, H | – | yes (sterile date) | no |
| Bandages (elastic) | 彈性繃帶 | M, K | G, H | – | no | no |
| Triangular bandage | 三角巾 | K | G | – | no | no |
| Cotton swabs | 棉花棒 | N, K | G | – | no | no |
| Daily and prescription medicines | 常用藥物、個人處方藥 | M, N, R | G, H | – | yes | no |
| Pain reliever | 止痛藥 | ME (pain relief patch or ointment), R | G, H | – | yes | no |
| Thermometer | 體溫計 | M, N | G | – | no | no |
| Spare glasses | 備用眼鏡 | M, R | G, H | "if needed" | no | no |
| Disposable contact lenses | 拋棄式隱形眼鏡 | M | G, H | "if needed" | yes | no |
| Goggles | 護目鏡 | K | G | – | no | no |

### 3.5 D. Light, power and heat

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| Flashlight | 手電筒 | M, N, R | G, H | – | no | no |
| Headlamp | 頭燈 | M | G, H | – | no | no |
| LED lantern | LED 手提燈 | M | H | – | no | no |
| Water-activated lamp | 水光燈 | K | G | – | no | no |
| AA batteries | 3號電池 | M, N, R | G, H | M: "check the battery size" | yes | no |
| AAA batteries (today: `aaa-batteries`) | 4號電池 | M, N, R | G, H | as above | yes | no |
| Power bank, kept charged | 行動電源 | M, Nn, R | G, H | M: "fully charged" | no date; recharge at each check | no |
| Charging cable | 充電線 | M, R | G, H | – | no | no |
| Hand-crank generator | 手搖發電機 | M | G, H | – | no | no |
| Lighter | 打火機 | M, N | G | – | no | no |
| Matches | 火柴 | M, R | G | – | no | no |
| Portable gas stove | 卡式爐 | M | H | – | no | no |
| Gas canisters | 卡式瓦斯罐 | M | H | – | yes (printed date) | no |

### 3.6 E. Communication and documents

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| Portable radio | 可攜式收音機 | M, N, R | G, H | – | no | no |
| Whistle | 哨子 | M, N, K (高音銅哨), R | G | – | no | no |
| Evacuation map and contact list, on paper | 避難地圖與聯絡資訊（紙本） | M (page 3 of the PDF is a form for it), N (防災地圖), R | G | – | update when it changes | no |
| Paper and pen | 紙筆 | M, N, R | G | – | no | no |
| Copies of ID, NHI card and bankbook | 身分證、健保卡、存摺影本 | M, N, R | G | M: paper copies in a waterproof zip bag, or digital | update when it changes | no |
| Cash and coins | 少量現金與零錢 | M, N, R | G | "a small amount" | no | no |
| Spare keys | 備份鑰匙 | N | G | – | no | no |

### 3.7 F. Tools

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| Backpack | 後背包 | M, N | G | one per person; about 15 kg (men), 10 kg (women) | no | no |
| Work gloves, cut resistant | 工作手套（防切割、耐磨） | M, N (粗棉手套), K (防護手套) | G, H | – | no | no |
| Plastic bags | 塑膠袋 | M, R (garbage bags) | G, H | – | no | no |
| Waterproof zipper bags (today: `zipper-bags`) | 防水夾鏈袋 | M | G | – | no | no |
| Cling wrap | 保鮮膜 | M | H | – | no | no |
| Cloth tape | 布膠帶 | M, R (duct tape) | H | – | no | no |
| Helmet | 頭盔（安全帽） | M, N | G | M: hang it outside the bag | no | no |
| Swiss army knife | 瑞士刀 | M, N | G | – | no | no |
| Can opener | 開罐器 | M, N, R | G | – | no | no |
| Reusable utensils | 環保餐具 | M, R (mess kits) | G | – | no | no |
| Rope or paracord | 繩索（傘繩） | N, K | G | – | no | no |

### 3.8 G. Clothing and warmth

| EN | TW | Sources | Packs | Amount | Expires | Food |
|---|---|---|---|---|---|---|
| Light raincoat | 輕便雨衣 | M, N | G | – | no | no |
| Light jacket | 輕便外套 | M, N | G | – | no | no |
| Underwear and socks | 內衣褲、襪子 | N | G | – | no | no |
| Emergency foil blanket | 緊急保暖毯（鋁箔毯） | M, K | G | – | no | no |
| Small blanket | 小毛毯 | N, ME | G | – | no | no |
| Small sleeping bag | 小型睡袋 | M, N, R | G | – | no | no |
| Hand warmers | 暖暖包 | N | G | – | yes | no |
| Hat | 帽子 | M | G | – | no | no |
| Umbrella | 雨傘 | M | G | – | no | no |
| Sunscreen | 防曬乳 | M | G | – | yes | no |
| Walking shoes, light and sturdy | 輕便耐走的鞋子 | M, N, R | G | – | no | no |

### 3.9 H, I, J. Babies, older adults, pets

M lists these "as needed" (依需求準備).

| Group | EN | TW | Sources | Packs | Expires | Food |
|---|---|---|---|---|---|---|
| H | Infant formula | 奶粉 | M, N, R | G, H | yes | yes |
| H | Baby bottles | 奶瓶 | M, N, R | G, H | no | no |
| H | Diapers | 紙尿褲 | M, N, R | G, H | no | no |
| H | Baby food | 嬰兒食品 | N | G, H | yes | yes |
| H | Pacifier | 奶嘴 | ME | G | no | no |
| H | Baby carrier | 嬰兒背帶 | N | G | no | no |
| I | Senior-friendly food | 銀髮友善食品 | M, Nn | G, H | yes | yes |
| I | Denture cleaner | 假牙清潔劑 | M | G, H | yes | no |
| I | Hearing-aid batteries | 助聽器電池 | M | G, H | yes | no |
| I | Adult diapers | 成人紙尿褲 | Nn | G, H | no | no |
| I | Reading glasses | 老花眼鏡 | Nn | G | no | no |
| J | Pet food | 寵物食品 | M, R | G, H | yes | yes (pet) |
| J | Pet waste supplies | 寵物排泄用品 | M | G, H | no | no |
| J | Leash | 牽繩 | M | G | no | no |
| J | Pet carrier | 寵物外出籠 | Nn | G | no | no |

### 3.10 Left out

| Item | Why |
|---|---|
| Tourniquet 止血帶 | only in a search summary of a Kuma remark; not verified (Q41) |
| Electrolyte powder 電解質沖泡粉 | only on a personal blog |
| Fire extinguisher, wrench or pliers for the gas and water, plastic sheeting, scissors, books and games for children | only in Ready.gov (foreign) (Q41) |
| Owner contact card for a pet (飼主聯絡資訊) | it is text, not an item; it belongs on the contact list (row E3) |

## 4. How it fits template v2

### 4.1 Two scenarios

| | Go bag (緊急避難包, also EDC or bail-out bag) | Home stockpile (日常居家儲備, 在家避難) |
|---|---|---|
| Unit | one bag per person (M, N) | one household (M) |
| Days | 1 to 3 (M), about 3 (N) | at least 7 (M) |
| Where it lives | by the door; spare bags by the bed, in the car, at work | at home, cool and dry; M's zh page says apart from daily supplies and in several places |
| What changes | weight limit, so small packs | big amounts (water 21 L per person for 7 days) |

### 4.2 Options

**Where the stock lives**

| Option | How | Good | Bad |
|---|---|---|---|
| 1. Tags only | a scenario tag on the item; stock at the active location | no new location | a tag belongs to the ITEM, not the place. Water in the bag and water in the kitchen are one row, so the app cannot say "the bag has 0 bottles". One `dueDate` per location: the bag's water date mixes with the kitchen's |
| 2. A location per scenario | the go bag is a Location; the home stockpile is a Location | stock, `dueDate`, target and refill are per location already (`ItemStock`). The shopping list shows "refill the go bag". The expiry list shows what to rotate. It follows M's "keep apart" rule | more locations to switch between. No "move stock between locations" feature today, so rotating food into the kitchen is two edits |
| 3. Mixed (recommended) | go bag: always its own location. Home stockpile: the person picks a new location (default) or the active location ("rolling stock", the EN guide's word) | each household chooses the habit it has | one more choice in the flow |

> **2026-12-11:** the owner chose sub-locations (section 8). The recommendation below was
> written before that. Q31 answer: one location or sub-location per bag. Q30 answer: a "where"
> step with three choices (section 6).

**Recommendation: option 3** (Q30). A go bag is a real place with its own items and dates, so
it must be a Location. For the home stockpile both official texts exist (apart, or rolling),
so the person picks; the default is a new location, because then the 7-day target does not mix
with the daily target of the same item.

**One bag per person.** A location per bag (recommended, Q31): "避難包・爸爸",
"避難包・小美". The pack asks for the bag's name and how many people it is for (default 1),
and the person runs it again for the next bag. One household bag with targets × people is
simpler but does not match the sources (one bag each, each carried by its owner).

### 4.3 Packs in "Add from template"

A **pack** is a named set of template rows with per-person amounts. Design 7.2 gets one new
first step, only in Settings › Add from template (not in onboarding, Q38):

1. **Start from a pack** (new, optional): "Go bag (緊急避難包)", "Home stockpile (日常居家儲備)",
   or "Pick items yourself" (today's flow).
2. **Pack settings:**
   - the location: for a go bag, a NEW location with an editable name (default "緊急避難包" /
     "Go bag"); for a home stockpile, a new location (default "防災儲備" / "Emergency
     stockpile") or the active location, by name;
   - number of people (default 1 for a bag; the person types it for the home);
   - days, home only (default 7, the M minimum; Q32);
   - "Also for": babies, older adults, pets, period products (all off; Q36). Each box adds its
     rows.
3. **Pick items:** the pack's rows are ticked; the person can untick any. Rows that match a
   household item are reused (design 6.4), never created twice.
4. **Pick your stores:** as today.
5. **Preview:** today's counts, plus "A new location, <name>, will be created", and per item
   its target and the rule behind it, for example "Drinking water: 3 L × 7 days × 4 people =
   84 L (全民安全指引)".
6. **Add:** creates the location first, then today's writes, then one `ItemStock` row per item
   at that location. For a pack the stock box of design 7.2 is not shown: stocking at the
   pack's location is the reason to run it. Quantities are 0 (the app does not know what the
   household owns), as in design 7.2.

**Writes**

| Mode | The location | The rest |
|---|---|---|
| Local | `createLocation` in `db/operations.ts` (Dexie `locations`, since v14) | the local path of design 7.3, with `stockAt` = the new id |
| Cloud | the existing `createLocation` mutation. It asks household `member` and makes the creator `organizer` of the new location in the same transaction (`apps/server/src/resolvers/location.resolver.ts`, around line 384). The id comes from the server | the bulk imports of design 7.3, then `bulkCreateItemStocks` at the new id; the caller is `organizer` there, so the `participant` check passes |

No server change. One more activity row and one more live event (`LOCATION`) than a plain
"Add". If the imports fail after the location was made, the location stays and the summary
says so; running the pack again with the same location reuses it (the match rule finds the
items, and the stock write skips rows that exist).

### 4.4 Target quantities

| Rule | Why |
|---|---|
| Computed once, when the pack runs: `per person × people`, or `per person per day × days × people`, rounded UP to whole packages | the app has no household size. Cloud members are not all the people (children, a member who lives elsewhere), and local mode has no members |
| Stored as plain `targetQuantity` on the location's `ItemStock` | no new field. The person edits it like any target, or runs the pack again |
| Only a sourced amount becomes a target (design 6.3, no guesses) | water has one (M, N). Food rows have none |
| Rows with no sourced amount: target 1 package per person (Q34) | so the row shows on the shopping list when the shelf is empty. The preview says "set your own amount" |
| Non-food tools (flashlight, radio, whistle): `consumable: false`, target 1 per bag | one per bag; they are counted, not eaten (`Item.consumable`, Dexie v21) |
| `refillThreshold` = the target | in an emergency store, any missing unit should go on the shopping list. Today the template has no target or refill at all (design 7.2 writes 0 when absent) |

**Water needs two rows** (A1, A2). An item has ONE tracking unit (`targetUnit`,
`amountPerPackage` are global on `Item`, Dexie v16). The bag needs 600 mL bottles (M); the
home needs litres. So A1 is a bottle row (`packageUnit: 'bottle'`, `measurementUnit: 'ml'`,
`amountPerPackage: 600`), and A2 tracks litres (`targetUnit: 'measurement'`,
`measurementUnit: 'l'`, `amountPerPackage` = the bottle size, asked in the pack step with a
default of 2 L, Q33). Today's `bottled-water` row stays as it is (design 6.2: never change
today's rows in place); the match rule may link it to A1 only if the names match.

### 4.5 Expiry and rotation

The existing features already cover most of it:

| Need | Existing feature | What the template sets |
|---|---|---|
| Each bag has its own dates | `ItemStock.dueDate` is per location | nothing; the person types the printed date |
| Printed dates | `Item.expirationMode: 'date'` | `'date'` on every row with "Expires: yes" |
| A warning before the date, so the food is eaten in daily meals (rotation) | `Item.expirationThreshold` (days before the date) | no fixed 90 days (owner answer Q35): the person sets it. Whether the pack fills a value: Q63 |
| Tools never expire | `expirationMode: 'disabled'` | `'disabled'` |

**The template format has no field for these today.** `TemplateItem` in
`apps/web/src/data/template.ts` has no `consumable`, `expirationMode`, `expirationThreshold`,
target or refill. Section 4.7 adds them.

**New (owner answer Q35, refined 2026-12-11): warnings beside the location name.** Each
location or sub-location has three switches. When a switch is on, a `!` shows beside the
location name (the location lists, the location switcher, the household list) when its rule
is true for an item stocked there:

| Switch | Rule |
|---|---|
| Expiring | the item's existing expiry warning (`expirationThreshold`, days before `dueDate`) |
| Not checked | `isStockStale(lastCheckedAt, days, now)` (`packages/types/src/quantity.ts`) with the location's own number of days: default 180, range 1 to 365 (Q65). The household setting "stock status stays fresh for N days" (`STOCK_FRESH_DAYS_*`, default 1) is too short for a go bag, so it is not used here |
| Low stock | `getStockStatus(quantity, refillThreshold)` (`packages/types/src/quantity.ts`) is `error`: below the refill level. Exactly at the refill level (`warning`) shows no `!`, because the owner said "below" |

An `organizer` sets the three switches once per location (local mode: anyone); everyone who
sees the location sees the `!` (Q64). On a parent, bag warnings count only when the person
chose "Include bags inside" (Q44) AND includes the bag warnings (Q56, Q66). With "This
location only", bag warnings never count on the parent.

**What is missing (later, Q39):**

- a "check every 6 months" reminder per location. `ItemStock.lastCheckedAt` exists in
  `packages/types` but no page shows or sets it;
- a "move to kitchen" action that moves stock from the stockpile location to the daily one
  (rotation in one step).

Both are their own small designs. The packs work without them.

### 4.6 Tags

| Option | Good | Bad |
|---|---|---|
| a. A new tag type "Scenario" (Go bag, Home stockpile) | easy filter | the scenario is already the location; water is in both, so the tag says nothing |
| b. A new branch under the existing category type: "Emergency supplies 防災用品", with child tags per group of section 3 for non-food rows (Light and power 照明與電力, Communication 通訊, First aid 急救, Tools 工具, Clothing and warmth 衣物保暖, Documents 證件文件) (recommended, Q37) | fits design 6.4 (new category tags go under the household's category type); lets the person filter the non-food emergency items in Settings › Items | 6 more tags |
| c. No new tags | nothing new | the tools have no category, so they are hard to find among other household goods |

Food and hygiene rows keep their usual category tags (Grains, Snacks, Medical supplies, …).

### 4.7 Template data format (adds to design 6.2)

```ts
export type EmergencyPack = 'go-bag' | 'home-stockpile'
export type CareGroup = 'baby' | 'older-adult' | 'pet' | 'period'
export type EmergencySourceKey = 'mnd' | 'mnd-en' | 'nfa' | 'nfa-news' | 'kuma-news' | 'ready-gov'

export interface TemplateItem {
  // … design 6.2 fields …
  /** Absent = consumable (the `isConsumable` rule). Tools are `false`. */
  consumable?: boolean
  expirationMode?: ExpirationMode
  /** Days before the date to warn. */
  expirationThreshold?: number
  /** Only emergency rows. A test fails on an entry with no source. */
  emergency?: {
    packs: Partial<Record<EmergencyPack, {
      /** From a source; absent = the "1 package per person" rule (Q34). */
      perPerson?: number
      perPersonPerDay?: number
      /** The unit of the number: packages, or the measurement unit. */
      in: 'package' | 'measurement'
    }>>
    care?: CareGroup
    sources: EmergencySourceKey[]
  }
}

/** The source table of section 2, with URL and the date read. */
export const emergencySources: Record<EmergencySourceKey, { names: Required<LocalizedNames>; url: string; read: '2026-12-10' }>
```

Content tests (added to T1a.4): every `emergency` entry has at least one source; every
`perPerson` / `perPersonPerDay` number has a source key that is not `kuma-news` (a news
report about a product is not an amount); a row with `consumable: false` has no
`perPersonPerDay`; every `emergencySources` URL is `https`. Mutations: drop a source → red;
put an amount on a row sourced only from `kuma-news` → red.

### 4.8 Stores and the PRC rule

The owner's rule (design 6.1: no store with PRC funding) is about stores, and it does not
change. The rows link by today's `shopping` kinds, so no new kind is needed:

| Rows | `shopping` | Store kinds |
|---|---|---|
| A (food and water), J pet food | `food` | supermarket, hypermarket, warehouse |
| B, C, H, I | `personal-care` | drugstore |
| D, E, F, G | `household` | supermarket, hypermarket, home-goods |

Outdoor and hardware chains that sell many of these tools (for example 迪卡儂 Decathlon,
小北百貨) are NOT in the store list of design 6.6. Adding one needs the ownership check of
design 6.6.0 first (Q40).

Kuma says its kit has no item made in China. That is a rule about products, not stores.
The template has no brands (design 6.1), so product origin has no place in it (Q41).

### 4.9 Local and cloud

Both modes, as the rest of phase 1. The pack uses only things both modes have:
`createLocation`, the item and stock writes of design 7.3, and the expiry fields. A cloud
`member` does not see "Add from template" (design 7.1), so a member cannot run a pack.

## 5. Where it goes in the plan

| Part | PR | Why there |
|---|---|---|
| The new `TemplateItem` fields of 4.7 (`consumable`, `expirationMode`, `expirationThreshold`, `emergency`) and their content tests | **T1a** (format), as an added task T1a.7 | T1a is not started and defines the format; adding fields later would change a reviewed format |
| The 88 new rows and 10 links to today's rows, the 6 new tags, `emergencySources` | **T1b, a new batch "emergency"** | data only, owner review per batch (Q28) |
| The pack step (4.3), the location creation, the target rule (4.4) | **a new PR, T4 "Emergency packs"**, after T2, in release C or the next web release | it reuses `addFromTemplate` and its `stockAt` input from T2. No server change, so it can ship in any web release after T2 |
| The 6-month check reminder and "move to kitchen" | later, own designs (Q39) | not needed for the packs to work |

Order: T1a (with T1a.7) → T1b emergency batch → T2 → T4. The T1b batch may merge before T4:
the rows are then ordinary template items that "Pick items yourself" can add, without packs.

### 5.1 T4 tasks (for the plan)

- T4.1 `lib/emergencyPack.ts`: a pure function from (pack, people, days, care groups, water
  bottle size) to (rows, targets, refills, the preview lines). Tests for the water sums (3 L ×
  7 × 4 = 84 L; 2 × 600 mL × 3 = 6 bottles), rounding up, the "1 per person" rule, care
  groups off and on. Mutations: round down → red; ignore `days` → red; add a care row when its
  box is off → red.
- T4.2 `addFromTemplate` takes `createLocation?: { names }`; local and cloud paths create it
  first and stock there. Tests: the location exists after the run, every stock row is at it,
  none at the active location; a second run with the same name creates no second location.
  Mutation: stock at the active location → red.
- T4.3 The page: the pack step, the pack settings, the preview lines; stories and story tests.
  i18n EN and TW. Text names the location, never "here" (the copy rule of root `CLAUDE.md`).
- T4.4 E2E: `e2e/tests/catalog-templates.spec.ts` gains a go-bag case (local and cloud):
  the new location appears, water target 2, read back from the backend; `a11y.spec.ts`
  (local) for the pack step.

*As built (PR T4, 2026-12-25):* the "where" step offers only a new location and the active
location (sub-locations do not exist yet; section 8.4); the warning switches of section 4.5
are not built (they come with sub-locations). Three differences from the text above: the
water target is stored in the row's tracking unit (1200 mL, not "2"); a pack also stocks
the household's own matching items at the pack location; a tool in the home stockpile gets
1 for the household. Details: the plan, *As built (PR T4)*.

## 6. Questions for the owner (answered 2026-12-11)

| # | Question | Recommendation | Owner answer (2026-12-11) |
|---|---|---|---|
| Q30 | Should the go bag be its own location, and should the home stockpile ask "new location or the active location"? | **Yes to both.** The go bag always gets its own location (own stock, own dates). The home stockpile asks, with "new location" as the default, because the official zh page says to keep disaster supplies apart | **The "where" step (owner yes, 2026-12-11).** The owner first asked if sub-locations make this moot. Not fully: a pack still needs a "where" step. The pack asks where to put the items: a new location (default for a go bag), a new sub-location inside an existing location (for example a go bag inside House), or the active location (a home stockpile option). **Built:** a new location and the active location in T4 (#713); the sub-location in sub-locations PR W4 (2026-12-31), not as a third choice but as an optional Parent location field of the new location (owner review of #764) |
| Q31 | One location per bag (each person's bag), or one bag location for the whole household? | **One per bag.** The pack asks the bag's name and how many people it is for (default 1). Run it again for the next bag | "One location or sub-location per bag." |
| Q32 | Home stockpile days: default 7 (the MND minimum), and the person may change it (for example 3 to 14)? | **Yes, default 7.** The war scenario argues for more days; the person can type 14 | As suggested. |
| Q33 | Water: use 3 L per person per day (MND and NFA), not Ready.gov's 1 gallon? Track home water in litres with a bottle size asked in the pack (default 2 L)? | **Yes to both.** 3 L is the Taiwan number. Litres let any bottle size count | As suggested. |
| Q34 | No source gives amounts for food. Target "1 package per person" for each food row, marked "set your own amount" in the preview? Or 0 (no target)? | **1 package per person.** With 0 the row never shows on the shopping list, so the pack would not help buying | As suggested. |
| Q35 | Warn 90 days before the printed date for emergency food, water and batteries? | **90 days.** The sources say check every 6 months; a 90-day warning gives time to eat the item in daily meals and buy a new one | **No fixed 90 days.** The person sets the warning with the existing per-item settings (`expirationThreshold`). **New (refined):** "for each location or sub-location, user can turn on/off warnings for expiring / not checked / low stock". Three switches per location; a `!` beside the location name (section 4.5; Q63 to Q66) |
| Q36 | Babies, older adults, pets and period products: off by default, each with its own box in the pack step? | **Yes.** Every source lists them "as needed" | As suggested. |
| Q37 | Tags: a new branch "Emergency supplies 防災用品" under the category type, with 6 child tags for the non-food groups? | **Yes.** It follows the template's tag rule; the scenario itself is the location, not a tag | As suggested. |
| Q38 | Offer packs only in Settings › Add from template, not in onboarding? | **Only in Settings.** Onboarding is for the first catalog; a pack makes a new location, which a new person may not expect | As suggested. |
| Q39 | A "check every 6 months" reminder per location, and a "move to kitchen" action for rotation: later, as their own small designs? | **Later.** The packs work without them; the existing expiry warning already shows what to rotate | "Move to another location" for item stock is a **later idea**: move an item's stock from one location to another (for example go bag → kitchen, for rotation). Not designed yet; to talk about later |
| Q40 | Add outdoor or hardware stores (for example 迪卡儂 Decathlon, 小北百貨) to the store list, after the ownership check of design 6.6.0? | **Research them in the T1b emergency batch; add only those that pass the rule.** Not checked yet | As suggested. |
| Q41 | Leave out the items found only in foreign lists or only in unverified reports (tourniquet 止血帶, fire extinguisher, a wrench for the gas, electrolyte powder), and do nothing about "made in China" for products? | **Yes.** No verified Taiwan source; a household can add them. The template has no brands, so product origin does not apply. If Kuma publishes a checklist later, the batch can add its rows | As suggested. |

*Owner decision 2026-12-19 (PR #693), over Q41 for four items only:* 止痛藥, 止瀉藥,
胃藥 and 軟便劑, which only Ready.gov names, are template items. The rest of Q41 holds.


## 7. Known gaps

- **Kuma Academy:** no checklist of its own was read. Its site gave no text to a fetch, and
  the only item list is a paid kit, read through a news report (2025-06-17). If the owner has
  a Kuma checklist link, the T1b batch should read it.
- **壯闊台灣 (Forward Alliance):** no list found.
- **NFA:** the NFA list was read on a district office copy, not on nfa.gov.tw. It has no date.
  The 全民防災e點通 site (bear.emic.gov.tw) was not read.
- **The guide's paper edition** (sent to every household by 2026-01) was not read; the web
  pages and the checklist PDF were.
- **Japan (MAFF):** only the index page; the chapters gave HTTP 403.
- **EN names** come from the MND English guide where it has the item; the rest are this
  addendum's own words, for the owner's review in the batch.
- **No product shelf-life numbers** (for example "bottled water keeps 2 years") are in this
  addendum: the sources give none, and design 6.3 forbids guesses. The person types the
  printed date.

## 8. Sub-locations (bags inside bags)

Owner decisions, 2026-12-11. Q&A: brainstorming log, section *Sixth round: sub-locations*.
This section replaces the earlier main-session idea "one location per bag; the go bag is a
location; the home stockpile is a location or rolling stock" (section 4.2, option 3, and the
recommendations of Q30 and Q31). The owner answered Q30 and Q31 with this section in mind
(section 6).

**Sub-locations are a separate feature.** They change locations, access and the location
switcher in both modes, so they get their own design and plan later. T4 does not wait for
them, and does not build them. Plan: *Not planned yet: sub-locations*.

**Design (2026-12-25, in review):** [`2026-12-25-sub-locations-design.md`](../../features/locations/2026-12-25-sub-locations-design.md).

### 8.1 The problem

Owner's words, shortened: a modular go bag holds mini bags grouped by category (power,
first aid, …), like the 京品源 ATLAS kit. The owner forgets what is in each mini bag and
opens each one to check. Each mini bag needs its own stock status. But a full location with
its own members for each mini bag is too much. The owner also needs to know which mini bag
is in which backpack, and a backpack moves (house → car).

| As a | I want | So that I can |
|---|---|---|
| household owner or manager | each mini bag to have its own stock, dates and targets | see what is in it without opening it |
| household owner or manager | to see which mini bag is in which backpack, and the backpack in the house or the car | find a bag and move it in one step |
| location organizer | mini bags with no members of their own | not manage access for every small bag |

### 8.2 Decision: a sub-location is a location with a parent

| Option | How | Result |
|---|---|---|
| A. Sub-location | a `Location` with a parent location | **Chosen.** All per-location stock code works as it is: `ItemStock`, expiry, the log, notes, the shopping list |
| B. A new "container" entity | a new table with its own contents list | Rejected: a new table, new screens, and most of the stock code changed |

- A sub-location has **no members of its own.** Access comes from its top location (the
  location at the top of its tree).
- Its stock, expiry, log and notes **stay with it.**
- **Moving a bag** (or a backpack with its mini bags) = changing its parent. The whole tree
  under it moves with it.

### 8.3 Owner answers

| # | Question | Owner answer (2026-12-11) |
|---|---|---|
| Q42 | How do the location switcher and Settings › Locations show the tree? | A foldable, indented tree, folded by default. **Settings › Locations** shows the same tree. Reordering by drag stays. Moving a location INTO another one is "Move to…", not drag: drag-into is easy to get wrong on a phone, and it changes access |
| Q43 | How deep may a tree be? | A household setting. Default 4 levels under a top location, range 1 to 8. The owner or a manager changes it. It cannot be set lower than the deepest existing tree; the setting says which tree, for example "Go bag is 3 levels deep" |
| Q44 | How does the app count stock in a location with bags inside? | Each person chooses, per location, "including bags inside" (the total) or "this location only". It is a view preference next to the existing ones, saved per person (like `LocationPreference`). On the total view an item shows the total, and when opened, the amount in each bag. Targets live on the bag where the item belongs. The parent's status is "all bags OK". **Q54 is the same switch** (section 8.6) |
| Q45 | Can a bag move to another top location (home stockpile → go bag, house → car)? | Yes, only for a person who is `organizer` at both. The move dialog shows who gains access and who loses it |
| Q46 | Where is "Move to…"? | A quick action on the location page, two taps |
| Q47 | Can a sub-location become a top location, and the other way round? | Yes, both. On promotion to a top location, a dialog shows the members it had through its parent and lets the person change them |
| Q51 | Icons for categories | Built-in emergency categories (power, first aid, water, food, light, radio, documents, …) get a fixed icon, always shown beside the category name: tags, filters, the by-bag view, onboarding. People can also pick an icon for their own tags (optional). **Option A:** a hand-picked set of about 80 to 120 lucide icons (lucide is already in the repo; no new package), in groups (food, home, power, health, tools, travel, …), searchable by EN and TW keywords. The stored value is the icon name, so a bigger set can come later |

Rejected for Q51:

| Option | Why rejected |
|---|---|
| The full lucide set (about 1500 icons) | Hundreds of KB more to download, and its search words are EN only |
| Free emoji | They look different on each platform and do not match the line icons |

(Q48 to Q50 and Q62 were about delete and close icons. They are recorded in the design guide, #614 and #615.)

### 8.4 What this means for T4 (go bag and home stockpile packs)

- With sub-locations, a go bag pack could create one top location ("Go bag") and one
  sub-location per category bag. Until sub-locations exist, T4 works as written in section
  4.3: one location per pack run.
- Q30 (answered): the pack's "where" step offers a new location (default for a go bag), a
  new sub-location inside an existing location (only once sub-locations exist), or the
  active location (a home stockpile option). Q31: one location or sub-location per bag.
- The built-in category icons (Q51) belong to the template data (T1a format, T1b emergency
  batch). Tag icons for people's own tags are their own small change, not part of T4.

### 8.5 Questions Q52 to Q61 (answered 2026-12-11)

| # | Question | Suggested answer | Owner answer (2026-12-11) |
|---|---|---|---|
| Q52 | A location with an open cart becomes a sub-location. What happens to the cart? | The cart stays with the location. A cart belongs to the location where the stock lands; moving it does not change that | As suggested. |
| Q53 | A person's active location becomes a sub-location, or moves to a top location where they lose access. What is active then? | It stays active while they still have access. When they lose access, the app picks another location they can see and says so once (check how the app handles a deleted active location today, and reuse it) | As suggested. |
| Q54 | Can Shopping and Cooking be used inside a sub-location? | Yes. Each sub-location is a full location for stock, so it can be the active location. On the total view of a parent, Shopping lists the needs of every bag, each line naming its bag | Yes. **Corrected the same day:** "I mean user can configure if sub-location items are rendered along with parent location items. it's about hiding sub-location items from the whole location view, not just toggling the bag names." This is the Q44 switch, "Include bags inside" / "This location only" (section 8.6) |
| Q55 | On the total view, where does a checkout put new stock? | In the bag the item belongs to (the bag with its target). If more than one bag has a target, the person picks the bag in the checkout | As suggested. |
| Q56 | How do expiry warnings roll up? | Each bag warns on its own rows. The parent's total view shows the bag's warnings with the bag's name. A bag never moves a warning to the parent | Each person chooses, on the parent, whether to include the warnings from its sub-locations (a view preference). **Changed in the ninth round (2026-12-11):** this choice applies only with "Include bags inside". With "This location only", bag warnings are hidden, like the bag items (section 8.6) |
| Q57 | What is the "by bag" view? | A grouping of the total view, one group per bag, with the category icon of the bag (Q51). The flat list stays the default | **No "by bag" view in the first version.** The person opens a bag (switches to the sub-location) to see its contents. A "by bag" view on the parent is a later idea, if the plain sub-location view is not enough |
| Q58 | Notes on a sub-location: who sees them? | Every person with access to the top location, as with stock. Notes stay with the bag and move with it | As suggested. |
| Q59 | Deleting a location that has bags inside | The confirm lists the bags inside. The person chooses to delete them too, or to move them up one level. Default: move them up, so no stock is lost by accident | As suggested. |
| Q60 | Live updates and roles for a sub-location | The role check reads the top location's members. A `STOCK` event of a bag also tells the tabs that show the parent's total view to refetch | As suggested. |
| Q61 | Local mode | Same tree and same views. Local mode has no members, so Q45 and the promotion dialog of Q47 only move the location | As suggested. |

### 8.6 What the answers change

| Area | Change |
|---|---|
| Pack step (4.3) | Q30: a "where" step with three choices. Q31: one location or sub-location per bag |
| Warnings (4.5) | Q35: no fixed 90 days. Three switches per location (expiring, not checked, low stock) show a `!` beside the location name |
| Later ideas | Q39: "move to another location" for item stock. Q57: a "by bag" view on a parent |
| Parent's view (Q44, Q54) | ONE per-person, per-location preference, "Include bags inside" / "This location only". **This location only:** items stocked only in bags do not appear at all in the parent's Pantry, Shopping and Cooking, and the counts are the parent's own. **Include bags inside:** bag items appear, counted in the totals, and each line names its bag |
| Bag warnings on the parent (Q56) | **Changed in the ninth round (2026-12-11).** The warnings come from the items, so they follow the items. **This location only:** bag items AND their warnings are hidden on the parent: in Pantry, Shopping and Cooking, and in the parent's `!` in the location lists (Q66). **Include bags inside:** bag items show, and the person's Q56 choice decides whether their warnings show (on the lines and in the parent's `!`). So Q56 is a choice that applies only in this mode. Opening the bag always shows its own items and warnings. (Before the ninth round, bag warnings still showed with "This location only".) |
| First version of sub-locations | No "by bag" view; the person opens a bag (Q57) |

### 8.7 Questions Q63 to Q66 (answered 2026-12-11: as suggested)

| # | Question | Suggested answer (owner: as suggested) |
|---|---|---|
| Q63 | Does a pack fill `expirationThreshold` on its items? | It fills nothing new. A template row may carry a value only if the template already has one for that item (T1a.7); otherwise the item keeps the app's default and the person sets it |
| Q64 | Who sets the warnings beside the location name (now three switches, Q35): each person, or once per location? | Once per location, set by an `organizer` there (local mode: anyone). Everyone who sees the location sees the `!` |
| Q65 | "Not checked for a long time": which number of days? The household's "stock status stays fresh" is 1 day by default | A number of days on the location's "not checked" switch, default 180 (the sources say check every 6 months), range 1 to 365 |
| Q66 | Does a parent's `!` include its sub-locations' warnings? | It follows the person's own Q56 preference: when they include the sub-locations' warnings, the parent shows a `!` for them too. Applies to all three switches. **Changed in the ninth round (2026-12-11):** only with "Include bags inside". With "This location only", the parent's `!` never counts bag warnings (section 8.6) |
