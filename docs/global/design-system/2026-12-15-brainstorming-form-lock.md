# Brainstorming: lock the form while a save runs

Date: 2026-12-15. Branch: `feature/form-lock`.
Design: [form lock design](2026-12-15-form-lock-design.md).
Plan: [form lock plan](2026-12-15-form-lock-plan.md).

## The owner's rule

The owner wrote, word for word (2026-12-15):

> when user saves and when waiting for response, lock the form inputs. add this to design
> guide and apply to all forms

## Why it came up

Today most forms stay editable while a save runs. In some forms, text typed during the
save is lost or marked as saved when it was not:

- the item Info tab (`ItemForm`): the "saved" baseline takes the values at the END of
  the save, so text typed during the save counts as saved;
- the shelf Info tab: the field is set back to the names that were sent;
- the location page: the drafts are cleared after the save;
- the household name card: the form remounts when the name changed;
- the note editor: the editor closes after the save.

The cart description editor (#657) handled it in its own way: it kept the fields
editable and compared the draft after the save. That works, but only there.

## Questions and answers

### Q1. How does a locked text field look?

Options shown to the owner:

| Option | What the person sees | Problem |
|---|---|---|
| A. Fully disabled | the field is greyed out and cannot get focus | the focus is lost: the browser moves it to the page body. After a refused save the person must click back into the field |
| B. Read-only, dimmed | the field cannot change, looks dimmed, and the cursor stays where it was | a read-only field still gets focus and can be selected and copied. That is fine |

**Owner chose B, "Read-only, dimmed".**

- Text fields cannot change and look dimmed. The cursor stays where it was.
- Buttons, switches, menus and checkboxes are disabled.
- A screen reader says "read only" for a text field.

Rejected: A, fully disabled, because the focus is lost.

### Q2. The whole design

The owner answered "yes" to this design:

| Topic | Decision |
|---|---|
| Start and end | The lock starts when Save is pressed and ends when the server answers |
| While it runs | Text fields read-only and dimmed, the cursor kept. Buttons, switches, menus and checkboxes disabled. Save shows its spinner. Cancel, Close and Escape do nothing |
| A good save | A dialog closes. A page shows the saved values and unlocks |
| A refused save | The form unlocks, the text stays, and the error toast shows. The person can fix the text and press Save again |
| Local mode | The same rule. The lock is just short |
| How it is built | ONE shared lock that a form turns on, not 26 separate fixes. The shared fields (text input, textarea, switch, select, checkbox, button) read the lock and lock themselves |
| Why React context | A context reaches the Save buttons that are rendered in a portal (the top bar Save, a dialog footer slot). A `<fieldset disabled>` does not reach them |
| When it starts | On the press itself, not on `mutation.isPending`. That flag turns on one task late: see [bug: Save looks done before it starts](../bugs/2026-12-07-bug-save-looks-done-before-it-starts.md) |
| Cart description | `CartDescriptionEditor` drops its "compare after save" code and uses the lock |
| Notes | `NoteEditor` gets the lock |
| Release | One PR into `develop`. Focused `pnpm gate`, plus the E2E spec files of the changed forms by path, plus `a11y.spec.ts`. No full gate (owner rule: the full gate is only for a PR into `main`) |
| Scope | All 36 forms, also the 8 that already lock. They move to the shared lock, so all forms behave the same |

### Q3. Questions after the first design draft (2026-12-15)

| Question | Answer |
|---|---|
| The Edit tag type dialog does not close after a good save. Close it? | Owner: yes, close it after a good save, like every other dialog |
| Lock only the form, or also the sidebar, Back and the page tabs? | Owner: the form only. The sidebar, Back and the page tabs still work |
| Lists that save on each press with no Save button (settings Items tabs, shelf Filters page, Pantry steppers)? | Owner: out of scope. Only forms with a Save button lock |
| How does "dimmed" look? | Main session (not the owner): the read-only text must still pass WCAG AA contrast, because axe checks read-only fields. Do not dim the text with opacity. Dim the field's surface or border with an existing design token. No new colour and no customised colour. The design picks `bg-background-base` and `border-accessory-muted` |

## Final decision

Build one shared form lock (React context), turned on by the form at the press of
Save and turned off when the save settles. The shared UI parts read it. Write the rule
in the design guide (*Patterns › Forms › While a save runs*) and apply it to every form
in one PR.

## Rationale

- One shared lock means one rule to test, and a new form gets it for free.
- Read-only keeps the focus and the cursor, so a refused save is easy to fix.
- Starting on the press closes the gap where Save looked done but was not.
