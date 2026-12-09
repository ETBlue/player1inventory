/**
 * Make everything that comes AFTER `el` in the document inert, up to
 * `boundary` (not included): at each level from `el` up to the boundary,
 * every later sibling gets the `inert` attribute. What comes before `el`
 * (the top bar with the button that opened it) stays usable.
 *
 * Used by the top bar notes panel (`NotesPanel`, placement `overlay`): it lies
 * over the page, so the page under it must not take a click, a Tab or a
 * screen reader's cursor. Returns a function that removes exactly the
 * attributes it added (an element that was inert already stays inert).
 */
export function inertAfter(el: Element, boundary: Element | null): () => void {
  const added: Element[] = []
  let node: Element | null = el
  while (node && node !== boundary && node.parentElement) {
    let sibling = node.nextElementSibling
    while (sibling) {
      if (!sibling.hasAttribute('inert')) {
        sibling.setAttribute('inert', '')
        added.push(sibling)
      }
      sibling = sibling.nextElementSibling
    }
    node = node.parentElement
  }
  return () => {
    for (const e of added) e.removeAttribute('inert')
  }
}
