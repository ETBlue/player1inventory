import { expect } from 'vitest'

/**
 * The top bar rule (design guide › Button, *Top bar actions on a phone*;
 * docs/features/items/2026-12-05-bulk-select-all-checkbox-design.md):
 * below `lg` an action button in a top bar is an icon with an accessible
 * name; from `lg` up it shows the text too. jsdom loads no CSS, so this
 * checks the classes that make it so: the icon size (`h-8 w-8`), the wide
 * size from `lg` (`lg:w-auto`), an icon, and the text in a
 * `hidden lg:inline` span. The caller finds the button by its name, so the
 * name is checked too.
 */
export function expectTopBarIconButton(button: HTMLElement, label: string) {
  expect(button).toHaveAccessibleName(label)
  expect(button).toHaveClass('h-8', 'w-8', 'lg:w-auto')
  expect(button.querySelector('svg')).not.toBeNull()
  const text = button.querySelector('span.hidden')
  expect(text).toHaveClass('lg:inline')
  expect(text).toHaveTextContent(label)
}
