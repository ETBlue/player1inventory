import { expect, type Locator, type Page } from '@playwright/test'
import { SEVERAL_ROUND_TRIPS_MS } from '../helpers/timeouts'
import { withSteps } from './step'

// The notes button and panel of a location page (notes plan PR 7).
// apps/web/src/components/notes/: NotesButton (aria-label "Notes",
// "Notes, new", "Notes, empty", "Notes for {name}"; `data-note-state` is
// `empty` or `filled`), NotesPanel (a region named "Notes" or
// "Notes for {name}"), NoteCard (an <article> named by its h3 heading),
// NoteEditor (a <textarea> labelled "Add a note" / "Edit note", the label
// for screen readers only). The panel has no heading row and no close
// button: the notes button toggles it, and Escape closes it.
export class NotesPanel {
  constructor(readonly page: Page) {
    withSteps(this)
  }

  /** The page's notes button (the location note's button), new, empty or not. */
  button(): Locator {
    // NotesButton.tsx: aria-label notes.button / notes.buttonNew / notes.buttonEmpty,
    // plus locationWarnings.attention with the warning dot
    return this.page.getByRole('button', {
      name: /^Notes(, new|, empty)?(, needs attention)?$/,
    })
  }

  /** A recipe card's notes button: "Notes for {name}". */
  recipeButton(name: string): Locator {
    return this.page.getByRole('button', {
      name: new RegExp(
        `^Notes for ${name}(, new|, empty)?(, needs attention)?$`,
      ),
    })
  }

  /** The open panel. */
  region(name = 'Notes'): Locator {
    // NotesPanel.tsx: <section aria-labelledby={heading}>
    return this.page.getByRole('region', { name, exact: true })
  }

  async open(button: Locator = this.button()): Promise<Locator> {
    await button.click()
    const name = (await button.getAttribute('aria-label')) ?? 'Notes'
    const region = this.region(
      name.startsWith('Notes for ')
        ? name.replace(/, (new|empty)$/, '')
        : 'Notes',
    )
    await expect(region).toBeVisible()
    return region
  }

  /** The card of one note in an open panel, by its heading. */
  card(region: Locator, heading: string): Locator {
    // NoteCard.tsx: <article aria-labelledby={h3}>
    return region.getByRole('article', { name: heading })
  }

  /**
   * The description block of one place, after the notes (notes descriptions
   * PR B, owner order 2026-12-12). NoteAbout.tsx: <section
   * aria-labelledby={h3}>, the heading "About {name}" (notes.about.heading).
   */
  about(region: Locator, name: string): Locator {
    return region.getByRole('region', {
      name: new RegExp(`^About ${name}$`, 'i'),
    })
  }

  /**
   * Every heading and the separator of an open panel (or a Notes tab), in the
   * order they show: a heading's text, or "---" for the separator
   * (NotesSeparator.tsx, `data-notes-separator`).
   */
  async order(region: Locator): Promise<string[]> {
    return region
      .locator('h3, [data-notes-separator]')
      .evaluateAll((els) =>
        els.map((el) => (el.tagName === 'H3' ? (el.textContent ?? '') : '---')),
      )
  }

  /** Write (add or replace) the note under `heading`, and wait for it. */
  async write(region: Locator, heading: string, text: string) {
    const card = this.card(region, heading)
    // NoteCard.tsx: "Add a note" when the card has no note, "Edit note" when
    // it has one. Wait for one of the two first: `isVisible()` alone answers
    // at once, so on a slow network it read "no Add" while the card was still
    // loading, then waited for an "Edit note" that never came.
    const add = card.getByRole('button', { name: 'Add a note' })
    const edit = card.getByRole('button', { name: 'Edit note' })
    await expect(add.or(edit).first()).toBeVisible({
      timeout: SEVERAL_ROUND_TRIPS_MS,
    })
    if (await add.isVisible()) await add.click()
    else await edit.click()
    const field = card.getByRole('textbox')
    await field.fill(text)
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(field).toBeHidden()
    await expect(card.getByText(text)).toBeVisible()
  }

  /** The button that opened `region` (it names the region in `aria-controls`). */
  async toggleFor(region: Locator): Promise<Locator> {
    // NotesButton.tsx: aria-controls={panel id} while the panel is open
    const id = await region.getAttribute('id')
    if (!id) throw new Error('the notes panel has no id')
    return this.page.locator(`button[aria-controls="${id}"]`)
  }

  /**
   * Close the panel the way a person does: press the notes button again.
   * The panel has no close button since the follow-ups after #570.
   */
  async close(region: Locator) {
    const button = await this.toggleFor(region)
    // The button names the panel in aria-controls only while it is open, so
    // find it again by its name afterwards ("Notes" or "Notes for Curry")
    const label = ((await button.getAttribute('aria-label')) ?? '').replace(
      /, new$/,
      '',
    )
    await button.click()
    await expect(region).toBeHidden()
    await expect(
      this.page.getByRole('button', {
        name: new RegExp(`^${label}(, new)?$`),
      }),
    ).toHaveAttribute('aria-expanded', 'false')
  }
}
