-- Adds one name per language to the six catalog models: "names" on "Item",
-- "Tag", "TagType", "Vendor", "Recipe" and "Shelf", plus "packageUnitNames"
-- and "measurementUnitNames" on "Item". Each holds a JSON map such as
-- {"en": "Milk", "tw": "牛奶"}. The keys are NAME_LANGUAGES in
-- packages/types/src/catalogNames.ts.
-- Design: docs/features/items/2026-11-28-catalog-name-i18n-design.md
-- (decisions D7, D8, D9, D14, D20). Plan: 2026-11-29-catalog-name-i18n-plan.md,
-- task S.2, in the same folder.
--
-- The old "name", "packageUnit" and "measurementUnit" columns are NOT changed.
-- They stay as mirrors for old web bundles until a later cleanup PR (D10).
--
-- The shape: a constant default PLUS backfill UPDATEs PLUS a guard. It is a
-- named shape in apps/server/prisma/CLAUDE.md, with this migration as the
-- model.
--
--   1. ADD COLUMN ... NOT NULL DEFAULT '{}'. Postgres fills every existing row
--      with '{}' while it adds the column, so no row is left NULL.
--   2. The sort. Every row that has a name must have it in "names" on the
--      first request after the deploy: the new web reads "names", not "name".
--      So each name goes under 'tw' when it holds a Han character, else under
--      'en' (decision D7).
--   3. The template fill. A row whose whole name is a template name gets the
--      template's name in the other language, once (decisions D7, D9, D14).
--      After this migration nothing fills names from the template again (D6).
--   4. The guard. The '{}' default can hide a sort that missed rows: such a
--      row would look the same as a row with no name. So the migration fails,
--      and names the table, when a row with a name still has '{}'.
--
-- It is additive only. The server deployed before this migration ignores the
-- new columns.
--
-- THE TRIM
--
-- Every place below that trims a name uses ONE expression: btrim() with the
-- 25 characters that JavaScript's String.prototype.trim() removes. Those are
-- the ECMAScript WhiteSpace and LineTerminator sets (ES2024, sections 12.2
-- and 12.3): TAB, VT, FF, ZWNBSP (U+FEFF), every Zs character (U+0020,
-- U+00A0, U+1680, U+2000 to U+200A, U+202F, U+205F, U+3000), and LF, CR,
-- U+2028, U+2029. So this migration and the Dexie v23 upgrade in the web
-- (which uses trim()) give the same result for the same name. Plain btrim(x)
-- removes only the space, so "牛奶" followed by U+3000 (the full-width
-- space a Zhuyin keyboard types) would not match the template.
--
-- Each character is a U&'\XXXX' escape. Not E'\t\v...': Postgres escape
-- strings do not know \v, so E'\v' is the letter v, and the trim would cut a
-- leading or trailing v from a name. U&'...' needs
-- standard_conforming_strings = on, the default since Postgres 9.1. Not a
-- regular expression \s either: Postgres \s is not the same set.
--
-- The sort stores the TRIMMED name, the same as namesFromLegacyName in the
-- web. A name that is only blank characters keeps '{}' (the web never writes
-- {"en": ""}), and the guard skips it too.
--
-- THE HAN TEST
--
-- '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' is the same rule as
-- nameLanguageOf in packages/types/src/catalogNames.ts, written a second
-- time. It covers CJK Unified Ideographs (U+4E00 to U+9FFF), Extension A
-- (U+3400 to U+4DBF) and the compatibility block (U+F900 to U+FAFF). The web
-- uses /\p{Script=Han}/u, which also covers some rare blocks (for example
-- Extension B and later, U+20000 and up, and the radicals). A name made only
-- of those rare characters goes to 'en' here and to 'tw' in the web. That is
-- accepted (design, "The migration"). The ranges are written as \u escapes,
-- not as the characters themselves, because Unicode normalisation (NFC) turns
-- U+F900 into U+8C48, and an editor that normalises the file would break the
-- range.
--
-- THE FROZEN LISTS
--
-- The six VALUES lists below were printed ONCE, on develop at 0d78841b
-- (after PR 1, the template), from the repo root, with:
--
--   pnpm --silent --filter server exec tsx --tsconfig ../web/tsconfig.app.json \
--     ../web/scripts/print-catalog-name-fill.ts
--
-- (catalogNameFillSql in apps/web/src/lib/catalogNameFill.ts). Each list is
-- pasted twice, once for each direction of the fill, exactly as printed. They
-- are frozen on purpose (decision D8): a migration never changes after it
-- ships, so no test compares them with the template, and a later template
-- change cannot make anything fail.
--
-- The match is on the WHOLE name (D14), trimmed, with lower() on both sides.
-- lower() in Postgres and toLowerCase() in JavaScript agree for the ASCII Latin
-- and Han text in these lists, and the lists hold no other characters. Within each list no two rows share
-- a lowercased name in the column it is matched on (catalogNameFill.test.ts
-- checks this), because UPDATE ... FROM with two matching rows picks one of
-- them at random. Each statement sets only a language that is still missing.

-- 1. The columns
ALTER TABLE "TagType" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Tag" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Item" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "packageUnitNames" JSONB NOT NULL DEFAULT '{}',
  ADD COLUMN "measurementUnitNames" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Vendor" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Recipe" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "Shelf" ADD COLUMN "names" JSONB NOT NULL DEFAULT '{}';

-- 2. The sort (decision D7): each name under 'tw' when it holds a Han
-- character, else under 'en'. A unit only when it is not NULL and not blank.
UPDATE "TagType" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Tag" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Item" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Vendor" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Recipe" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Shelf" SET "names" = jsonb_build_object(
  CASE WHEN "name" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Item" SET "packageUnitNames" = jsonb_build_object(
  CASE WHEN "packageUnit" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("packageUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE "packageUnit" IS NOT NULL AND btrim("packageUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';
UPDATE "Item" SET "measurementUnitNames" = jsonb_build_object(
  CASE WHEN "measurementUnit" ~ '[\u3400-\u4DBF\u4E00-\u9FFF\uF900-\uFAFF]' THEN 'tw' ELSE 'en' END,
  btrim("measurementUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'))
WHERE "measurementUnit" IS NOT NULL AND btrim("measurementUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '';

-- 3. The template fill (decisions D7, D9, D14). Two statements per list: EN
-- from TW (matched on v.tw), then TW from EN (matched on v.en). "Recipe" and
-- "Shelf" have no templates, so they get no fill.

-- TagType: EN from TW
UPDATE "TagType" AS t SET "names" = t."names" || jsonb_build_object('en', v.en)
FROM
-- tagTypes (2 rows, columns en, tw)
(VALUES
  ('Category', '類別'),
  ('Preservation', '保存方式')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'en') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- TagType: TW from EN
UPDATE "TagType" AS t SET "names" = t."names" || jsonb_build_object('tw', v.tw)
FROM
-- tagTypes (2 rows, columns en, tw)
(VALUES
  ('Category', '類別'),
  ('Preservation', '保存方式')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'tw') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- Tag: EN from TW
UPDATE "Tag" AS t SET "names" = t."names" || jsonb_build_object('en', v.en)
FROM
-- tags (27 rows, columns en, tw)
(VALUES
  ('Bakery', '麵包糕點'),
  ('Cleaning & Sanitizing', '環境清潔'),
  ('Cleansing', '個人清潔'),
  ('Cooked Food', '熟食'),
  ('Drinks', '飲料'),
  ('Food & Dining', '飲食'),
  ('Frozen', '冷凍'),
  ('Fruits', '水果'),
  ('Grains', '穀物主食'),
  ('Health & Beauty', '個人衛生與保健'),
  ('Household', '家庭日用'),
  ('Household Supplies', '生活用品'),
  ('Kitchen Supplies', '廚房用品'),
  ('Meat', '肉類'),
  ('Medical Supplies', '醫療用品'),
  ('Mushrooms', '菇類'),
  ('Oral Health', '口腔保健'),
  ('Personal Care', '個人保養'),
  ('Prepared Food', '調理包與罐頭'),
  ('Produce', '生鮮'),
  ('Refrigerated', '冷藏'),
  ('Room Temperature', '常溫'),
  ('Seasonings', '調味料'),
  ('Snacks', '零食'),
  ('Supplements', '保健食品'),
  ('Sweets', '甜點'),
  ('Vegetables', '蔬菜')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'en') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- Tag: TW from EN
UPDATE "Tag" AS t SET "names" = t."names" || jsonb_build_object('tw', v.tw)
FROM
-- tags (27 rows, columns en, tw)
(VALUES
  ('Bakery', '麵包糕點'),
  ('Cleaning & Sanitizing', '環境清潔'),
  ('Cleansing', '個人清潔'),
  ('Cooked Food', '熟食'),
  ('Drinks', '飲料'),
  ('Food & Dining', '飲食'),
  ('Frozen', '冷凍'),
  ('Fruits', '水果'),
  ('Grains', '穀物主食'),
  ('Health & Beauty', '個人衛生與保健'),
  ('Household', '家庭日用'),
  ('Household Supplies', '生活用品'),
  ('Kitchen Supplies', '廚房用品'),
  ('Meat', '肉類'),
  ('Medical Supplies', '醫療用品'),
  ('Mushrooms', '菇類'),
  ('Oral Health', '口腔保健'),
  ('Personal Care', '個人保養'),
  ('Prepared Food', '調理包與罐頭'),
  ('Produce', '生鮮'),
  ('Refrigerated', '冷藏'),
  ('Room Temperature', '常溫'),
  ('Seasonings', '調味料'),
  ('Snacks', '零食'),
  ('Supplements', '保健食品'),
  ('Sweets', '甜點'),
  ('Vegetables', '蔬菜')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'tw') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- Item: EN from TW
UPDATE "Item" AS t SET "names" = t."names" || jsonb_build_object('en', v.en)
FROM
-- items (84 rows, columns en, tw)
(VALUES
  ('75% Alcohol', '75%酒精'),
  ('AAA Batteries', '4號電池'),
  ('Almonds', '杏仁果'),
  ('Apple', '蘋果'),
  ('B Complex', '維他命B群'),
  ('Baby Corn', '玉米筍'),
  ('Bagel', '貝果'),
  ('Banana', '香蕉'),
  ('Body Wash', '沐浴乳'),
  ('Bottled Water', '瓶裝水'),
  ('Cabbage', '高麗菜'),
  ('Carrot', '紅蘿蔔'),
  ('Cashews', '腰果'),
  ('Castella', '蜂蜜蛋糕'),
  ('Cherry Tomato', '小番茄'),
  ('Chicken Breast', '雞胸肉'),
  ('Chicken Thigh', '雞腿肉'),
  ('Cooking Oil', '油'),
  ('Curry Sauce', '咖哩醬'),
  ('Daikon', '白蘿蔔'),
  ('Dish Soap', '洗碗精'),
  ('Donut', '甜甜圈'),
  ('Edamame', '毛豆'),
  ('Eggplant', '茄子'),
  ('Eggs', '雞蛋'),
  ('Enoki', '金針菇'),
  ('Face Masks', '口罩'),
  ('Face Wash', '洗面乳'),
  ('Fish Floss', '魚鬆'),
  ('Fish Oil', '魚油'),
  ('Floss Picks', '牙線棒'),
  ('Frozen Udon', '冷凍烏龍麵'),
  ('Frozen Waffles', '冷凍鬆餅'),
  ('Garlic', '蒜頭'),
  ('Green Pepper', '青椒'),
  ('Guava', '芭樂'),
  ('Herbal Jelly Tea', '仙草茶'),
  ('Instant Noodles', '泡麵'),
  ('Instant Rice', '即食飯'),
  ('Jujube', '棗子'),
  ('King Oyster', '杏鮑菇'),
  ('Leafy Greens', '青菜'),
  ('Lotion', '乳液'),
  ('Macadamia', '夏威夷豆'),
  ('Milk', '牛奶'),
  ('Multivitamin', '綜合維他命'),
  ('Mung Bean Sprouts', '綠豆芽'),
  ('Oats', '燕麥片'),
  ('Olive Oil', '橄欖油'),
  ('Onion', '洋蔥'),
  ('Pineapple', '鳳梨'),
  ('Pineapple Bun', '菠蘿麵包'),
  ('Pork Belly', '豬五花'),
  ('Pork Floss', '肉鬆'),
  ('Potato', '馬鈴薯'),
  ('Probiotics', '益生菌'),
  ('Red Bean Bun', '紅豆麵包'),
  ('Rice', '米'),
  ('Salt', '鹽'),
  ('Scallion Bun', '蔥花麵包'),
  ('Seaweed Crisp', '海苔酥'),
  ('Shampoo', '洗髮精'),
  ('Shiitake', '香菇'),
  ('Shimeji', '鴻喜菇'),
  ('Sliced Bread', '吐司'),
  ('Soy Milk', '豆漿'),
  ('Soy Sauce', '醬油'),
  ('Spinach', '菠菜'),
  ('Sports Drink', '運動飲料'),
  ('Strawberry Jam', '草莓果醬'),
  ('Sweet Chili Sauce', '甜辣醬'),
  ('Sweet Pepper', '甜椒'),
  ('Sweet Potato', '地瓜'),
  ('Tofu', '豆腐'),
  ('Toilet Paper', '衛生紙'),
  ('Tomato', '番茄'),
  ('Toothpaste', '牙膏'),
  ('Vitamin C', '維他命C'),
  ('Vitamin D3', '維他命D3'),
  ('Watermelon', '西瓜'),
  ('Wood Ear', '木耳'),
  ('Zinc', '鋅'),
  ('Zipper Bags', '夾鏈袋'),
  ('Zucchini', '櫛瓜')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'en') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- Item: TW from EN
UPDATE "Item" AS t SET "names" = t."names" || jsonb_build_object('tw', v.tw)
FROM
-- items (84 rows, columns en, tw)
(VALUES
  ('75% Alcohol', '75%酒精'),
  ('AAA Batteries', '4號電池'),
  ('Almonds', '杏仁果'),
  ('Apple', '蘋果'),
  ('B Complex', '維他命B群'),
  ('Baby Corn', '玉米筍'),
  ('Bagel', '貝果'),
  ('Banana', '香蕉'),
  ('Body Wash', '沐浴乳'),
  ('Bottled Water', '瓶裝水'),
  ('Cabbage', '高麗菜'),
  ('Carrot', '紅蘿蔔'),
  ('Cashews', '腰果'),
  ('Castella', '蜂蜜蛋糕'),
  ('Cherry Tomato', '小番茄'),
  ('Chicken Breast', '雞胸肉'),
  ('Chicken Thigh', '雞腿肉'),
  ('Cooking Oil', '油'),
  ('Curry Sauce', '咖哩醬'),
  ('Daikon', '白蘿蔔'),
  ('Dish Soap', '洗碗精'),
  ('Donut', '甜甜圈'),
  ('Edamame', '毛豆'),
  ('Eggplant', '茄子'),
  ('Eggs', '雞蛋'),
  ('Enoki', '金針菇'),
  ('Face Masks', '口罩'),
  ('Face Wash', '洗面乳'),
  ('Fish Floss', '魚鬆'),
  ('Fish Oil', '魚油'),
  ('Floss Picks', '牙線棒'),
  ('Frozen Udon', '冷凍烏龍麵'),
  ('Frozen Waffles', '冷凍鬆餅'),
  ('Garlic', '蒜頭'),
  ('Green Pepper', '青椒'),
  ('Guava', '芭樂'),
  ('Herbal Jelly Tea', '仙草茶'),
  ('Instant Noodles', '泡麵'),
  ('Instant Rice', '即食飯'),
  ('Jujube', '棗子'),
  ('King Oyster', '杏鮑菇'),
  ('Leafy Greens', '青菜'),
  ('Lotion', '乳液'),
  ('Macadamia', '夏威夷豆'),
  ('Milk', '牛奶'),
  ('Multivitamin', '綜合維他命'),
  ('Mung Bean Sprouts', '綠豆芽'),
  ('Oats', '燕麥片'),
  ('Olive Oil', '橄欖油'),
  ('Onion', '洋蔥'),
  ('Pineapple', '鳳梨'),
  ('Pineapple Bun', '菠蘿麵包'),
  ('Pork Belly', '豬五花'),
  ('Pork Floss', '肉鬆'),
  ('Potato', '馬鈴薯'),
  ('Probiotics', '益生菌'),
  ('Red Bean Bun', '紅豆麵包'),
  ('Rice', '米'),
  ('Salt', '鹽'),
  ('Scallion Bun', '蔥花麵包'),
  ('Seaweed Crisp', '海苔酥'),
  ('Shampoo', '洗髮精'),
  ('Shiitake', '香菇'),
  ('Shimeji', '鴻喜菇'),
  ('Sliced Bread', '吐司'),
  ('Soy Milk', '豆漿'),
  ('Soy Sauce', '醬油'),
  ('Spinach', '菠菜'),
  ('Sports Drink', '運動飲料'),
  ('Strawberry Jam', '草莓果醬'),
  ('Sweet Chili Sauce', '甜辣醬'),
  ('Sweet Pepper', '甜椒'),
  ('Sweet Potato', '地瓜'),
  ('Tofu', '豆腐'),
  ('Toilet Paper', '衛生紙'),
  ('Tomato', '番茄'),
  ('Toothpaste', '牙膏'),
  ('Vitamin C', '維他命C'),
  ('Vitamin D3', '維他命D3'),
  ('Watermelon', '西瓜'),
  ('Wood Ear', '木耳'),
  ('Zinc', '鋅'),
  ('Zipper Bags', '夾鏈袋'),
  ('Zucchini', '櫛瓜')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'tw') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- Vendor: EN from TW
UPDATE "Vendor" AS t SET "names" = t."names" || jsonb_build_object('en', v.en)
FROM
-- vendors (19 rows, columns en, tw)
(VALUES
  ('7-Eleven', '7-ELEVEN'),
  ('Carrefour', '家樂福'),
  ('City Super', 'City Super'),
  ('Cosmed', '康是美'),
  ('Costco', '好市多'),
  ('FamilyMart', '全家便利商店'),
  ('I-Mei Food', '義美食品'),
  ('IKEA', 'IKEA'),
  ('Jasons Market Place', 'Jasons Market Place'),
  ('Lopia', 'Lopia'),
  ('Mia C''bon', 'Mia C''bon'),
  ('Momo', 'Momo 商城'),
  ('Nitori', '宜得利'),
  ('PChome', 'PChome 線上購物'),
  ('PX Mart', '全聯福利中心'),
  ('Poya', '寶雅'),
  ('RT-Mart', '大潤發'),
  ('Simple Mart', '美廉社'),
  ('Watsons', '屈臣氏')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'en') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- Vendor: TW from EN
UPDATE "Vendor" AS t SET "names" = t."names" || jsonb_build_object('tw', v.tw)
FROM
-- vendors (19 rows, columns en, tw)
(VALUES
  ('7-Eleven', '7-ELEVEN'),
  ('Carrefour', '家樂福'),
  ('City Super', 'City Super'),
  ('Cosmed', '康是美'),
  ('Costco', '好市多'),
  ('FamilyMart', '全家便利商店'),
  ('I-Mei Food', '義美食品'),
  ('IKEA', 'IKEA'),
  ('Jasons Market Place', 'Jasons Market Place'),
  ('Lopia', 'Lopia'),
  ('Mia C''bon', 'Mia C''bon'),
  ('Momo', 'Momo 商城'),
  ('Nitori', '宜得利'),
  ('PChome', 'PChome 線上購物'),
  ('PX Mart', '全聯福利中心'),
  ('Poya', '寶雅'),
  ('RT-Mart', '大潤發'),
  ('Simple Mart', '美廉社'),
  ('Watsons', '屈臣氏')
)
AS v(en, tw)
WHERE NOT (t."names" ? 'tw') AND lower(btrim(t."name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- The unit columns (decision D20). EN from TW uses unitsTwToEn, all 44 unit
-- rows, matched on v.tw. TW from EN uses unitsEnToTw, matched on v.en: only
-- the 28 EN names that ONE unit row uses. Never unitsTwToEn for TW from EN:
-- "piece" is the EN name of 14 of its rows and "bunch" of 2, and Postgres
-- would pick one of their TW names at random. So a stored "piece" keeps
-- {"en": "piece"} only.

-- "packageUnit": EN from TW
UPDATE "Item" AS t SET "packageUnitNames" = t."packageUnitNames" || jsonb_build_object('en', v.en)
FROM
-- unitsTwToEn (44 rows, columns en, tw)
(VALUES
  ('L', '公升'),
  ('bag', '袋'),
  ('basket', '籃'),
  ('bottle', '瓶'),
  ('bowl', '碗'),
  ('box', '盒'),
  ('bunch', '串'),
  ('bunch', '把'),
  ('can', '罐'),
  ('capsule', '膠囊'),
  ('case', '箱'),
  ('catty (600 g)', '台斤'),
  ('clove', '瓣'),
  ('cup', '杯'),
  ('dozen', '打'),
  ('g', '公克'),
  ('kg', '公斤'),
  ('mL', '毫升'),
  ('pack', '包'),
  ('piece', '個'),
  ('piece', '塊'),
  ('piece', '尾'),
  ('piece', '支'),
  ('piece', '朵'),
  ('piece', '枚'),
  ('piece', '根'),
  ('piece', '條'),
  ('piece', '段'),
  ('piece', '球'),
  ('piece', '粒'),
  ('piece', '艘'),
  ('piece', '隻'),
  ('piece', '顆'),
  ('roll', '捲'),
  ('serving', '份'),
  ('set', '組'),
  ('sheet', '張'),
  ('slice', '片'),
  ('tablet', '錠'),
  ('tael (37.5 g)', '兩'),
  ('tbsp', '湯匙'),
  ('tray', '盤'),
  ('tsp', '茶匙'),
  ('tub', '桶')
)
AS v(en, tw)
WHERE NOT (t."packageUnitNames" ? 'en') AND lower(btrim(t."packageUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- "packageUnit": TW from EN
UPDATE "Item" AS t SET "packageUnitNames" = t."packageUnitNames" || jsonb_build_object('tw', v.tw)
FROM
-- unitsEnToTw (28 rows, columns en, tw)
(VALUES
  ('L', '公升'),
  ('bag', '袋'),
  ('basket', '籃'),
  ('bottle', '瓶'),
  ('bowl', '碗'),
  ('box', '盒'),
  ('can', '罐'),
  ('capsule', '膠囊'),
  ('case', '箱'),
  ('catty (600 g)', '台斤'),
  ('clove', '瓣'),
  ('cup', '杯'),
  ('dozen', '打'),
  ('g', '公克'),
  ('kg', '公斤'),
  ('mL', '毫升'),
  ('pack', '包'),
  ('roll', '捲'),
  ('serving', '份'),
  ('set', '組'),
  ('sheet', '張'),
  ('slice', '片'),
  ('tablet', '錠'),
  ('tael (37.5 g)', '兩'),
  ('tbsp', '湯匙'),
  ('tray', '盤'),
  ('tsp', '茶匙'),
  ('tub', '桶')
)
AS v(en, tw)
WHERE NOT (t."packageUnitNames" ? 'tw') AND lower(btrim(t."packageUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- "measurementUnit": EN from TW
UPDATE "Item" AS t SET "measurementUnitNames" = t."measurementUnitNames" || jsonb_build_object('en', v.en)
FROM
-- unitsTwToEn (44 rows, columns en, tw)
(VALUES
  ('L', '公升'),
  ('bag', '袋'),
  ('basket', '籃'),
  ('bottle', '瓶'),
  ('bowl', '碗'),
  ('box', '盒'),
  ('bunch', '串'),
  ('bunch', '把'),
  ('can', '罐'),
  ('capsule', '膠囊'),
  ('case', '箱'),
  ('catty (600 g)', '台斤'),
  ('clove', '瓣'),
  ('cup', '杯'),
  ('dozen', '打'),
  ('g', '公克'),
  ('kg', '公斤'),
  ('mL', '毫升'),
  ('pack', '包'),
  ('piece', '個'),
  ('piece', '塊'),
  ('piece', '尾'),
  ('piece', '支'),
  ('piece', '朵'),
  ('piece', '枚'),
  ('piece', '根'),
  ('piece', '條'),
  ('piece', '段'),
  ('piece', '球'),
  ('piece', '粒'),
  ('piece', '艘'),
  ('piece', '隻'),
  ('piece', '顆'),
  ('roll', '捲'),
  ('serving', '份'),
  ('set', '組'),
  ('sheet', '張'),
  ('slice', '片'),
  ('tablet', '錠'),
  ('tael (37.5 g)', '兩'),
  ('tbsp', '湯匙'),
  ('tray', '盤'),
  ('tsp', '茶匙'),
  ('tub', '桶')
)
AS v(en, tw)
WHERE NOT (t."measurementUnitNames" ? 'en') AND lower(btrim(t."measurementUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.tw);

-- "measurementUnit": TW from EN
UPDATE "Item" AS t SET "measurementUnitNames" = t."measurementUnitNames" || jsonb_build_object('tw', v.tw)
FROM
-- unitsEnToTw (28 rows, columns en, tw)
(VALUES
  ('L', '公升'),
  ('bag', '袋'),
  ('basket', '籃'),
  ('bottle', '瓶'),
  ('bowl', '碗'),
  ('box', '盒'),
  ('can', '罐'),
  ('capsule', '膠囊'),
  ('case', '箱'),
  ('catty (600 g)', '台斤'),
  ('clove', '瓣'),
  ('cup', '杯'),
  ('dozen', '打'),
  ('g', '公克'),
  ('kg', '公斤'),
  ('mL', '毫升'),
  ('pack', '包'),
  ('roll', '捲'),
  ('serving', '份'),
  ('set', '組'),
  ('sheet', '張'),
  ('slice', '片'),
  ('tablet', '錠'),
  ('tael (37.5 g)', '兩'),
  ('tbsp', '湯匙'),
  ('tray', '盤'),
  ('tsp', '茶匙'),
  ('tub', '桶')
)
AS v(en, tw)
WHERE NOT (t."measurementUnitNames" ? 'tw') AND lower(btrim(t."measurementUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')) = lower(v.en);

-- 4. The guard. The '{}' default can hide a sort that missed rows, so every
-- row with a name (after the trim) must have a non-empty map now. A failure
-- rolls back the whole migration and the message names the table and the
-- count.
DO $$
DECLARE n integer;
BEGIN
  SELECT count(*) INTO n FROM "TagType" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'TagType: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Tag" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Tag: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Item" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Item: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Vendor" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Vendor: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Recipe" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Recipe: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Shelf" WHERE btrim("name", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "names" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Shelf: % rows with a name have no names after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Item" WHERE "packageUnit" IS NOT NULL AND btrim("packageUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "packageUnitNames" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Item.packageUnit: % rows with a unit have no packageUnitNames after the backfill', n; END IF;
  SELECT count(*) INTO n FROM "Item" WHERE "measurementUnit" IS NOT NULL AND btrim("measurementUnit", U&'\0020\0009\000A\000B\000C\000D\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF') <> '' AND "measurementUnitNames" = '{}';
  IF n > 0 THEN RAISE EXCEPTION 'Item.measurementUnit: % rows with a unit have no measurementUnitNames after the backfill', n; END IF;
END $$;
