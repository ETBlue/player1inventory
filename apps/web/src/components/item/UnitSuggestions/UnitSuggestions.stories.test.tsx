import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './UnitSuggestions.stories'

const { EnglishPiece, TaiwaneseBottle, Picked, ReadOnly } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
  // `.run()` mounts outside Testing Library, so its cleanup misses it
  document.body.innerHTML = ''
})

// `.run()` mounts the story and runs its `play`, which types in the field.
describe('UnitSuggestions stories smoke tests', () => {
  it('EnglishPiece lists 14 "piece" rows', async () => {
    await EnglishPiece.run()
    expect(await screen.findAllByRole('option')).toHaveLength(14)
    expect(
      screen.getByRole('option', { name: 'piece · 顆' }),
    ).toBeInTheDocument()
  })

  it('TaiwaneseBottle lists "瓶 · bottle"', async () => {
    // A composed story gets no `globals.locale`, so set the language here
    await i18n.changeLanguage('tw')
    await TaiwaneseBottle.run()
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['瓶 · bottle'])
  })

  it('Picked shows the EN unit and the TW unit in the fold summary', () => {
    render(<Picked />)
    expect(screen.getByRole('combobox')).toHaveValue('piece')
    expect(screen.getByText('顆')).toBeInTheDocument()
  })

  it('ReadOnly is a plain read-only text field', () => {
    render(<ReadOnly />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Package Unit')).toHaveAttribute('readonly')
  })
})
