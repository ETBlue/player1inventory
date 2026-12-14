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

## Owner answers to the design's open questions (2026-12-14, round 2)

The owner's words are quoted verbatim. The question numbers are those of the design's open
questions (then section 19, now section 20).

| # | Question | Owner answer (verbatim) | Decision |
|---|---|---|---|
| Q1 | The language code `nan`, shown as "Taigi" / "台語". OK? | "as Taiwanese Mandarin, Taigi (Taiwanese Min Nan) now has derived a lot and not the same as Chinese Min Nan anymore. using `nan` may confuse TW and CN users. any better suggestion?" | The main session suggested the key `taigi`, shown as "台語 / Taigi", with the BCP 47 tag `nan-Hant-TW` used ONLY where a standard tag is needed and nobody sees it (the HTML `lang` attribute; `Intl` falls back to `zh-TW`). |
| Q1 (follow-up) | The key `taigi`? | "the `taigi` key is great." | **The key is `taigi`.** `nan`, `nan-TW`, `tai` and `hok` are rejected (design section 5). |
| Q2 | Is the Name language setting per device or per account? | "per device for now" | Per device, in `localStorage`. A per-account sync may come later. |
| Q3 | Should existing households get the template's Taigi names and aliases? | "as you suggested" | No automatic fill. Later, an opt-in review in Missing names. |
| Q4 | Should an exact alias match hide **Create**? | "as you suggested" | Yes, an exact alias match hides Create. |
| Q5 | Is 豆奶 the Taigi NAME of Soy Milk, or only an alias? | "as you suggested" | 豆奶 is the Taigi NAME of Soy Milk. The 義美 rows like 黑豆奶 stay their own rows. |
| Q6 | Romanization: Tâi-lô only, or POJ too? | "as you suggested" | Tâi-lô only in the template. People can add POJ as their own aliases. |

## A new request: rename `tw` (2026-12-14)

| Request (verbatim) | Context | Design answer |
|---|---|---|
| "can we rename `tw` so that it represents Taiwanese Mandarin instead of Taiwanese? as there are multiple national languages in Taiwan." | Today the key `tw` means Taiwanese Mandarin. `tw` is also the ISO 639-1 code of Twi. Taiwan has several national languages (華語, 台語, 客語, the Indigenous languages, Taiwan Sign Language), so "tw" does not name one of them. | Design section 16 (new). Recommended key: `huayu` (華語). The rename goes BEFORE Taigi: its server PR rides in the same server release as Taigi, and ONE client level (2) covers both. The owner decides whether to do the full rename or only change the labels (section 16.8). |

## Decisions the design makes (updated after the owner's answers)

These are the design's choices. Rows marked "owner" were answered by the owner.

| Topic | Choice | Why, in short |
|---|---|---|
| Language code | `taigi` (owner, Q1). `nan-Hant-TW` only where a hidden standard tag is needed; `zh-TW` for `Intl` | `nan` reads as Chinese Min Nan; `tai` is the Tai family; `hok` covers Fujian and Southeast Asian Hokkien |
| UI label | "Taigi" in EN, "台語" in TW | The owner's own word |
| Display setting | per device (owner, Q2), both modes; default "Same as app language" | No server change; works offline and in local mode |
| Aliases storage | one `aliases` JSON map per row, `{ en?: string[], tw?: string[], taigi?: string[] }` | The same shape idea as `names`; one column per row |
| Romanization mark | not stored. A `taigi` alias with no Han character is a romanization | One rule, no extra field to keep in sync |
| Missing names and AI | a missing Taigi name does NOT count as missing in the first version; `suggest_names` stays EN and TW | Every existing row would show as missing a Taigi name |
| Old web bundles | a `names` write from a client level below 2 keeps the stored `taigi` name | An old bundle does not know `taigi`, so its full-map save would delete the Taigi name |
| Existing households | no automatic fill (owner, Q3) | A household's names are its own |
| Alias and Create | an exact alias match hides Create (owner, Q4) | 豆奶 must not create a second soy milk |
| Soy Milk | 豆奶 is the Taigi name (owner, Q5) | The MOE Taiwanese dictionary gives 豆奶 for 豆漿 |
| Romanization system | Tâi-lô only in the template (owner, Q6) | The MOE standard |
| Taiwanese Mandarin key (new, waiting) | rename `tw` to `huayu`, before Taigi; or keep `tw` and change only the labels | Section 16 of the design |

## Sources checked

- `g0v/moedict-data` README: the Mandarin dictionary text is © 教育部, CC BY-ND 3.0 TW.
- `g0v/moedict-data-twblg` README: the Taiwanese dictionary text is © 教育部, CC BY-ND
  3.0 TW. Its Mandarin comparison table (華語對照表) is NOT under that license.
- `g0v/moedict-webkit` README: the site code is CC0.

No dictionary file was downloaded. Only the README pages were read.
