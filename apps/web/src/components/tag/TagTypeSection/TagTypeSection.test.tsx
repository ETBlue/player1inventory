// The tag badges of one tag type (template fill form, plan task F.3).
// Moved from the item Tags tab, which must behave exactly as before. The
// "new" rows and the new tag type heading are for Add Item (task F.10).
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { useTagsWithDepth } from '@/hooks/useTags'
import { type Tag, TagColor } from '@/types'
import {
  mergePlannedRows,
  type TagBadgeRow,
  TagTypeBadges,
  type TagTypeBadgesProps,
  TagTypeSection,
} from './TagTypeSection'

vi.mock('@/hooks/useTags', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/hooks/useTags')>()),
  useTagsWithDepth: vi.fn(),
}))

const DIET = { id: 'type-diet', names: { en: 'Diet' }, color: TagColor.green }

function tag(
  id: string,
  en: string,
  depth: number,
  parentId?: string,
): Tag & { depth: number } {
  return {
    id,
    name: en,
    names: { en },
    typeId: DIET.id,
    ...(parentId ? { parentId } : {}),
    depth,
  }
}

// Plant > Vegan, then Meat: a planned child of Plant must land between
// Vegan and Meat, not at the end
const STORED = [
  tag('plant', 'Plant', 0),
  tag('vegan', 'Vegan', 1, 'plant'),
  tag('meat', 'Meat', 0),
]

function renderBadges(overrides: Partial<TagTypeBadgesProps> = {}) {
  const props: TagTypeBadgesProps = {
    heading: { names: { en: 'Diet' }, color: TagColor.green },
    rows: [
      { id: 'plant', names: { en: 'Plant' }, depth: 0 },
      { id: 'vegan', names: { en: 'Vegan' }, depth: 1 },
    ],
    shownIds: [],
    onToggle: vi.fn(),
    ...overrides,
  }
  render(<TagTypeBadges {...props} />)
  return props
}

beforeEach(() => {
  vi.mocked(useTagsWithDepth).mockReturnValue({
    data: STORED,
    isLoading: false,
    isError: false,
  })
})

describe('TagTypeBadges', () => {
  it('user can toggle a tag badge', async () => {
    // Given the badges
    const user = userEvent.setup()
    const props = renderBadges({ shownIds: ['vegan'] })
    const plant = screen.getByRole('button', { name: 'Plant' })
    expect(plant).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', { name: 'Vegan' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )

    // When the user clicks a badge, then presses Enter and Space on it
    await user.click(plant)
    plant.focus()
    await user.keyboard('{Enter}')
    await user.keyboard(' ')

    // Then each press toggles that tag
    expect(props.onToggle).toHaveBeenCalledTimes(3)
    expect(props.onToggle).toHaveBeenNthCalledWith(1, 'plant')
    expect(props.onToggle).toHaveBeenNthCalledWith(3, 'plant')
  })

  it('user cannot press a badge while the form around it saves', async () => {
    // Given the badges inside a form whose save never settles
    const user = userEvent.setup()
    const onToggle = vi.fn()
    function Form() {
      const lock = useFormLock()
      return (
        <FormLockProvider lock={lock}>
          <button
            type="button"
            onClick={() => void lock.run(() => new Promise(() => {}))}
          >
            Save
          </button>
          <TagTypeBadges
            heading={{ names: { en: 'Diet' }, color: TagColor.green }}
            rows={[{ id: 'plant', names: { en: 'Plant' }, depth: 0 }]}
            shownIds={[]}
            onToggle={onToggle}
          />
        </FormLockProvider>
      )
    }
    render(<Form />)

    // When the user saves, then presses the badge by click and by Enter
    await user.click(screen.getByRole('button', { name: 'Save' }))
    const plant = screen.getByRole('button', { name: 'Plant' })
    await user.click(plant)
    plant.focus()
    await user.keyboard('{Enter}')

    // Then the badge is aria-disabled and no press reaches the form
    expect(plant).toHaveAttribute('aria-disabled', 'true')
    expect(onToggle).not.toHaveBeenCalled()
  })

  it('a read-only badge is aria-disabled and not in the Tab order', () => {
    renderBadges({ readOnly: true })
    const plant = screen.getByRole('button', { name: 'Plant' })
    expect(plant).toHaveAttribute('aria-disabled', 'true')
    expect(plant).not.toHaveAttribute('tabindex')
  })

  it('a badge is in the Tab order when it can be pressed', () => {
    renderBadges()
    expect(screen.getByRole('button', { name: 'Plant' })).toHaveAttribute(
      'tabindex',
      '0',
    )
  })

  it('a new badge says "new" in its name', () => {
    // Given a planned row
    renderBadges({
      rows: [
        {
          id: 'template:vegetarian',
          names: { en: 'Vegetarian' },
          depth: 0,
          isNew: true,
        },
      ],
    })

    // Then its name ends with the visible mark
    expect(
      screen.getByRole('button', { name: 'Vegetarian new' }),
    ).toBeInTheDocument()
  })

  it('a new badge names the note in aria-describedby', () => {
    // Given a stored row and a planned row, and the note's id
    renderBadges({
      rows: [
        { id: 'plant', names: { en: 'Plant' }, depth: 0 },
        {
          id: 'template:vegetarian',
          names: { en: 'Vegetarian' },
          depth: 0,
          isNew: true,
        },
      ],
      describedBy: 'new-tags-note',
    })

    // Then only the new badge names the note
    expect(
      screen.getByRole('button', { name: 'Vegetarian new' }),
    ).toHaveAttribute('aria-describedby', 'new-tags-note')
    expect(screen.getByRole('button', { name: 'Plant' })).not.toHaveAttribute(
      'aria-describedby',
    )
  })

  it('a new tag type heading shows the mark', () => {
    renderBadges({
      heading: { names: { en: 'Diet' }, color: TagColor.green, isNew: true },
      headingLevel: 3,
    })
    expect(
      screen.getByRole('heading', { level: 3, name: /Diet new/ }),
    ).toBeInTheDocument()
  })

  it('the heading is an h2 by default, with no mark', () => {
    renderBadges()
    expect(
      screen.getByRole('heading', { level: 2, name: 'Diet' }),
    ).toBeInTheDocument()
  })

  it('shows the tag type name in title case, but not the "new" mark', () => {
    renderBadges({
      heading: { names: { en: 'diet' }, color: TagColor.green, isNew: true },
    })
    const heading = screen.getByRole('heading', { level: 2, name: /diet new/ })
    // The heading has no uppercase, so the name needs its own capitalize
    expect(heading).not.toHaveClass('uppercase')
    expect(within(heading).getByText('diet')).toHaveClass('capitalize')
    expect(within(heading).getByText('new')).not.toHaveClass('capitalize')
  })

  it('shows no New Tag button without onAddTag', () => {
    renderBadges()
    expect(
      screen.queryByRole('button', { name: /new tag/i }),
    ).not.toBeInTheDocument()
  })

  it('user can press New Tag when onAddTag is given', async () => {
    const user = userEvent.setup()
    const onAddTag = vi.fn()
    renderBadges({ onAddTag })
    await user.click(screen.getByRole('button', { name: /new tag/i }))
    expect(onAddTag).toHaveBeenCalledTimes(1)
  })
})

describe('TagTypeSection', () => {
  it("draws the type's stored tags and passes the type id to onAddTag", async () => {
    // Given the stored tags of "Diet"
    const user = userEvent.setup()
    const onAddTag = vi.fn()
    render(
      <TagTypeSection
        tagType={DIET}
        shownIds={['meat']}
        onToggle={vi.fn()}
        onAddTag={onAddTag}
      />,
    )

    // Then every stored tag shows, in the hook's order
    const names = screen
      .getAllByRole('button')
      .filter((b) => b.hasAttribute('aria-pressed'))
      .map((b) => b.textContent)
    expect(names).toEqual(['Plant', 'Vegan', 'Meat'])
    expect(vi.mocked(useTagsWithDepth)).toHaveBeenCalledWith(DIET.id)

    // And New Tag names the type
    await user.click(screen.getByRole('button', { name: /new tag/i }))
    expect(onAddTag).toHaveBeenCalledWith(DIET.id)
  })

  it('places a planned row after its parent, one level deeper', () => {
    // Given a planned child of Plant
    render(
      <TagTypeSection
        tagType={DIET}
        plannedRows={[
          { id: 'template:lacto', names: { en: 'Lacto' }, parentId: 'plant' },
        ]}
        shownIds={[]}
        onToggle={vi.fn()}
      />,
    )

    // Then it comes after Plant's subtree and before Meat
    const names = screen.getAllByRole('button').map((b) => b.textContent)
    expect(names).toEqual(['Plant', 'Vegan', 'Lacto new', 'Meat'])
    // One level deeper than Plant: indented by 16px
    expect(
      screen.getByRole('button', { name: 'Lacto new' }).parentElement,
    ).toHaveStyle({ marginLeft: '16px' })
  })
})

describe('mergePlannedRows', () => {
  const rows: TagBadgeRow[] = STORED.map((t) => ({
    id: t.id,
    names: t.names ?? {},
    depth: t.depth,
  }))

  it('places a planned row whose parent is planned too after that row', () => {
    const merged = mergePlannedRows(rows, [
      // The child is listed first: its parent is placed later
      { id: 'template:b', names: { en: 'B' }, parentId: 'template:a' },
      { id: 'template:a', names: { en: 'A' }, parentId: 'meat' },
    ])
    expect(merged.map((r) => [r.id, r.depth])).toEqual([
      ['plant', 0],
      ['vegan', 1],
      ['meat', 0],
      ['template:a', 1],
      ['template:b', 2],
    ])
    expect(merged.filter((r) => r.isNew).map((r) => r.id)).toEqual([
      'template:a',
      'template:b',
    ])
  })

  it('puts a planned row with no parent at the end, at the top level', () => {
    const merged = mergePlannedRows(rows, [
      { id: 'template:x', names: { en: 'X' } },
    ])
    expect(merged.map((r) => [r.id, r.depth])).toEqual([
      ['plant', 0],
      ['vegan', 1],
      ['meat', 0],
      ['template:x', 0],
    ])
  })

  it('gives back the stored rows unchanged with no planned rows', () => {
    expect(mergePlannedRows(rows, [])).toEqual(rows)
  })
})
