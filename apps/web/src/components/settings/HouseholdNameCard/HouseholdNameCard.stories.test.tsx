import { composeStories } from '@storybook/react'
import { render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as stories from './HouseholdNameCard.stories'

// `setup.ts` stubs `useGetHouseholdQuery` with no data, and `MockedProvider`
// takes effect only in real Storybook. So this file gives the hook the role
// and name each story mocks. Each test sets them before it renders.
const { state } = vi.hoisted(() => ({
  state: {
    role: 'owner' as 'owner' | 'manager' | 'member',
    name: "ET's Household",
    description: null as string | null,
  },
}))

vi.mock('@/generated/graphql', async (importOriginal) => {
  const original = await importOriginal<typeof import('@/generated/graphql')>()
  return {
    ...original,
    useGetHouseholdQuery: (options?: { skip?: boolean }) => ({
      data: options?.skip
        ? undefined
        : {
            household: {
              __typename: 'Household',
              id: 'household-1',
              name: state.name,
              description: state.description,
              role: state.role,
              hasOwner: true,
              maxLocationDepth: 4,
              pendingTransfer: null,
            },
          },
      loading: false,
      error: undefined,
    }),
  }
})

// composeStories does not run a story's `beforeEach`, so the data mode is set
// here.
const { Owner, Manager, MemberNoDescription, OwnerNameTooLong } =
  composeStories(stories)

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  state.name = "ET's Household"
  state.description = 'The flat on the 3rd floor.'
})
afterEach(() => localStorage.removeItem('data-mode'))

describe('HouseholdNameCard stories smoke tests', () => {
  it('Owner renders the name in a field', () => {
    state.role = 'owner'
    render(<Owner />)
    expect(screen.getByRole('textbox', { name: 'Household name' })).toHaveValue(
      "ET's Household",
    )
    expect(screen.getByRole('textbox', { name: 'Description' })).toHaveValue(
      'The flat on the 3rd floor.',
    )
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })

  it('Manager renders the name and the description read only', () => {
    state.role = 'manager'
    render(<Manager />)
    expect(
      screen.getByRole('textbox', { name: 'Household name' }),
    ).toHaveAttribute('readonly')
    expect(
      screen.getByRole('textbox', { name: 'Description' }),
    ).toHaveAttribute('readonly')
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  it('MemberNoDescription shows the name and the empty description read only', () => {
    state.role = 'member'
    state.description = null
    render(<MemberNoDescription />)
    expect(
      screen.getByRole('textbox', { name: 'Household name' }),
    ).toHaveAttribute('readonly')
    const field = screen.getByRole('textbox', { name: 'Description' })
    expect(field).toHaveValue('')
    expect(field).toHaveAttribute('readonly')
  })

  it('OwnerNameTooLong renders the length error with Save off', () => {
    state.role = 'owner'
    state.name = 'x'.repeat(120)
    render(<OwnerNameTooLong />)
    expect(
      screen.getByText('Enter a name of 1 to 100 characters.'),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled()
  })
})
