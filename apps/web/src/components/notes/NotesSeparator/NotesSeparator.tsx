/**
 * The line between the notes and the descriptions, in the notes panel and on
 * a vendor's Notes tab (design guide `patterns/notes.mdx`, *The notes panel*).
 *
 * Full width: it undoes a side padding of 4 (`-mx-4`), so the parent must have
 * `px-4` or `p-4`. A design token colour, the same line as the link separator
 * (#620). Hidden from screen readers: the headings say what each part is.
 */
export function NotesSeparator() {
  return (
    <div
      aria-hidden="true"
      className="-mx-4 h-px bg-accessory-default"
      data-notes-separator
    />
  )
}
