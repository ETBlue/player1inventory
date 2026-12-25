import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { ReferenceInfoForm } from '.'
import * as stories from './ReferenceInfoForm.stories'

const { BuiltInReadOnly, OwnEditable, HouseholdVersionGoodDirection } =
  composeStories(stories)

describe('ReferenceInfoForm stories smoke tests', () => {
  it('BuiltInReadOnly shows the names read only', () => {
    render(<BuiltInReadOnly />)
    expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveAttribute(
      'readonly',
    )
    // And the sources are folded: "2 sources", no address field
    expect(screen.getByRole('button', { name: '2 sources' })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByRole('link')).toBeNull()
    // Each says what it is about, with its page title under it
    expect(screen.getByText('Taiwan nutrition claim rules')).toBeInTheDocument()
    expect(screen.getByText('Composition data (US)')).toBeInTheDocument()
    expect(screen.getByText('USDA FoodData Central')).toBeInTheDocument()
  })

  it('OwnEditable shows the name in an editable field', () => {
    render(<OwnEditable />)
    expect(screen.getByRole('textbox', { name: /^name$/i })).toHaveValue(
      'Low FODMAP',
    )
    expect(
      screen.getByRole('textbox', { name: /^name$/i }),
    ).not.toHaveAttribute('readonly')
  })
})

describe('the good direction choice', () => {
  it('HouseholdVersionGoodDirection offers Lowers and Raises, with Lowers chosen', () => {
    render(<HouseholdVersionGoodDirection />)
    const group = screen.getByRole('group', { name: 'Good direction' })
    expect(group).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Lowers' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: 'Raises' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(screen.queryByRole('button', { name: 'None' })).toBeNull()
  })

  it('a nutrient form has no good direction choice', () => {
    render(<BuiltInReadOnly />)
    expect(screen.queryByText('Good direction')).toBeNull()
  })

  it('user can choose a good direction for an own effect and save it', async () => {
    // Given an own effect with no good direction, Save in a slot
    const slot = document.createElement('div')
    document.body.append(slot)
    const onSave = vi.fn()
    render(
      <ReferenceInfoForm
        idPrefix="effect"
        names={{ en: 'Calm' }}
        description=""
        links={[]}
        goodDirection={null}
        onSave={onSave}
        saveSlot={slot}
      />,
    )
    const user = userEvent.setup()
    expect(screen.getByRole('button', { name: 'None' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeDisabled()

    // When the user chooses Raises and saves
    await user.click(screen.getByRole('button', { name: 'Raises' }))
    expect(save).toBeEnabled()
    await user.click(save)

    // Then the save carries the good direction
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ goodDirection: 'raises' }),
    )
  })
})

describe('ReferenceInfoForm', () => {
  it('user can save a changed name, and an unchanged description is not sent', async () => {
    // Given an own effect in the form, with Save in a slot
    const slot = document.createElement('div')
    document.body.append(slot)
    const onSave = vi.fn()
    render(
      <ReferenceInfoForm
        idPrefix="effect"
        names={{ en: 'Low FODMAP' }}
        description="Our text"
        links={[]}
        onSave={onSave}
        saveSlot={slot}
      />,
    )
    const user = userEvent.setup()
    const save = screen.getByRole('button', { name: /save/i })
    expect(save).toBeDisabled()

    // When the user changes the name and saves
    const name = screen.getByRole('textbox', { name: /^name$/i })
    await user.clear(name)
    await user.type(name, 'Low FODMAP diet')
    await user.click(save)

    // Then the names and links are sent, without the description
    expect(onSave).toHaveBeenCalledWith({
      names: { en: 'Low FODMAP diet' },
      links: [],
    })
    slot.remove()
  })
})
