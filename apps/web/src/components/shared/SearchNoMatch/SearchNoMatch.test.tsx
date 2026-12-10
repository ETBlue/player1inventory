import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import i18n from '@/i18n'
import { SearchNoMatch } from './SearchNoMatch'

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('SearchNoMatch', () => {
  it('user sees the query trimmed, in quotes', () => {
    render(
      <SearchNoMatch
        query="  pizza "
        searchLabel="Search items..."
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText('Nothing matches “pizza”')).toBeInTheDocument()
  })

  it('user can clear the search, and the focus goes back to the search field', async () => {
    // Given a search field (named by its label) and the message
    const onClear = vi.fn()
    render(
      <>
        <input aria-label="Search items..." defaultValue="pizza" />
        <SearchNoMatch
          query="pizza"
          searchLabel="Search items..."
          onClear={onClear}
        />
      </>,
    )

    // When the user presses Clear the search
    await userEvent.click(
      screen.getByRole('button', { name: 'Clear the search' }),
    )

    // Then the page clears its search, and the focus is in the field
    expect(onClear).toHaveBeenCalledTimes(1)
    expect(
      screen.getByRole('textbox', { name: 'Search items...' }),
    ).toHaveFocus()
  })

  it('user sees the message in TW', async () => {
    await i18n.changeLanguage('tw')
    render(
      <SearchNoMatch
        query="披薩"
        searchLabel="搜尋品項..."
        onClear={vi.fn()}
      />,
    )
    expect(screen.getByText('沒有符合「披薩」的結果')).toBeInTheDocument()
    expect(
      screen.getByRole('button', { name: '清除搜尋條件' }),
    ).toBeInTheDocument()
  })
})
