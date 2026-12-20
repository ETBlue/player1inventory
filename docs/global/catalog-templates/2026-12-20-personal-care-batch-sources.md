# Personal care batch: rows, names and sources (plan PR T1b)

Date: 2026-12-20. Branch: `feature/templates-t1b-personal-care`. Design:
[catalog templates design](2026-12-10-catalog-templates-design.md), sections 6.1 to 6.4
and 6.3.1. Plan: [catalog templates plan](2026-12-10-catalog-templates-plan.md), PR T1b.
PR #698. Status: 🚧 waiting for the owner's review (Q28). Changed after the owner's first
review (2026-12-21): `personal-care` items also link supermarkets, hypermarkets and
warehouse stores; 6 more rows; 乳液 is Face Lotion in EN. See *Owner review of 2026-12-21*.

## What the batch adds

| Part | Count | Where |
|---|---|---|
| New template items | 60 (54, then 6 the owner asked for) | `apps/web/src/data/template/items/personalCare.ts` |
| New tags, stores, units | none | |
| Older rows changed | 乳液: EN name Lotion → Face Lotion (TW unchanged) | `personalCare.ts` |
| Store rule changed | `personal-care` items also link the picked supermarkets, hypermarkets and warehouse stores | `lib/addFromTemplate.ts` (`SHOPPING_STORE_KINDS`), design 6.2 |
| Template after the batch | 402 items (342 + 60), 37 tags | |

## Rules used

The rules of the [household goods batch](2026-12-19-household-batch-sources.md), *Rules
used*, with these points for this batch:

- **Names** (design 6.3.1 rules 3, 4, 7 and 8; design guide *Voice & Tone › Copy
  Guidelines › Item names*). Each TW name is the word a Taiwanese shop, dictionary or news
  page uses, with no brand. Items with their own name keep it (潤髮乳, 兒童牙膏, 抗敏牙膏,
  褲型衛生棉, 隱形眼鏡保養液). Brackets only for 衛生棉（日用） and 衛生棉（夜用）: the plain
  name plus the time of use, the way shops sell them (C8). No general category is an item,
  so no row has a description.
- **Not a brand.** 安心褲 is the product name of one brand, so the row is 褲型衛生棉 (the
  generic word on the same page). OK繃 started as a brand but is the common word: a
  health page lists it next to 透氣膠帶 and 生理食鹽水 (S8).
- **Item kind.** Every row is `shopping: 'personal-care'`. Since the owner's review of
  2026-12-21 that kind links the picked drugstores, supermarkets, hypermarkets and
  warehouse stores (`SHOPPING_STORE_KINDS`). This holds for the older personal care rows
  too, the emergency ones included.
- **Tags.** Washing and period care: Cleansing 個人清潔 (like the older 沐浴乳 and 生理用品).
  Care, styling and shaving: Personal Care 個人保養. Teeth: Oral Health 口腔保健. Things a
  first aid or medicine shelf holds: Medical Supplies 醫療用品. Every row also has Room
  Temperature.
- **Tools** (`consumable: false`): comb, shower cap, bath towel, razor handle, women's
  razor, menstrual cup, nail clippers. Toothbrushes and brush heads wear out and are
  thrown away, so they stay consumable.
- **Expiry.** In Taiwan every cosmetic prints a date: 化粧品衛生安全管理法 article 7 asks
  for 製造日期 with 有效期間 or 保存期限 (search result: laws.gov.taipei FL013795). A
  cosmetic is used up long before that date and only gets weaker, so the cosmetics stay
  off, like the detergents of the household batch. Seven rows track a date: five sterile or
  medical rows, 防蚊液 and 保險套. See *Expiry check*. No row sets `expirationThreshold` (Q35, Q63).
- **Units.** A pack of countable things is counted in the piece unit: masks, pads, cotton
  pads, swabs, plasters. A liquid or a cream is counted by the package (`consumeAmount`
  0.1). The pack sizes are common sizes, not a source.
- **No duplicates.** The template already has 牙膏, 牙線棒, 洗髮精, 沐浴乳, 洗面乳, 乳液,
  肥皂, 毛巾（小）, 面紙, 濕紙巾, 生理用品, 棉花棒, 防曬乳, 口罩, 紗布, 優碘, 外傷藥膏,
  彈性繃帶, 體溫計, 痠痛貼布, 拋棄式隱形眼鏡, 假牙清潔劑, 紙尿褲, 成人紙尿褲, 暖暖包. The
  batch adds none of them again. 生理用品 stays as the general emergency entry; the new
  period rows are the real products its description names.

## Sources

Costco Taiwan pages were opened on 2026-12-20. "Search" = read only in a web search
result; the page itself was not opened.

| Letter | Page |
|---|---|
| C1 | Costco Taiwan, 洗髮、護髮: https://www.costco.com.tw/c/80101 (pages 1 and 2) |
| C2 | Costco Taiwan, 潔顏、洗手: https://www.costco.com.tw/c/80102 |
| C5 | Costco Taiwan, 口腔清潔: https://www.costco.com.tw/c/80105 (pages 1 and 2) |
| C8 | Costco Taiwan, 衛生棉: https://www.costco.com.tw/c/80108 |
| C9 | Costco Taiwan, 男士清潔: https://www.costco.com.tw/c/80109 |
| CF | Costco Taiwan, 臉部保養: https://www.costco.com.tw/c/80110 |
| CB | Costco Taiwan, 身體保養、防曬: https://www.costco.com.tw/c/80103 |
| CM | Costco Taiwan, 彩妝美容、工具: https://www.costco.com.tw/c/30701 |
| CA | Costco Taiwan, 醫療常備品: https://www.costco.com.tw/c/70404 |
| CN | Costco Taiwan, 保健護理: https://www.costco.com.tw/c/70405 |
| CW | Costco Taiwan, 賣場-個人衛生用品: https://www.costco.com.tw/c/WH0703 |
| CC | Costco Taiwan menu, 保險套 (c/70402), on https://www.costco.com.tw/Health-Beauty/c/80 |
| CT | Costco Taiwan menu, 毛巾、浴巾 (c/60401), on https://www.costco.com.tw/Health-Beauty/c/80 |
| M | 萌典 (MOE dictionary), `https://www.moedict.tw/<word>`: 牙刷, 牙線, 漱口水, 梳子, 浴帽, 浴巾, 指甲剪, 耳塞, 卸妝 |
| S1 | Search: bella.tw, 乾洗髮推薦: https://www.bella.tw/articles/hair/52218/2025-dry-shampoo |
| S2 | Search: tw.my-best.com and cosme.net.tw hair styling pages (髮蠟): https://tw.my-best.com/9121 |
| S3 | Search: beauty321, 乾洗手推薦: https://www.beauty321.com/post/48544 |
| S4 | Search: Yahoo shopping category 身體清潔 › 止汗劑: https://tw.buy.yahoo.com/category/4385803?pg=2 |
| S5 | Search: beauty321, 卸妝水、油、乳: https://www.beauty321.com/post/55927 |
| S6 | Search: Dcard, 男仕潔面刮鬍泡: https://www.dcard.tw/f/boy/p/260677517 |
| S7 | Search: 衛福部, 月亮杯 and 衛生棉條 are medical devices: https://www.mohw.gov.tw/cp-2704-57012-1.html |
| S8 | Opened: 早安健康, 家庭便利藥 (OK繃, 透氣膠帶, 生理食鹽水): https://www.edh.tw/article/17321 |
| S9 | Search: NOWnews, 生理食鹽水 has no preservative, throw away 24 hours after opening: https://www.nownews.com/news/6803466 |
| S10 | Search: TVBS 健康2.0, 退熱貼: https://health.tvbs.com.tw/medical/351176 |
| L | Search: 化粧品衛生安全管理法 article 7 (labels): https://laws.gov.taipei/law/LawSearch/LawArticleContent/FL013795 |
| D | Search: 食藥署, a 防蚊液 with DEET is a medicine with a license number: https://mohw.gov.tw/cp-16-20180-1.html |

## Expiry check

| Item | Date printed | Why it matters | Recommend | Source |
|---|---|---|---|---|
| 防蚊液 | yes: a medicine (DEET) or 環境用藥 label | a product that keeps mosquitoes off; like the pest control rows the owner kept | track | D |
| 酒精棉片 | yes | a licensed medical product; the pad dries out | track (like 酒精（75%）) | CA (product), not checked one by one |
| OK繃 | yes (a sterile pad) | sterile; the older 紗布 row already tracks a date | track | S8; label not checked |
| 生理食鹽水 | yes | sterile, no preservative | track | S9 |
| 隱形眼鏡保養液, 隱形眼鏡潤濕液 | yes (medical devices) | sterile; used in the eye | track | CN; label not checked |
| 保險套 | yes (a medical device) | it can break or tear after its date | track (owner, 2026-12-21) | CC; label not checked |
| 退熱貼 | likely | only a comfort item; the gel dries after opening, which a date does not show | leave off | S10 |
| 透氣膠帶, 痘痘貼, 耳溫槍耳套 | not checked | not sterile (CA says 未滅菌) or nothing to spoil | leave off | CA |
| Cosmetics: 潤髮乳, 化妝水, 面霜, 護手霜, 牙膏 kinds, 漱口水… | yes (law, L) | used up long before the date; only weaker | leave off | L |
| Pads, tampons, razors, brushes, tools | no date that matters | they do not go bad | off | none |

The older 防曬乳 row already tracks a date (emergency batch). It is not changed.

## Owner review of 2026-12-21

| Question | Answer | What was done |
|---|---|---|
| 1. `personal-care` links only drugstores | Yes, also supermarkets, hypermarkets and Costco | `SHOPPING_STORE_KINDS` and its tests; design 6.2 |
| 2. 吸油面紙, 修眉刀, 髮圈, 爽身粉 (no page found) | Add them anyway | 4 rows. Source: owner request. 修眉刀 and 髮圈 are counted in pieces and used up (they get dull or lost) |
| 3. 保險套; 身體乳 and 乳液 | Add both; keep 乳液 for the face | 保險套 tracks a date. 身體乳 added. 乳液 keeps its TW name; its EN name is now Face Lotion, so the two rows read apart. A household item named "Lotion" no longer matches it by the EN name; the TW name still matches |
| 4. Razors as tools | Yes | No change |
| 5. The 8 search-result names | Keep them | No change |

## Open questions for the owner

None.

## The rows

Unit: the package unit, then the measurement unit and the amount a package holds, when the
row is counted in pieces. Tags: the template tag keys (every row also has
`room-temperature`). Tool = `consumable: false`. Item kind: every row is `personal-care`.

#### Hair

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `conditioner` | Conditioner | 潤髮乳 | bottle 瓶 | cleansing |  | disabled | C1 (search: page text 洗髮精、潤髮乳及護髮素) |
| `hair-mask` | Hair Mask | 護髮膜 | can 罐 | personal-care |  | disabled | C1 |
| `hair-dye` | Hair Dye | 染髮劑 | box 盒 | personal-care |  | disabled | C1 |
| `dry-shampoo` | Dry Shampoo | 乾洗髮 | bottle 瓶 | cleansing |  | disabled | S1 |
| `hair-wax` | Hair Wax | 髮蠟 | can 罐 | personal-care |  | disabled | S2 |
| `comb` | Comb | 梳子 | piece-ge 個 | personal-care | tool | disabled | M |
| `shower-cap` | Shower Cap | 浴帽 | piece-ge 個 | cleansing | tool | disabled | M |
| `hair-ties` | Hair Ties | 髮圈 | pack 包 of 10 條 | personal-care |  | disabled | owner request (2026-12-21) |

#### Bath and body

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `hand-soap` | Hand Soap | 洗手乳 | bottle 瓶 | cleansing |  | disabled | C2 |
| `hand-sanitizer` | Hand Sanitizer | 乾洗手 | bottle 瓶 | cleansing |  | disabled | S3 |
| `baby-shampoo-body-wash` | Baby Head-to-Toe Wash | 嬰兒洗髮沐浴精 | bottle 瓶 | cleansing |  | disabled | C1 |
| `bath-tablets` | Bath Tablets | 泡澡錠 | box 盒 of 20 錠 | cleansing |  | disabled | C2 |
| `bath-towel` | Bath Towel | 浴巾 | piece-tiao 條 | cleansing | tool | disabled | M, CT |
| `antiperspirant` | Antiperspirant | 止汗劑 | bottle 瓶 | personal-care |  | disabled | S4 |
| `hand-cream` | Hand Cream | 護手霜 | piece-tiao 條 | personal-care |  | disabled | CB |
| `body-lotion` | Body Lotion | 身體乳 | bottle 瓶 | personal-care |  | disabled | owner request (2026-12-21); CB (潤膚乳) |
| `baby-powder` | Baby Powder | 爽身粉 | bottle 瓶 | personal-care |  | disabled | owner request (2026-12-21) |
| `insect-repellent` | Insect Repellent | 防蚊液 | bottle 瓶 | personal-care |  | date | CN |

#### Skin and face

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `makeup-remover-oil` | Cleansing Oil | 卸妝油 | bottle 瓶 | cleansing |  | disabled | M (卸妝), S5 |
| `micellar-water` | Micellar Water | 卸妝水 | bottle 瓶 | cleansing |  | disabled | M (卸妝), S5 |
| `face-towels` | Disposable Face Towels | 洗臉巾 | pack 包 of 80 張 | cleansing |  | disabled | C2, CF |
| `toner` | Toner | 化妝水 | bottle 瓶 | personal-care |  | disabled | C2, CF (化粧水) |
| `serum` | Serum | 精華液 | bottle 瓶 | personal-care |  | disabled | CF |
| `face-cream` | Face Cream | 面霜 | can 罐 | personal-care |  | disabled | CF |
| `sheet-masks` | Sheet Masks | 面膜 | box 盒 of 10 片 | personal-care |  | disabled | C2, CF |
| `cotton-pads` | Cotton Pads | 化妝棉 | pack 包 of 100 片 | personal-care |  | disabled | CM |
| `lip-balm` | Lip Balm | 護唇膏 | piece-zhi-stick 支 | personal-care |  | disabled | CN, CM (潤唇膏) |
| `acne-patches` | Acne Patches | 痘痘貼 | box 盒 of 24 片 | medical-supplies |  | disabled | CA |
| `oil-blotting-sheets` | Oil Blotting Sheets | 吸油面紙 | pack 包 of 100 張 | personal-care |  | disabled | owner request (2026-12-21) |

#### Oral care

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `toothbrush` | Toothbrush | 牙刷 | piece-zhi-stick 支 | oral-health |  | disabled | M, C5 |
| `kids-toothbrush` | Kids' Toothbrush | 兒童牙刷 | piece-zhi-stick 支 | oral-health |  | disabled | C5 |
| `electric-toothbrush-heads` | Electric Toothbrush Heads | 電動牙刷刷頭 | pack 包 of 4 個 | oral-health |  | disabled | C5 |
| `kids-toothpaste` | Kids' Toothpaste | 兒童牙膏 | piece-tiao 條 | oral-health |  | disabled | C5 |
| `sensitive-toothpaste` | Sensitivity Toothpaste | 抗敏牙膏 | piece-tiao 條 | oral-health |  | disabled | C5 |
| `dental-floss` | Dental Floss | 牙線 | box 盒 | oral-health |  | disabled | M, C5 |
| `interdental-brushes` | Interdental Brushes | 牙間刷 | pack 包 of 20 支 | oral-health |  | disabled | C5 |
| `tongue-cleaner` | Tongue Cleaner | 舌苔刷 | piece-zhi-stick 支 | oral-health |  | disabled | C5 |
| `mouthwash` | Mouthwash | 漱口水 | bottle 瓶 | oral-health |  | disabled | M, C5 |

#### Shaving

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `razor` | Razor | 刮鬍刀 | piece-zhi-stick 支 | personal-care | tool | disabled | C9 |
| `razor-blades` | Razor Blades | 刮鬍刀片 | pack 包 of 4 片 | personal-care |  | disabled | C9 |
| `shaving-foam` | Shaving Foam | 刮鬍泡 | can 罐 | personal-care |  | disabled | S6 |
| `womens-razor` | Women's Razor | 除毛刀 | piece-zhi-stick 支 | personal-care | tool | disabled | CM (仕女除毛刀) |
| `eyebrow-razors` | Eyebrow Razors | 修眉刀 | pack 包 of 3 支 | personal-care |  | disabled | owner request (2026-12-21) |

#### Period care

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `sanitary-pads-day` | Sanitary Pads (Day) | 衛生棉（日用） | pack 包 of 16 片 | cleansing |  | disabled | C8 |
| `sanitary-pads-night` | Sanitary Pads (Night) | 衛生棉（夜用） | pack 包 of 8 片 | cleansing |  | disabled | C8 |
| `panty-liners` | Panty Liners | 護墊 | pack 包 of 40 片 | cleansing |  | disabled | C8 |
| `period-pants` | Period Pants | 褲型衛生棉 | pack 包 of 8 件 | cleansing |  | disabled | C8 |
| `tampons` | Tampons | 衛生棉條 | box 盒 of 16 條 | cleansing |  | disabled | C8, CW |
| `menstrual-cup` | Menstrual Cup | 月亮杯 | piece-ge 個 | cleansing | tool | disabled | S7 |

#### Hands and small health supplies

| Key | EN | TW | Unit | Tags | Tool | Expiry | Sources |
|---|---|---|---|---|---|---|---|
| `nail-clippers` | Nail Clippers | 指甲剪 | piece-zhi-stick 支 | personal-care | tool | disabled | M |
| `earplugs` | Earplugs | 耳塞 | pack 包 of 10 副 | personal-care |  | disabled | M |
| `plasters` | Plasters | OK繃 | box 盒 of 50 片 | medical-supplies |  | date | S8 (opened); CA (防水舒適繃) |
| `alcohol-swabs` | Alcohol Swabs | 酒精棉片 | box 盒 of 100 片 | medical-supplies |  | date | CA |
| `medical-tape` | Medical Tape | 透氣膠帶 | roll-juan 卷 | medical-supplies |  | disabled | S8; CA (通氣膠帶) |
| `saline-solution` | Saline Solution | 生理食鹽水 | bottle 瓶 | medical-supplies |  | date | S8, S9 |
| `contact-lens-solution` | Contact Lens Solution | 隱形眼鏡保養液 | bottle 瓶 | medical-supplies |  | date | CN |
| `contact-lens-drops` | Contact Lens Rewetting Drops | 隱形眼鏡潤濕液 | bottle 瓶 | medical-supplies |  | date | CN |
| `ear-thermometer-covers` | Ear Thermometer Covers | 耳溫槍耳套 | box 盒 of 40 個 | medical-supplies |  | disabled | CA (耳溫槍…耳套) |
| `cooling-gel-patches` | Cooling Gel Patches | 退熱貼 | box 盒 of 16 片 | medical-supplies |  | disabled | S10 |
| `condoms` | Condoms | 保險套 | box 盒 of 12 個 | medical-supplies |  | date | CC; owner request (2026-12-21) |
