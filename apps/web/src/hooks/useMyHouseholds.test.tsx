import { MockedProvider } from '@apollo/client/testing/react'
import { act, renderHook, waitFor } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createCache } from '@/apollo/cloudCache'
import {
  CreateHouseholdDocument,
  GetHouseholdDocument,
  MyHouseholdsDocument,
  type MyHouseholdsQuery,
  SetActiveHouseholdDocument,
  useGetHouseholdQuery,
} from '@/generated/graphql'
import {
  useCreateAnotherHousehold,
  useMyHouseholds,
  useSwitchHousehold,
} from './useMyHouseholds'

// Households H7 task L.3. Real Apollo through `MockedProvider`, so each write
// is a real request the mocks see. `src/test/setup.ts` stubs the generated
// hooks; this file puts the real module back (the `setup.ts` trap: a file's
// own factory replaces the global one).
vi.mock('@/generated/graphql', async (importOriginal) => await importOriginal())
vi.mock(
  '@apollo/client/react',
  async (importOriginal) => await importOriginal(),
)

// The switch itself (clear the cache, reload) is tested in
// `apollo/householdGuard.test.ts`. Here it is a spy, so the test can see
// WHEN it is called, and nothing reloads.
const switchMock = vi.hoisted(() => vi.fn(async () => {}))
vi.mock('@/apollo/householdGuard', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('@/apollo/householdGuard')>()
  return { ...actual, switchToHousehold: switchMock }
})

const LIST: MyHouseholdsQuery = {
  myHouseholds: [
    {
      __typename: 'HouseholdChoice',
      id: 'hh-lin',
      name: 'The Lin home',
      role: 'owner',
      isActive: true,
    },
    {
      __typename: 'HouseholdChoice',
      id: 'hh-chen',
      name: 'Chen flat',
      role: 'member',
      isActive: false,
    },
  ],
}

const FORBIDDEN = {
  errors: [{ message: 'Forbidden', extensions: { code: 'FORBIDDEN' } }],
}

let writeFails = false
let writeVariables: Record<string, unknown>[] = []
// The order in which the write answered and the switch was called.
let events: string[] = []

function household(id: string, name: string) {
  return { __typename: 'Household', id, name, role: 'owner' }
}

function wrapper({ children }: { children: ReactNode }) {
  return (
    <MockedProvider
      cache={createCache()}
      mocks={[
        {
          request: { query: MyHouseholdsDocument },
          maxUsageCount: Number.POSITIVE_INFINITY,
          result: { data: LIST },
        },
        {
          request: { query: SetActiveHouseholdDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          delay: 20,
          result: (variables: Record<string, unknown>) => {
            writeVariables.push(variables)
            events.push('answered')
            if (writeFails) return FORBIDDEN
            return {
              data: {
                setActiveHousehold: household(
                  String(variables.householdId),
                  'Chen flat',
                ),
              },
            }
          },
        },
        {
          request: { query: CreateHouseholdDocument, variables: () => true },
          maxUsageCount: Number.POSITIVE_INFINITY,
          delay: 20,
          result: (variables: Record<string, unknown>) => {
            writeVariables.push(variables)
            events.push('answered')
            if (writeFails) return FORBIDDEN
            return { data: { createHousehold: household('hh-new', 'Camp') } }
          },
        },
      ]}
    >
      {children}
    </MockedProvider>
  )
}

beforeEach(() => {
  localStorage.setItem('data-mode', 'cloud')
  writeFails = false
  writeVariables = []
  events = []
  switchMock.mockImplementation(async () => {
    events.push('switched')
  })
})

afterEach(() => {
  localStorage.removeItem('data-mode')
  switchMock.mockReset()
  window.history.pushState({}, '', '/')
  sessionStorage.removeItem('app-navigation-history')
})

describe('useMyHouseholds', () => {
  it('user sees every household they are in, with their role there', async () => {
    const { result } = renderHook(() => useMyHouseholds(), { wrapper })

    await waitFor(() => expect(result.current.data).toBeDefined())
    expect(
      result.current.data?.map((h) => [h.name, h.role, h.isActive]),
    ).toEqual([
      ['The Lin home', 'owner', true],
      ['Chen flat', 'member', false],
    ])
    expect(result.current.isError).toBe(false)
  })

  it('user with a brand-new account sees their first household without a reload', async () => {
    // Given a brand-new account: the first `myHouseholds` answer comes before
    // the server has made the household (`[]`), and `GetHousehold`, the
    // request that makes it (`ensureHousehold`), answers after it
    const newAccount = ({ children }: { children: ReactNode }) => (
      <MockedProvider
        cache={createCache()}
        mocks={[
          {
            request: { query: MyHouseholdsDocument },
            result: { data: { myHouseholds: [] } },
          },
          {
            request: { query: GetHouseholdDocument },
            delay: 30,
            result: {
              data: {
                household: {
                  __typename: 'Household',
                  id: 'hh-lin',
                  name: 'The Lin home',
                  description: null,
                  role: 'owner',
                  hasOwner: true,
                  maxLocationDepth: 4,
                  pendingTransfer: null,
                },
              },
            },
          },
          {
            request: { query: MyHouseholdsDocument },
            result: { data: { myHouseholds: LIST.myHouseholds.slice(0, 1) } },
          },
        ]}
      >
        {children}
      </MockedProvider>
    )

    // When the page reads the list, while the root reads `GetHousehold`
    // (`HouseholdChangeGuard`, the same query and policy)
    const { result } = renderHook(
      () => {
        useGetHouseholdQuery({ fetchPolicy: 'cache-and-network' })
        return useMyHouseholds()
      },
      { wrapper: newAccount },
    )

    // Then the empty first answer is replaced by the new household
    await waitFor(() => expect(result.current.data).toEqual([]))
    await waitFor(() =>
      expect(result.current.data?.map((h) => h.name)).toEqual(['The Lin home']),
    )
  })

  it('sends no request in local mode', () => {
    localStorage.setItem('data-mode', 'local')
    const { result } = renderHook(() => useMyHouseholds(), { wrapper })

    expect(result.current.data).toBeUndefined()
    expect(result.current.isLoading).toBe(false)
  })
})

describe('useSwitchHousehold', () => {
  it('user can switch: the server is told first, then the device moves to /', async () => {
    // Given a page outside settings
    window.history.pushState({}, '', '/shopping/no-vendor')
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(() => result.current.switchTo('hh-chen'))

    expect(writeVariables).toEqual([{ householdId: 'hh-chen' }])
    expect(switchMock).toHaveBeenCalledWith('hh-chen', { to: '/' })
    expect(events).toEqual(['answered', 'switched'])
    // Still busy: the page is about to go away
    expect(result.current.isPending).toBe(true)
  })

  it('does NOT move the device when the server refuses, and the error reaches the caller', async () => {
    writeFails = true
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    let error: unknown
    await act(async () => {
      await result.current.switchTo('hh-chen').catch((err: unknown) => {
        error = err
      })
    })

    expect(error).toBeInstanceOf(Error)
    expect(String(error)).toContain('Forbidden')
    expect(switchMock).not.toHaveBeenCalled()
    expect(result.current.isPending).toBe(false)
  })
})

// Owner request 2026-11-23: "stay in the same page after switching household".
describe('the page after a switch', () => {
  it.each([
    ['/settings/household/members', '/settings/household/members'],
    ['/settings/household/tags', '/settings/household/tags'],
    ['/settings/household/tags/tag-1/items', '/settings/household/tags'],
    ['/settings/household/locations/loc-1', '/settings/household/locations'],
  ])('user who switches on %s lands on %s', async (from, to) => {
    window.history.pushState({}, '', from)
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(() => result.current.switchTo('hh-chen'))

    expect(switchMock).toHaveBeenCalledWith('hh-chen', { to })
  })

  it('user who creates a household on a settings page stays on it', async () => {
    window.history.pushState({}, '', '/settings/household/members')
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(() => result.current.createAndSwitch('Camp'))

    expect(switchMock).toHaveBeenCalledWith('hh-new', {
      to: '/settings/household/members',
    })
  })

  it('reads the page when the switch runs, not when the hook rendered', async () => {
    window.history.pushState({}, '', '/')
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })
    window.history.pushState({}, '', '/settings/household/activity')

    await act(() => result.current.switchTo('hh-chen'))

    expect(switchMock).toHaveBeenCalledWith('hh-chen', {
      to: '/settings/household/activity',
    })
  })

  it('empties the page history, so Back cannot open an id of the old household', async () => {
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify([
        '/?groupBy=shelf&id=old-shelf',
        '/settings/household/tags/old-tag',
      ]),
    )
    window.history.pushState({}, '', '/settings/household/tags')
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(() => result.current.switchTo('hh-chen'))

    expect(sessionStorage.getItem('app-navigation-history')).toBe('[]')
  })

  it('Create new empties the page history too', async () => {
    sessionStorage.setItem(
      'app-navigation-history',
      JSON.stringify(['/settings/household/tags/old-tag']),
    )
    window.history.pushState({}, '', '/settings/household/tags')
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(() => result.current.createAndSwitch('Camp'))

    expect(sessionStorage.getItem('app-navigation-history')).toBe('[]')
  })

  it('a refused switch keeps the page history', async () => {
    writeFails = true
    sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(async () => {
      await result.current.switchTo('hh-chen').catch(() => {})
    })

    expect(sessionStorage.getItem('app-navigation-history')).toBe('["/"]')
  })

  it('a caller that passes `to` gets that page, also on a settings page, and the history stays', async () => {
    sessionStorage.setItem('app-navigation-history', JSON.stringify(['/']))
    window.history.pushState({}, '', '/settings/household/tags')
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(() => result.current.switchTo('hh-chen', { to: '/' }))

    expect(switchMock).toHaveBeenCalledWith('hh-chen', { to: '/' })
    expect(sessionStorage.getItem('app-navigation-history')).toBe('["/"]')
  })
})

describe('beforeSwitch (task L.5)', () => {
  it('switchTo runs it with the id the server answered, between the answer and the move', async () => {
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(() =>
      result.current.switchTo('hh-chen', {
        beforeSwitch: (id) => events.push(`before ${id}`),
      }),
    )

    expect(events).toEqual(['answered', 'before hh-chen', 'switched'])
  })

  it('createAndSwitch runs it with the NEW household id', async () => {
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(() =>
      result.current.createAndSwitch('Camp', {
        beforeSwitch: (id) => events.push(`before ${id}`),
      }),
    )

    expect(events).toEqual(['answered', 'before hh-new', 'switched'])
  })

  it('is not run when the server refuses', async () => {
    writeFails = true
    const before = vi.fn()
    const { result } = renderHook(() => useSwitchHousehold(), { wrapper })

    await act(async () => {
      await result.current
        .switchTo('hh-chen', { beforeSwitch: before })
        .catch(() => {})
    })

    expect(before).not.toHaveBeenCalled()
  })
})

describe('useCreateAnotherHousehold', () => {
  it('user can create a household while in one: it sends alsoWhenMember: true', async () => {
    // Given a page outside settings
    window.history.pushState({}, '', '/cooking')
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(() => result.current.createAndSwitch('  Camp  '))

    expect(writeVariables).toEqual([{ name: 'Camp', alsoWhenMember: true }])
    expect(switchMock).toHaveBeenCalledWith('hh-new', { to: '/' })
    expect(events).toEqual(['answered', 'switched'])
  })

  it('sends a blank name as null, for the default name', async () => {
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(() => result.current.createAndSwitch('   '))

    expect(writeVariables).toEqual([{ name: null, alsoWhenMember: true }])
  })

  it('does not move the device when the create is refused', async () => {
    writeFails = true
    const { result } = renderHook(() => useCreateAnotherHousehold(), {
      wrapper,
    })

    await act(async () => {
      await expect(result.current.createAndSwitch('Camp')).rejects.toThrow(
        'Forbidden',
      )
    })

    expect(switchMock).not.toHaveBeenCalled()
    expect(result.current.isPending).toBe(false)
  })
})
