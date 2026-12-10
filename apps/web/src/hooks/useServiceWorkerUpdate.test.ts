import { renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toastMock = vi.fn()
vi.mock('sonner', () => ({ toast: (...args: unknown[]) => toastMock(...args) }))

let capturedOnNeedRefresh: (() => void) | undefined
let capturedOnRegisteredSW:
  | ((url: string, registration?: ServiceWorkerRegistration) => void)
  | undefined
vi.mock('virtual:pwa-register', () => ({
  registerSW: (options: {
    onNeedRefresh?: () => void
    onRegisteredSW?: (
      url: string,
      registration?: ServiceWorkerRegistration,
    ) => void
  }) => {
    capturedOnNeedRefresh = options.onNeedRefresh
    capturedOnRegisteredSW = options.onRegisteredSW
    return vi.fn()
  },
}))

import {
  startUpdateChecks,
  UPDATE_CHECK_INTERVAL_MS,
  useServiceWorkerUpdate,
  VISIBLE_CHECK_MIN_GAP_MS,
} from './useServiceWorkerUpdate'

describe('useServiceWorkerUpdate', () => {
  beforeEach(() => {
    toastMock.mockClear()
    capturedOnNeedRefresh = undefined
  })

  it('user sees a reload prompt when a new version is ready', () => {
    // Given the hook is mounted
    renderHook(() => useServiceWorkerUpdate())
    expect(toastMock).not.toHaveBeenCalled()

    // When the service worker reports a new version
    capturedOnNeedRefresh?.()

    // Then a toast is shown with a reload action
    expect(toastMock).toHaveBeenCalledTimes(1)
    const [, options] = toastMock.mock.calls[0] as [
      string,
      { action?: { label: string } },
    ]
    expect(options.action?.label).toBeTruthy()
  })
})

describe('startUpdateChecks', () => {
  let visibility: DocumentVisibilityState = 'visible'

  beforeEach(() => {
    vi.useFakeTimers()
    visibility = 'visible'
    vi.spyOn(document, 'visibilityState', 'get').mockImplementation(
      () => visibility,
    )
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  function fakeRegistration() {
    return {
      installing: null as ServiceWorker | null,
      update: vi.fn(async () => undefined),
    }
  }

  function showPage(state: DocumentVisibilityState) {
    visibility = state
    document.dispatchEvent(new Event('visibilitychange'))
  }

  it('asks for a new version every hour', () => {
    const registration = fakeRegistration()
    const stop = startUpdateChecks(registration)

    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS - 1)
    expect(registration.update).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(registration.update).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    expect(registration.update).toHaveBeenCalledTimes(2)
    stop()
  })

  it('asks for a new version when the page becomes visible again', () => {
    const registration = fakeRegistration()
    const stop = startUpdateChecks(registration)

    // Given the page was hidden for a while
    showPage('hidden')
    vi.advanceTimersByTime(VISIBLE_CHECK_MIN_GAP_MS)
    expect(registration.update).not.toHaveBeenCalled()

    // When it becomes visible
    showPage('visible')

    // Then it checks once
    expect(registration.update).toHaveBeenCalledTimes(1)
    stop()
  })

  it('does not check again on a quick switch back', () => {
    const registration = fakeRegistration()
    const stop = startUpdateChecks(registration)

    showPage('hidden')
    vi.advanceTimersByTime(VISIBLE_CHECK_MIN_GAP_MS - 1)
    showPage('visible')

    expect(registration.update).not.toHaveBeenCalled()
    stop()
  })

  it('does not check while offline or while a new worker installs', () => {
    const registration = fakeRegistration()
    const stop = startUpdateChecks(registration)

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    expect(registration.update).not.toHaveBeenCalled()

    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    registration.installing = {} as ServiceWorker
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    expect(registration.update).not.toHaveBeenCalled()
    stop()
  })

  it('stops both checks', () => {
    const registration = fakeRegistration()
    const stop = startUpdateChecks(registration)
    stop()

    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS * 2)
    showPage('hidden')
    vi.advanceTimersByTime(VISIBLE_CHECK_MIN_GAP_MS)
    showPage('visible')
    expect(registration.update).not.toHaveBeenCalled()
  })
})

describe('useServiceWorkerUpdate update checks', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  it('starts the hourly check once the service worker is registered, and stops on unmount', () => {
    vi.useFakeTimers()
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    const registration = {
      installing: null,
      update: vi.fn(async () => undefined),
    }
    const { unmount } = renderHook(() => useServiceWorkerUpdate())
    capturedOnRegisteredSW?.(
      '/sw.js',
      registration as unknown as ServiceWorkerRegistration,
    )

    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    expect(registration.update).toHaveBeenCalledTimes(1)

    unmount()
    vi.advanceTimersByTime(UPDATE_CHECK_INTERVAL_MS)
    expect(registration.update).toHaveBeenCalledTimes(1)
    vi.restoreAllMocks()
  })
})
