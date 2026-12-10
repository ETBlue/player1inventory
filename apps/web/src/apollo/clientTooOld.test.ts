import { CLIENT_API_LEVEL } from '@p1i/types'
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CLIENT_TOO_OLD_RELOAD_KEY,
  reloadToNewVersion,
  reportClientTooOld,
  resetClientTooOldForTests,
  useClientTooOld,
} from './clientTooOld'

// The web's answer to CLIENT_TOO_OLD (design
// docs/global/pwa/2026-12-10-client-version-check-design.md, D8 and D9).

const originalLocation = window.location
let reloadMock: ReturnType<typeof vi.fn>

beforeEach(() => {
  reloadMock = vi.fn()
  Object.defineProperty(window, 'location', {
    value: { ...originalLocation, reload: reloadMock },
    writable: true,
    configurable: true,
  })
  sessionStorage.clear()
  resetClientTooOldForTests()
})

afterEach(() => {
  Object.defineProperty(window, 'location', {
    value: originalLocation,
    writable: true,
    configurable: true,
  })
  sessionStorage.clear()
  resetClientTooOldForTests()
})

describe('reportClientTooOld', () => {
  it('user sees the reload screen once the server refuses the page', () => {
    // Given the hook reads the state
    const { result } = renderHook(() => useClientTooOld())
    expect(result.current).toBe(false)

    // When the server refuses the page
    act(() => reportClientTooOld())

    // Then the screen state is on
    expect(result.current).toBe(true)
  })

  it('reloads by itself on the first refusal, and remembers the level', async () => {
    // Given this tab has not reloaded for this level
    // When the server refuses the page twice
    reportClientTooOld()
    reportClientTooOld()

    // Then it reloads once, after writing the level
    await vi.waitFor(() => expect(reloadMock).toHaveBeenCalledTimes(1))
    expect(sessionStorage.getItem(CLIENT_TOO_OLD_RELOAD_KEY)).toBe(
      String(CLIENT_API_LEVEL),
    )
  })

  it('does not reload again when the page after the reload has the same level (no loop)', async () => {
    // Given this tab already reloaded once for this level
    sessionStorage.setItem(CLIENT_TOO_OLD_RELOAD_KEY, String(CLIENT_API_LEVEL))
    const { result } = renderHook(() => useClientTooOld())

    // When the server refuses the new page too
    act(() => reportClientTooOld())

    // Then the screen shows, but there is no second reload
    expect(result.current).toBe(true)
    await Promise.resolve()
    await Promise.resolve()
    expect(reloadMock).not.toHaveBeenCalled()
  })

  it('reloads by itself again when the marker is from an OLDER level', async () => {
    // Given the tab reloaded for an older bundle once
    sessionStorage.setItem(
      CLIENT_TOO_OLD_RELOAD_KEY,
      String(CLIENT_API_LEVEL - 1),
    )

    // When the newer bundle is refused too
    reportClientTooOld()

    // Then it reloads once more
    await vi.waitFor(() => expect(reloadMock).toHaveBeenCalledTimes(1))
  })
})

/** A fake service worker that a test moves from state to state. */
function fakeWorker(state: ServiceWorkerState) {
  const listeners = new Set<() => void>()
  const worker = {
    state,
    postMessage: vi.fn((message: unknown) => {
      if ((message as { type?: string }).type === 'SKIP_WAITING') {
        // The real worker activates soon after it is told to skip waiting
        queueMicrotask(() => {
          worker.state = 'activated'
          for (const l of listeners) l()
        })
      }
    }),
    addEventListener: (_: string, l: () => void) => listeners.add(l),
    removeEventListener: (_: string, l: () => void) => listeners.delete(l),
  }
  return worker
}

describe('reloadToNewVersion', () => {
  it('with no service worker it only reloads', async () => {
    const reload = vi.fn()
    await reloadToNewVersion({ serviceWorker: undefined, reload })
    expect(reload).toHaveBeenCalledOnce()
  })

  it('asks for an update, lets a waiting worker take over, then reloads', async () => {
    // Given a registration whose update finds a new, installed worker
    const worker = fakeWorker('installed')
    const order: string[] = []
    const registration = {
      waiting: null as unknown,
      installing: null as unknown,
      update: vi.fn(async () => {
        order.push('update')
        registration.waiting = worker
      }),
    }
    const reload = vi.fn(() => order.push('reload'))

    // When the page reloads to the new version
    await reloadToNewVersion({
      serviceWorker: {
        getRegistration: async () =>
          registration as unknown as ServiceWorkerRegistration,
      },
      reload,
    })

    // Then the worker was told to skip waiting, and the reload came last
    expect(worker.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' })
    expect(worker.state).toBe('activated')
    expect(order).toEqual(['update', 'reload'])
  })

  it('reloads anyway when the update check fails (offline)', async () => {
    const reload = vi.fn()
    const registration = {
      waiting: null,
      installing: null,
      update: vi.fn(async () => {
        throw new Error('offline')
      }),
    }
    await reloadToNewVersion({
      serviceWorker: {
        getRegistration: async () =>
          registration as unknown as ServiceWorkerRegistration,
      },
      reload,
    })
    expect(reload).toHaveBeenCalledOnce()
  })

  it('reloads after the wait when the new worker never activates', async () => {
    const worker = fakeWorker('installing')
    const reload = vi.fn()
    const registration = {
      waiting: null,
      installing: worker,
      update: vi.fn(async () => {}),
    }
    await reloadToNewVersion({
      serviceWorker: {
        getRegistration: async () =>
          registration as unknown as ServiceWorkerRegistration,
      },
      reload,
      waitMs: 10,
    })
    expect(reload).toHaveBeenCalledOnce()
  })
})
