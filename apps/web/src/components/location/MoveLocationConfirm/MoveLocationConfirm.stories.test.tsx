import { composeStories } from '@storybook/react'
import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import * as stories from './MoveLocationConfirm.stories'

const { BetweenTrees, OnlyLoss, Promotion, Changed } = composeStories(stories)

describe('MoveLocationConfirm stories', () => {
  it('user sees who gains and who loses access, by name', () => {
    render(<BetweenTrees />)
    const dialog = screen.getByRole('dialog', {
      name: 'Move Go bag into Car?',
    })
    const gain = within(dialog)
      .getByRole('heading', { name: 'Gain access to Go bag' })
      .closest('section') as HTMLElement
    const loss = within(dialog)
      .getByRole('heading', { name: 'Lose access to Go bag' })
      .closest('section') as HTMLElement
    expect(within(gain).getByText('Kai')).toBeInTheDocument()
    expect(within(loss).getByText('Mei')).toBeInTheDocument()
    expect(within(loss).getByText('Ann')).toBeInTheDocument()
  })

  it('user who presses Move sends back the lists the dialog showed', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<BetweenTrees onConfirm={onConfirm} />)
    await userEvent.click(screen.getByRole('button', { name: 'Move' }))
    expect(onConfirm).toHaveBeenCalledWith({
      expectedGain: ['u-kai'],
      expectedLoss: ['u-mei', 'u-ann'],
    })
  })

  it('user sees no Gain list when nobody gains', () => {
    render(<OnlyLoss />)
    expect(
      screen.queryByRole('heading', { name: 'Gain access to Go bag' }),
    ).not.toBeInTheDocument()
    expect(
      screen.getByRole('heading', { name: 'Lose access to Go bag' }),
    ).toBeInTheDocument()
  })

  it('user can keep everyone on a promotion, or take a person off', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined)
    render(<Promotion onConfirm={onConfirm} />)
    // Everyone keeps their role by default
    expect(
      screen.getByRole('combobox', { name: 'Role of Mei' }),
    ).toHaveTextContent('Viewer')
    // When the person sets Mei to No access
    await userEvent.click(screen.getByRole('combobox', { name: 'Role of Mei' }))
    await userEvent.click(
      await screen.findByRole('option', { name: 'No access' }),
    )
    // Then Mei is under Lose access, and Move sends that
    expect(
      screen.getByRole('heading', { name: 'Lose access to Go bag' }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Move' }))
    await waitFor(() =>
      expect(onConfirm).toHaveBeenCalledWith({
        expectedGain: [],
        expectedLoss: ['u-mei'],
        members: [{ userId: 'u-ola', role: 'organizer' }],
      }),
    )
  })

  it('user sees that the people changed', () => {
    render(<Changed />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'The people who can see Go bag changed.',
    )
  })
})
