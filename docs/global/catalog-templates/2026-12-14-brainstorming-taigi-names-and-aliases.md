# Brainstorming: Taigi names and aliases

Date: 2026-12-14. Design:
[`2026-12-14-taigi-names-and-aliases-design.md`](2026-12-14-taigi-names-and-aliases-design.md).

## The request

The owner wants 義美 (I-Mei) words in the item templates. Some of them are Taigi (Taiwanese
Hokkien) words that differ from the Taiwanese Mandarin name the template already has:

| Template row | Template TW name (Mandarin) | 義美 word (Taigi) |
|---|---|---|
| `soy-milk` | 豆漿 | 豆奶 |
| `sweet-potato` | 地瓜 | 番薯 |
| `pumpkin` | 南瓜 | 金瓜 |
| `eggs` | 雞蛋 | 雞卵 |
| Rice Vinegar, Black Vinegar (new rows of PR T1b) | 米醋, 烏醋 | 米酢, 烏酢 |

The research files (scratchpad of the session, not in the repo): `imei-names-differ.tsv`
(8 rows) and `imei-names-new.tsv` (61 new rows). A separate PR, T1b, adds the 61 new rows
with EN and TW names only, and changes no existing name.

## Questions and answers

The owner's words are quoted verbatim.

| # | Question | Owner answer (verbatim) | Decision |
|---|---|---|---|
| 1 | The Taigi words differ from the Taiwanese Mandarin names. Rename the template TW names, or something else? | "for those words specifically in Taigi rather than Mandarin, I would like to create a new language other than Taiwanese Mandarin for them" | A third name language for Taigi. Existing template names stay as they are. |
| 2 | Some items have more than one name. | "for items with multiple names, shall we allow item to have multiple aliases in all languages? those aliases would help when user searches for an item" | The main session recommended yes: a list of aliases per language, used for search and template matching, never shown as the main name, on every catalog entity. The design follows that recommendation. |
| 3 | Is Taigi a name language only, or also a language of the app's own texts? | "names only for now. but Taigi would be supported in a near future" | Names only now. The app's own texts stay EN and TW. The language code must also work for a Taigi app locale later. |
| 4 | Which name shows when a row has several? | "be a settings user picks" | A user setting picks the name language that shows first, with fallbacks. |
| 5 | How is a Taigi name written? | "han first, with romanization as alias" | The Taigi name is in Han characters. A romanization (Tâi-lô) is stored as an alias. |
| 6 | Where do Taigi and Taiwanese Mandarin words come from? | "for more Taigi / TW Mandarin words, you can reference to an open source project 萌典 https://www.moedict.tw" | 萌典 is a reference for checking single words. The license check is in the design, section 12. |

## Decisions the design makes (waiting for the owner's review)

These are not owner answers. They are the design's choices. Section 19 of the design lists
the ones that need the owner.

| Topic | Choice | Why, in short |
|---|---|---|
| Language code | `nan` (ISO 639-3, Min Nan). BCP 47 tag `nan-TW` where a full tag is needed | A real code that a future app locale can use too. `tai` is the ISO code for the Tai language family (Thai, Lao), so it is wrong |
| UI label | "Taigi" in EN, "台語" in TW | The owner's own word. "Taiwanese" alone is unclear next to "Taiwanese Mandarin" |
| Display setting | per device (like the app language and the theme), both modes; default "Same as app language" | No server change; works offline and in local mode |
| Aliases storage | one `aliases` JSON map per row, `{ en?: string[], tw?: string[], nan?: string[] }` | The same shape idea as `names`; one column per row |
| Romanization mark | not stored. A `nan` alias with no Han character is a romanization | One rule, no extra field to keep in sync |
| Missing names and AI | a missing Taigi name does NOT count as missing in the first version; `suggest_names` stays EN and TW | Every existing row would show as missing a Taigi name |
| Old web bundles | a `names` write from a client level below 2 keeps the stored `nan` name | An old bundle does not know `nan`, so its full-map save would delete the Taigi name |

## Sources checked

- `g0v/moedict-data` README: the Mandarin dictionary text is © 教育部, CC BY-ND 3.0 TW.
- `g0v/moedict-data-twblg` README: the Taiwanese dictionary text is © 教育部, CC BY-ND
  3.0 TW. Its Mandarin comparison table (華語對照表) is NOT under that license.
- `g0v/moedict-webkit` README: the site code is CC0.

No dictionary file was downloaded. Only the README pages were read.
