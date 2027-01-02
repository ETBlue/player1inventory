import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import * as stories from './TemplateSuggestions.stories'

const { ItemMilk, TaiwaneseTag, VendorSameName, ReadOnly } =
  composeStories(stories)

afterEach(async () => {
  await i18n.changeLanguage('en')
})

// Each list story is mounted with Testing Library (so its cleanup unmounts
// it, popover portal included), then its `play` types in the field.
describe('TemplateSuggestions stories smoke tests', () => {
  it('ItemMilk lists "Milk · 牛奶" and no tag or vendor', async () => {
    const { container } = render(<ItemMilk />)
    await ItemMilk.play?.({ canvasElement: container } as never)
    expect(
      await screen.findByRole('option', { name: 'Milk · 牛奶' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Picked: nothing')).toBeInTheDocument()
  })

  it('TaiwaneseTag lists the TW name first', async () => {
    // A composed story gets no `globals.locale`, so set the language here
    await i18n.changeLanguage('tw')
    const { container } = render(<TaiwaneseTag />)
    await TaiwaneseTag.play?.({ canvasElement: container } as never)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toContain('冷凍 · Frozen')
  })

  it('VendorSameName shows "LOPIA" once', async () => {
    const { container } = render(<VendorSameName />)
    await VendorSameName.play?.({ canvasElement: container } as never)
    const options = await screen.findAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['LOPIA'])
  })

  it('ReadOnly is a plain read-only text field', () => {
    render(<ReadOnly />)
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveAttribute(
      'readonly',
    )
  })
})
