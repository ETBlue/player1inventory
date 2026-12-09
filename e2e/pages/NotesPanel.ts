import { expect, type Locator, type Page } from '@playwright/test'

// The notes button and panel of a location page (notes plan PR 7).
// apps/web/src/components/notes/: NotesButton (aria-label "Notes",
// "Notes, new", "Notes for {name}"), NotesPanel (a region named "Notes" or
// "Notes for {name}"), NoteCard (an <article> named by its h3 heading),
// NoteEditor (a <textarea> labelled "Add a note" / "Edit note").
export class NotesPanel {
  constructor(readonly page: Page) {}

  /** The page's notes button (the location note's button), new or not. */
  button(): Locator {
    // NotesButton.tsx: aria-label notes.button / notes.buttonNew
    return this.page.getByRole('button', { name: /^Notes(, new)?$/ })
  }

  /** A recipe card's notes button: "Notes for {name}". */
  recipeButton(name: string): Locator {
    return this.page.getByRole('button', {
      name: new RegExp(`^Notes for ${name}(, new)?$`),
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
      name.startsWith('Notes for ') ? name.replace(/, new$/, '') : 'Notes',
    )
    await expect(region).toBeVisible()
    return region
  }

  /** The card of one note in an open panel, by its heading. */
  card(region: Locator, heading: string): Locator {
    // NoteCard.tsx: <article aria-labelledby={h3}>
    return region.getByRole('article', { name: heading })
  }

  /** Write (add or replace) the note under `heading`, and wait for it. */
  async write(region: Locator, heading: string, text: string) {
    const card = this.card(region, heading)
    const add = card.getByRole('button', { name: 'Add a note' })
    if (await add.isVisible()) await add.click()
    else await card.getByRole('button', { name: 'Edit note' }).click()
    const field = card.getByRole('textbox')
    await field.fill(text)
    await card.getByRole('button', { name: 'Save' }).click()
    await expect(field).toBeHidden()
    await expect(card.getByText(text)).toBeVisible()
  }

  async close(region: Locator) {
    await region.getByRole('button', { name: 'Close notes' }).click()
    await expect(region).toBeHidden()
  }
}
