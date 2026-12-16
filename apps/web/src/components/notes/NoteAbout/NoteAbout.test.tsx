import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { NoteAbout } from './NoteAbout'

const LONG =
  'The shelf above the sink.\nHeavy jars on the left.\nLight boxes on the right.\nWipe it on Sundays.'

// jsdom has no layout, so every element measures 0. The fold is measured
// (`scrollHeight > clientHeight`), so these tests set the two values.
function measureAs(scrollHeight: number, clientHeight: number) {
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(
    scrollHeight,
  )
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(
    clientHeight,
  )
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('NoteAbout', () => {
  it('renders nothing with no description and no links', () => {
    const { container } = render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Costco', description: '  ', links: [] }}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing with no about block at all', () => {
    const { container } = render(<NoteAbout kind="vendor" about={undefined} />)
    expect(container).toBeEmptyDOMElement()
  })

  it('user sees a long description folded at 3 lines, and can open and close it', async () => {
    // Given a description longer than 3 lines
    measureAs(120, 60)
    render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Top shelf', description: LONG }}
      />,
    )

    // Then it is folded, with Show more
    const text = screen.getByText(/The shelf above the sink/)
    expect(text).toHaveClass('line-clamp-3')
    const more = screen.getByRole('button', { name: 'Show more' })
    expect(more).toHaveAttribute('aria-expanded', 'false')
    expect(more).toHaveAttribute('aria-controls', text.id)

    // When the user opens it
    const user = userEvent.setup()
    await user.click(more)

    // Then the whole text shows, and the button says Show less
    expect(text).not.toHaveClass('line-clamp-3')
    const less = screen.getByRole('button', { name: 'Show less' })
    expect(less).toHaveAttribute('aria-expanded', 'true')

    // When the user closes it again, it is folded
    await user.click(less)
    expect(text).toHaveClass('line-clamp-3')
  })

  it('user sees the whole long description with no Show more when it is not folded', () => {
    // Given a description longer than 3 lines, shown with fold off (Settings)
    measureAs(120, 60)
    render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Top shelf', description: LONG }}
        fold={false}
      />,
    )

    // Then the whole text shows, not clamped, and there is no button
    const text = screen.getByText(/The shelf above the sink/)
    expect(text).not.toHaveClass('line-clamp-3')
    expect(text).toHaveTextContent('Wipe it on Sundays.')
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Show less' })).toBeNull()
  })

  it('a short description has no Show more button', () => {
    measureAs(40, 40)
    render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Costco', description: 'Bring the card.' }}
      />,
    )
    expect(screen.getByText('Bring the card.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('a 1-line description that the browser measures 1 px too tall has no Show more', () => {
    // Given Safari at a page zoom of 110 %: one line measures
    // scrollHeight 20 and clientHeight 19 (a rounding difference, not a
    // hidden line)
    measureAs(20, 19)
    render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Costco', description: 'Bring the card.' }}
      />,
    )

    // Then there is no Show more
    expect(screen.getByText('Bring the card.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('counts a text as longer only when more than half a line is hidden', () => {
    // Given a line height of 20 px
    const real = window.getComputedStyle
    vi.spyOn(window, 'getComputedStyle').mockImplementation((el) => {
      const style = real(el)
      return new Proxy(style, {
        get: (target, key) =>
          key === 'lineHeight' ? '20px' : Reflect.get(target, key),
      })
    })

    // When 10 px is hidden (half a line): no Show more
    measureAs(70, 60)
    const { unmount } = render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Costco', description: 'Bring the card.' }}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Show more' })).toBeNull()
    unmount()

    // When 11 px is hidden: Show more
    measureAs(71, 60)
    render(
      <NoteAbout
        kind="vendor"
        about={{ placeName: 'Top shelf', description: LONG }}
      />,
    )
    expect(
      screen.getByRole('button', { name: 'Show more' }),
    ).toBeInTheDocument()
  })

  it('shows a heading that names the place, and keeps the line breaks', () => {
    render(
      <NoteAbout
        kind="shelf"
        about={{ placeName: 'Top shelf', description: LONG }}
      />,
    )
    const heading = screen.getByRole('heading', { name: 'About Top shelf' })
    // A shelf name is capitalized, as everywhere (Name Display Convention)
    expect(heading.querySelector('.capitalize')).toHaveTextContent('Top shelf')
    expect(screen.getByText(/The shelf above the sink/)).toHaveClass(
      'whitespace-pre-wrap',
    )
  })

  it('shows the whole heading when the block has one, and names the links by the place', () => {
    // Given a cart block: its heading is its own sentence
    render(
      <NoteAbout
        kind="vendor"
        about={{
          placeName: 'Costco at Home',
          heading: 'The branch of Costco',
          links: [{ url: 'https://maps.example.com/', kind: 'website' }],
        }}
      />,
    )
    expect(
      screen.getByRole('region', { name: 'The branch of Costco' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('list', { name: 'Links of Costco at Home' }),
    ).toBeInTheDocument()
  })

  it('links with no description show the heading and the links, and no text', () => {
    render(
      <NoteAbout
        kind="vendor"
        about={{
          placeName: 'Costco',
          links: [{ url: 'https://www.costco.com.tw/', kind: 'online-shop' }],
        }}
      />,
    )
    expect(
      screen.getByRole('list', { name: 'Links of Costco' }),
    ).toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'About Costco' }),
    ).toBeInTheDocument()
    // A vendor name is shown as stored
    expect(
      screen
        .getByRole('heading', { name: 'About Costco' })
        .querySelector('.capitalize'),
    ).toBeNull()
    expect(document.querySelector('[data-note-description]')).toBeNull()
  })
})
