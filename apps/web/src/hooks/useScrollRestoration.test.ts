// src/hooks/useScrollRestoration.test.ts
import { act, renderHook } from '@testing-library/react'
import { createRef, type RefObject } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useScrollRestoration } from './useScrollRestoration'

// Build a ref to a mock scroll container with a writable scrollTop and a
// spy-able scrollTo (jsdom does not implement Element.prototype.scrollTo).
function makeScrollRef(scrollTop = 0): RefObject<HTMLElement | null> {
  const el = document.createElement('div')
  Object.defineProperty(el, 'scrollTop', {
    writable: true,
    configurable: true,
    value: scrollTop,
  })
  el.scrollTo = vi.fn() as unknown as typeof el.scrollTo
  const ref = createRef<HTMLElement>()
  ref.current = el
  return ref
}

describe('useScrollRestoration', () => {
  beforeEach(() => {
    sessionStorage.clear()
    vi.clearAllMocks()
  })

  it('restoreScroll scrolls the container to saved position', () => {
    // Given a saved scroll position for this URL
    sessionStorage.setItem('scroll-pos:/?q=milk', '350')
    const scrollRef = makeScrollRef()

    // When hook mounts and restoreScroll is called
    const { result } = renderHook(() =>
      useScrollRestoration('/?q=milk', scrollRef),
    )

    act(() => {
      result.current.restoreScroll()
    })

    // Then the container's scrollTo is called with the saved position
    expect(scrollRef.current?.scrollTo).toHaveBeenCalledWith({
      top: 350,
      behavior: 'instant',
    })
  })

  it('restoreScroll does nothing when no saved position', () => {
    // Given no saved scroll position
    const scrollRef = makeScrollRef()
    const { result } = renderHook(() => useScrollRestoration('/', scrollRef))

    act(() => {
      result.current.restoreScroll()
    })

    // Then scrollTo is NOT called
    expect(scrollRef.current?.scrollTo).not.toHaveBeenCalled()
  })

  it('saves container scrollTop to sessionStorage on unmount', () => {
    // Given the container is scrolled to 200
    const scrollRef = makeScrollRef(200)

    // When hook mounts then unmounts
    const { unmount } = renderHook(() =>
      useScrollRestoration('/?q=milk', scrollRef),
    )
    unmount()

    // Then scrollTop is saved to sessionStorage
    expect(sessionStorage.getItem('scroll-pos:/?q=milk')).toBe('200')
  })

  it('uses separate storage slots for different keys', () => {
    // Given saved positions for two different pages
    sessionStorage.setItem('scroll-pos:/', '100')
    sessionStorage.setItem('scroll-pos:/shopping', '500')
    const scrollRef = makeScrollRef()

    // When restoring for pantry
    const { result } = renderHook(() => useScrollRestoration('/', scrollRef))
    act(() => {
      result.current.restoreScroll()
    })

    // Then scrolls to pantry position, not shopping position
    expect(scrollRef.current?.scrollTo).toHaveBeenCalledWith({
      top: 100,
      behavior: 'instant',
    })
  })

  it('does not throw when the scroll ref is not attached', () => {
    // Given a ref that is not attached to any element and no saved position
    const scrollRef = createRef<HTMLElement>()

    // When the hook mounts and restoreScroll is called, then unmounts
    const { result, unmount } = renderHook(() =>
      useScrollRestoration('/', scrollRef),
    )

    // Then no error is thrown (render-phase capture defaults to 0)
    expect(() =>
      act(() => {
        result.current.restoreScroll()
      }),
    ).not.toThrow()
    expect(() => unmount()).not.toThrow()
    // And nothing is saved: a list at the top that never restored or
    // scrolled has no position of its own (bug #723)
    expect(sessionStorage.getItem('scroll-pos:/')).toBeNull()
  })

  describe('a list that grows after the restore starts', () => {
    // A container whose scrollTop is clamped to scrollHeight - clientHeight,
    // like a real browser, and whose height the test can raise.
    function makeClampingRef(clientHeight: number, scrollHeight: number) {
      const el = document.createElement('div')
      let top = 0
      let height = scrollHeight
      Object.defineProperty(el, 'clientHeight', { value: clientHeight })
      Object.defineProperty(el, 'scrollHeight', { get: () => height })
      Object.defineProperty(el, 'scrollTop', {
        configurable: true,
        get: () => top,
        set: (v: number) => {
          top = Math.max(0, Math.min(v, height - clientHeight))
        },
      })
      el.scrollTo = ((opts: ScrollToOptions) => {
        el.scrollTop = opts.top ?? 0
      }) as typeof el.scrollTo
      const ref = createRef<HTMLElement>()
      ref.current = el
      const grow = (h: number) => {
        height = h
      }
      return { ref, el, grow }
    }

    let frames: FrameRequestCallback[] = []
    const runFrame = () => {
      const now = frames
      frames = []
      for (const f of now) f(0)
    }

    beforeEach(() => {
      frames = []
      vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
        frames.push(cb)
        return frames.length
      })
      vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {})
    })

    it('keeps trying while the list is too short, then lands on the saved position', () => {
      // Given a saved position of 500, and a list only 300 px tall to scroll
      sessionStorage.setItem('scroll-pos:/shopping', '500')
      const { ref, el, grow } = makeClampingRef(400, 700)
      const { result } = renderHook(() =>
        useScrollRestoration('/shopping', ref),
      )

      // When the restore starts, the scroll is clamped at 300
      act(() => result.current.restoreScroll())
      expect(el.scrollTop).toBe(300)
      act(runFrame)
      expect(el.scrollTop).toBe(300)

      // And the rows arrive a few frames later
      grow(2000)
      act(runFrame)

      // Then the list lands on 500, and the loop stops
      expect(el.scrollTop).toBe(500)
      act(runFrame)
      expect(frames).toHaveLength(0)
    })

    it('stops trying when the person scrolls up during the restore', () => {
      // Given a restore clamped at the bottom of a short list
      sessionStorage.setItem('scroll-pos:/shopping', '500')
      const { ref, el, grow } = makeClampingRef(400, 700)
      const { result } = renderHook(() =>
        useScrollRestoration('/shopping', ref),
      )
      act(() => result.current.restoreScroll())
      act(runFrame)

      // When the person scrolls up, then the rows arrive
      el.scrollTop = 100
      grow(2000)
      act(runFrame)

      // Then the restore does not pull the list down again
      expect(el.scrollTop).toBe(100)
      expect(frames).toHaveLength(0)
    })
  })

  // Bug #723: on a slow network the list waits for its data, so it can
  // unmount before its restore starts (React StrictMode's test unmount in
  // development, or the person leaving again at once). That unmount saved
  // 0 over the stored position, and the restore that came later found 0.
  it('keeps the stored position when the list unmounts before its restore starts', () => {
    // Given a stored position of 381, and a list still at the top
    sessionStorage.setItem('scroll-pos:shopping-list', '381')
    const scrollRef = makeScrollRef(0)

    // When the list mounts and unmounts before restoreScroll is called
    const first = renderHook(() =>
      useScrollRestoration('shopping-list', scrollRef),
    )
    first.unmount()

    // Then the stored position is still 381
    expect(sessionStorage.getItem('scroll-pos:shopping-list')).toBe('381')

    // And a later mount restores it
    const second = renderHook(() =>
      useScrollRestoration('shopping-list', scrollRef),
    )
    act(() => {
      second.result.current.restoreScroll()
    })
    expect(scrollRef.current?.scrollTo).toHaveBeenCalledWith({
      top: 381,
      behavior: 'instant',
    })
  })

  it('saves the top when the person scrolled back to the top', () => {
    // Given a stored position of 381, and a mounted list
    sessionStorage.setItem('scroll-pos:shopping-list', '381')
    const scrollRef = makeScrollRef(0)
    const { unmount } = renderHook(() =>
      useScrollRestoration('shopping-list', scrollRef),
    )

    // When the person scrolls to the top (a scroll event at 0)
    scrollRef.current?.dispatchEvent(new Event('scroll'))
    unmount()

    // Then 0 is saved: the person chose the top
    expect(sessionStorage.getItem('scroll-pos:shopping-list')).toBe('0')
  })

  it('saves the position of the last scroll event, also with no render after it', () => {
    // Given a mounted list scrolled to 0
    const scrollRef = makeScrollRef(0)
    const { unmount } = renderHook(() =>
      useScrollRestoration('/?groupBy=shelf', scrollRef),
    )

    // When the person scrolls to 420 (a scroll does not render the list)
    const el = scrollRef.current as HTMLElement
    el.scrollTop = 420
    el.dispatchEvent(new Event('scroll'))

    // And the list unmounts with no render in between
    unmount()

    // Then 420 is saved, not the 0 read in the last render
    expect(sessionStorage.getItem('scroll-pos:/?groupBy=shelf')).toBe('420')
  })
})
