import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './UnitSuggestions.stories'

const { EnglishPiece, TaiwaneseBottle, TaiwaneseCanOrJar, Picked, ReadOnly } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

// Each list story is mounted with Testing Library (so its cleanup unmounts
// it, popover portal included), then its `play` types in the field.
describe('UnitSuggestions stories smoke tests', () => {
  it('EnglishPiece lists 20 "piece" rows', async () => {
    const { container } = render(<EnglishPiece />)
    await EnglishPiece.play?.({ canvasElement: container } as never)
    expect(await screen.findAllByRole('option')).toHaveLength(20)
    expect(
      screen.getByRole('option', { name: 'piece · 顆' }),
    ).toBeInTheDocument()
  })

  it('TaiwaneseBottle lists "瓶 · bottle"', async () => {
    // A composed story gets no `globals.locale`, so set the language here
    await i18n.changeLanguage('tw')
    const { container } = render(<TaiwaneseBottle />)
    await TaiwaneseBottle.play?.({ canvasElement: container } as never)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['瓶 · bottle'])
  })

  it('TaiwaneseCanOrJar lists "罐 · can" and "罐 · jar"', async () => {
    await i18n.changeLanguage('tw')
    const { container } = render(<TaiwaneseCanOrJar />)
    await TaiwaneseCanOrJar.play?.({ canvasElement: container } as never)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['罐 · can', '罐 · jar'])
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
