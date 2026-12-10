import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { LanguageCard } from '.'

vi.mock('@/hooks/useLanguage', () => ({
  useLanguage: vi.fn(() => ({
    preference: 'auto',
    language: 'en',
    setPreference: vi.fn(),
  })),
}))

const { useLanguage } = await import('@/hooks/useLanguage')

describe('LanguageCard', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('user can see the language control card', () => {
    // Given the language card
    render(<LanguageCard />)

    // Then the label is shown
    expect(screen.getByText('Language')).toBeInTheDocument()
  })

  it('user can see auto-detected description when preference is auto', () => {
    // Given auto preference detecting English
    vi.mocked(useLanguage).mockReturnValue({
      preference: 'auto',
      language: 'en',
      setPreference: vi.fn(),
    })

    // When the card is rendered
    render(<LanguageCard />)

    // Then auto-detected description is shown
    expect(screen.getByText(/Auto-detected:/i)).toBeInTheDocument()
  })

  it('user can see generic description when preference is explicit', () => {
    // Given explicit English preference
    vi.mocked(useLanguage).mockReturnValue({
      preference: 'en',
      language: 'en',
      setPreference: vi.fn(),
    })

    // When the card is rendered
    render(<LanguageCard />)

    // Then the generic description is shown
    expect(
      screen.getByText('Choose your preferred language'),
    ).toBeInTheDocument()
  })

  it('user sees the languages as buttons, each named in its own language', () => {
    // Given an English app with explicit English preference
    vi.mocked(useLanguage).mockReturnValue({
      preference: 'en',
      language: 'en',
      setPreference: vi.fn(),
    })

    // When the card is rendered
    render(<LanguageCard />)

    // Then one group named Language holds Auto, English and 正體中文
    const group = screen.getByRole('group', { name: 'Language' })
    expect(
      within(group)
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['Auto', 'English', '正體中文'])
    // And there is no select any more
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it.each([
    ['auto', 'Auto'],
    ['en', 'English'],
    ['tw', '正體中文'],
  ] as const)('user sees the %s preference marked as selected', (preference, label) => {
    // Given the stored preference
    vi.mocked(useLanguage).mockReturnValue({
      preference,
      language: 'en',
      setPreference: vi.fn(),
    })

    // When the card is rendered
    render(<LanguageCard />)

    // Then only that button is pressed
    for (const button of screen.getAllByRole('button')) {
      expect(button).toHaveAttribute(
        'aria-pressed',
        button.textContent === label ? 'true' : 'false',
      )
    }
  })

  it('user can choose a language with one press', async () => {
    // Given the auto preference
    const setPreference = vi.fn()
    vi.mocked(useLanguage).mockReturnValue({
      preference: 'auto',
      language: 'en',
      setPreference,
    })
    render(<LanguageCard />)

    // When the user presses 正體中文
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: '正體中文' }))

    // Then the preference is set to tw
    expect(setPreference).toHaveBeenCalledTimes(1)
    expect(setPreference).toHaveBeenCalledWith('tw')
  })
})
