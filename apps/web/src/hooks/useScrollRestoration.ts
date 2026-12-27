// src/hooks/useScrollRestoration.ts
import { type RefObject, useCallback, useEffect, useRef } from 'react'

/**
 * Saves and restores the scroll position of a scroll container element for a
 * given key. Key should be the full URL (pathname + search) so different filter
 * states have independent scroll positions.
 *
 * The app shell pins `<main>` to the viewport, so the window itself never
 * scrolls — list views scroll inside an inner container (the element with
 * `overflow-y-auto`). Pass a ref to that container so save/restore operate on
 * `element.scrollTop` instead of `window.scrollY`.
 *
 * Usage:
 *   const scrollRef = useRef<HTMLDivElement>(null)
 *   const { restoreScroll } = useScrollRestoration(currentUrl, scrollRef)
 *   useEffect(() => { if (!isLoading) restoreScroll() }, [isLoading, restoreScroll])
 *   return <div ref={scrollRef} className="overflow-y-auto">...</div>
 */
// How long a restore keeps trying while the list is still too short.
const RESTORE_RETRY_MS = 2000

export function useScrollRestoration(
  key: string,
  scrollRef: RefObject<HTMLElement | null>,
) {
  const storageKey = `scroll-pos:${key}`

  // Capture the container's scrollTop in the render phase, before React commits
  // DOM mutations.
  //
  // When navigation starts, TanStack Router updates useRouterState (which `key` is
  // derived from) immediately — before the old route component unmounts. This
  // triggers a re-render with the new URL's params (e.g. isTagsVisible=false), which
  // removes content from the DOM and causes the browser to clamp scrollTop.
  // The useEffect cleanup fires after this DOM mutation, so scrollTop is already
  // wrong by then.
  //
  // Reading scrollTop here (during render, before commit) captures the correct
  // pre-navigation scroll position. The ref is then used in the cleanup instead of
  // reading the live element. Guard against the ref not being attached yet
  // (default to 0) so capture in render never throws.
  const scrollBeforeCommitRef = useRef(scrollRef.current?.scrollTop ?? 0)
  scrollBeforeCommitRef.current = scrollRef.current?.scrollTop ?? 0

  // Tracks the scroll target of an in-progress restoration so the save-on-unmount
  // cleanup can protect against React StrictMode's simulated unmount firing before
  // the rAF callback. StrictMode cleanup runs synchronously before any rAFs, so
  // scrollTop may be clamped (container not yet full height). Saving that clamped
  // value would overwrite the correct target. Using max(scrollBeforeCommit, pendingTarget)
  // as a floor preserves the correct value in all cases.
  // The ref is cleared when the restore's frame loop ends, so real navigation
  // (after the DOM settles) uses the actual scroll position.
  const pendingRestoreTargetRef = useRef<number | null>(null)

  // The frame loop of a restore in progress, so an unmount can stop it.
  const restoreFrameRef = useRef<number | null>(null)

  // Whether this mount has a position of its own to save: a restore started,
  // or the container scrolled. Bug #723: on a slow network the list waits
  // for its data, so the restore has not started yet when the page unmounts
  // (React StrictMode's test unmount in development, or the person leaving
  // again at once). Saving then wrote the position of a list that never
  // moved (0) over the saved one, and the restore that came later found 0.
  // With nothing of its own (and still at the top), the unmount keeps what
  // is stored.
  const hasOwnPositionRef = useRef(false)

  // Restore scroll to the saved position for this key.
  //
  // The first scrollTo can be clamped: the rows that make the list tall
  // enough may not be in the DOM yet (tag badges, the filter panel, a cloud
  // answer that lands after the first paint, the "No vendor" card). So the
  // hook tries again on each animation frame while the container is still
  // short of the target, for at most RESTORE_RETRY_MS. It stops when the
  // target is reached, or when the position is no longer the one the last
  // try left (the person scrolled). The first frame always tries again, as
  // it did before the loop existed.
  const restoreScroll = useCallback(() => {
    try {
      const saved = sessionStorage.getItem(storageKey)
      if (saved === null) return
      const y = Number(saved)
      if (Number.isNaN(y)) return
      pendingRestoreTargetRef.current = y
      hasOwnPositionRef.current = true
      scrollRef.current?.scrollTo({ top: y, behavior: 'instant' })
      if (restoreFrameRef.current !== null)
        cancelAnimationFrame(restoreFrameRef.current)
      const started = Date.now()
      let first = true
      let left = scrollRef.current?.scrollTop ?? 0
      const step = () => {
        restoreFrameRef.current = null
        const el = scrollRef.current
        const keepTrying =
          !!el && (first || (el.scrollTop === left && el.scrollTop < y - 1))
        first = false
        if (el && keepTrying) {
          el.scrollTo({ top: y, behavior: 'instant' })
          left = el.scrollTop
        }
        if (
          el &&
          keepTrying &&
          el.scrollTop < y - 1 &&
          Date.now() - started < RESTORE_RETRY_MS
        ) {
          restoreFrameRef.current = requestAnimationFrame(step)
        } else {
          pendingRestoreTargetRef.current = null
        }
      }
      restoreFrameRef.current = requestAnimationFrame(step)
    } catch {}
  }, [storageKey, scrollRef])

  // Record the position on every scroll event. A list that does not render
  // again between the last scroll and the navigation (the Pantry group
  // lists, the Shopping list) would otherwise save the value read in its
  // last render, which is older than the scroll. The listener is put on
  // again after each render, because the container can mount late (after a
  // loading spinner).
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      scrollBeforeCommitRef.current = el.scrollTop
      hasOwnPositionRef.current = true
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  })

  // Save scroll position when component unmounts or when the key changes.
  // Uses max(scrollBeforeCommit, pendingTarget) to handle two scenarios:
  //   1. Navigation away: scrollBeforeCommit has the correct pre-navigation value
  //      (before DOM reflow removes content and clamps scrollTop).
  //   2. React StrictMode cleanup: pendingTarget is the restore goal, protecting
  //      against a clamped scrollTop saving over the correct target (because the rAF
  //      that completes the restoration hasn't fired yet when StrictMode cleanup runs).
  useEffect(() => {
    // A new mount, or a new key: nothing of its own yet
    hasOwnPositionRef.current = false
    return () => {
      if (restoreFrameRef.current !== null) {
        cancelAnimationFrame(restoreFrameRef.current)
        restoreFrameRef.current = null
      }
      try {
        const pending = pendingRestoreTargetRef.current
        const y = Math.max(
          scrollBeforeCommitRef.current,
          pending !== null ? pending : 0,
        )
        // A list at the top that never restored or scrolled in this mount
        // has no position of its own: keep the stored one (bug #723)
        if (!hasOwnPositionRef.current && y === 0) return
        sessionStorage.setItem(storageKey, String(Math.round(y)))
      } catch {}
    }
  }, [storageKey])

  return { restoreScroll }
}

/**
 * A list page's scroll container that keeps its position when the page is
 * left and opened again (an in-app Back, the browser Back, the phone back
 * gesture, or a tab in the bottom bar). Attach the returned ref to the
 * `overflow-y-auto` element. `ready` is true once the rows are rendered, so
 * the restore runs after them, not before.
 *
 * `key` should name the list, not the full URL, when the URL changes in place
 * (a sort that replaces the search): a new key would save the old slot and
 * then restore the new one.
 */
export function useListScrollRestoration(key: string, ready: boolean) {
  const scrollRef = useRef<HTMLDivElement>(null)
  const { restoreScroll } = useScrollRestoration(key, scrollRef)

  // A scroll by the person before `ready` (the rows already shown while a
  // second read is still loading) wins: restoring then would pull the list
  // away from where they just put it.
  const readyRef = useRef(ready)
  readyRef.current = ready
  const scrolledBeforeReadyRef = useRef(false)
  useEffect(() => {
    const el = scrollRef.current
    if (!el) return
    const onScroll = () => {
      if (!readyRef.current) scrolledBeforeReadyRef.current = true
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  })

  useEffect(() => {
    if (ready && !scrolledBeforeReadyRef.current) restoreScroll()
  }, [ready, restoreScroll])
  return scrollRef
}
