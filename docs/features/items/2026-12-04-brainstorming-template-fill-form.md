# Brainstorming: a template fills the form

Date: 2026-12-03 and 2026-12-04. Design:
[`2026-12-04-template-fill-form-design.md`](2026-12-04-template-fill-form-design.md).

## The starting point

Catalog names PR 6 (#473, deployed in release #476) built template suggestions. A pick
opened `ApplyTemplateDialog`: one row per value, "current → template", each with a checkbox.
Missing tags opened a second dialog, `CreateTemplateTagsDialog`.

The owner used it and asked for a change. On item creation, the "use template" dialog should:

1. group content like the item page: item info, stock settings, tags;
2. not render "empty →" on every field;
3. let the person edit values like on the item page, instead of checkboxes;
4. say when a tag will be newly created.

Then:

5. on an existing item's Info tab and the other template forms, show old values as
   description text under the inputs, not "before → after".

## Questions and answers

| # | Question | Owner's answer |
|---|---|---|
| B1 | Where do the editable template values appear on item creation: in a better dialog, or in Add Item? | In Add Item itself (`NewItemDialog`). No second dialog |
| B2 | Does Add Item show the sections when no template is picked? | Always: Item info, Stock Settings, Tags. Empty unless a template fills them |
| B3 | How are tags edited in Add Item? | Like the item Tags tab: per tag type, toggle badges. Template tags start selected. A template tag the household lacks shows as a selected badge marked "new" under its type. A new type shows as a new heading |
| B4 | Keep the second dialog "Create tags from the template?" | No. A note in the Tags section names the tags, parent tags and tag types that Create will add. Turning a new badge off means it is not created |
| B5 | A template is picked after the person changed fields. What happens? | The template sets every field it has. It turns on its tags. Tags the person turned on stay on |
| B6 | Which item info fields does Add Item show? | Name only, with the Other languages fold. The fold opens after a pick, so both names show |
| B7 | The item Info tab and the name-only forms (tag, tag type, vendor; create and edit)? | No dialog anywhere. A pick fills the form fields directly (unsaved until Save, as today). Under each changed field a muted line shows the old value, for example "Was: bottle · 瓶". `ApplyTemplateDialog`, `ApplyItemTemplateDialog` and `CreateTemplateTagsDialog` are deleted |
| B8 | (Owner, relayed by the main session) The owner asked for no repeated "empty". | The "Was" line shows only when the old value was NOT empty. An empty old value shows no line |

## Final decision

A template pick fills the form. There is no apply dialog and no tag create dialog. Add Item
grows three sections (Item info, Stock Settings, Tags). Tags the household lacks show as
"new" badges with a note, and are created with the item when the person presses Create. Edit
forms show "Was: …" under each field the template changed, only when the old value was not
empty.

The design adds decisions T1 to T22. The most important ones came from checking B8 against
the code:

- **T1:** in an edit form the "old value" is the SAVED value, because the person types into
  the same name field to search.
- **T2 and T3:** in a create form there is no "Was" line under the name (its text is the
  search) and the create defaults (Amount per Consume 1, packages) count as empty. Without
  these two, B8 alone would show "Was: mil" and "Was: 1 pack" on every pick in Add Item.
- **T16:** a failed tag create stops before the item is created, and a retry does not create
  a tag twice.

## Rationale

- **No checkboxes.** The owner found the row list slow to read and harder to use than the
  item page itself. The fields ARE the choice: the person edits what they do not want.
- **The old value under the field.** "before → after" puts two values on one line and
  repeats "empty" for a new item. A line under the field shows only what would be lost.
- **"new" badges, not a second dialog.** The person sees the new tags where they will live
  (under their type), and can turn one off before anything is written.
- **One PR.** Two PRs would leave two rules for one pick between them, and the old pure rule
  and i18n keys would have to serve both.

## Owner answers to the open questions (2026-12-04)

The owner approved the design on 2026-12-04 and took every recommended answer. They are
decisions B9 to B13 in the design.

| # | Question | Owner's answer |
|---|---|---|
| B9 | A tag create fails half way: stop before the item, or create it anyway? | Stop before creating the item. A retry creates only what is still missing |
| B10 | After a second pick, do the first template's tags stay on? | Yes |
| B11 | Do `AddNameDialog`, `NewVendorDialog` and Add Tag open the name fold after a pick? | Yes |
| B12 | Does Add Item show Expiration? | No |
| B13 | Does Add Item offer "New Tag" under each tag type? | No |

## Found while planning (2026-12-04)

Reading the code for the plan added T23 to T27 to the design (each says why there). One of
them needs the owner: T23, the name map kept after a pick in a create dialog. It is the
design's new open question 1, with the recommended answer "keep".
