/**
 * How long to wait for a step that needs SEVERAL network round trips before
 * the page shows its result: a write that reads, writes and reads again, a
 * list that loads after another list, a dialog that closes only after the
 * server answers.
 *
 * Playwright's own `expect` waits 5 s. That is enough on the local E2E
 * database. On the Neon test branch, far from this computer, each round trip
 * is much slower, and these steps took longer than 5 s (release R1
 * checkpoint run, 2026-12-26). Use this constant in the page objects for
 * such steps, not a number written in each spec. Never use
 * `page.waitForTimeout` instead.
 */
export const SEVERAL_ROUND_TRIPS_MS = 20_000
