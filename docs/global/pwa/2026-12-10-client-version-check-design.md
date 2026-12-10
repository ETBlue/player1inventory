# Client version check and safer service worker updates — design

Date: 2026-12-10. Branch: `feature/client-version-check`. One PR.

## Why

Notes release 3 (#589, #590) removed the GraphQL field `Item.note`. An old web
bundle that was still open on a device (an installed PWA tab) still selected
that field. Every items query then failed GraphQL validation, with no useful
message. The owner had to reload every device by hand.

## What the user gets

| As a | I want | So that I can |
|---|---|---|
| household member | a clear "A new version of the app is ready" screen with a Reload button when my app is too old | get back to work with one tap, not a broken page |
| household member | the app to find a new version sooner (every hour, and when I come back to it) | see the "new version" toast before the old one breaks |
| app maintainer | the server to know each client's version and refuse a too-old one with a named code | remove a GraphQL field without guessing which devices still run an old bundle |
| app maintainer | a log line that counts requests per client level | check that an old level is gone before I raise the minimum |

## Decisions

### D1. One integer, `CLIENT_API_LEVEL`, in `@p1i/types`

- `packages/types/src/clientApiLevel.ts` holds `CLIENT_API_LEVEL` (starts at `1`),
  the header name `x-client-api-level`, the socket key `clientApiLevel`, the error
  code `CLIENT_TOO_OLD` and the socket close code `4426`.
- Bump `CLIENT_API_LEVEL` by hand in a PR that removes or changes a GraphQL field,
  an argument or an input field that a deployed bundle uses.
- Rejected: the build's git sha or a date. The server cannot tell from a sha
  whether a bundle uses a removed field. A hand-kept integer says exactly that.

### D2. The web sends the level on every request

- HTTP: the header `x-client-api-level` on every `/graphql` request (a
  `SetContextLink`, beside the other header links in `apollo/client.ts`).
- Socket: `connectionParams.clientApiLevel`.
- The E2E Apollo client sends it too, so cloud E2E runs the code users run.

### D3. The server minimum, `MIN_CLIENT_API_LEVEL`

- A constant in `apps/server/src/lib/clientApiLevel.ts`. It starts at `0`. A
  request with no header counts as level `0`, so **this PR refuses nothing**.
- A request below the minimum is refused with the GraphQL error code
  `CLIENT_TOO_OLD`. A socket below the minimum is closed with code `4426`.
- **Raise the minimum only in a LATER release than the one that ships the web
  that sends the level.** Today's bundles send no header (level 0). They do not
  know the code, so raising the minimum to `1` refuses them, but they show no
  Reload screen. The screen helps from the NEXT breaking change on: bundles at
  level 1 understand `CLIENT_TOO_OLD`.

### D4. The check runs in the GraphQL context function

- `createGraphQLContext` (`lib/graphqlContext.ts`) checks the level FIRST, before
  it asks Clerk or writes the `User` row. A refusal throws a `GraphQLError` with
  `extensions: { code: 'CLIENT_TOO_OLD', http: { status: 200 } }`.
- Why the context: Apollo Server builds the context BEFORE it parses and
  validates the query. An old bundle that selects a removed field so gets
  `CLIENT_TOO_OLD`, not `GRAPHQL_VALIDATION_FAILED`. Apollo passes a
  `GraphQLError` from the context through unchanged (no "Context creation
  failed" prefix, its own code). Status `200` so Apollo Client reads it as a
  GraphQL error (`CombinedGraphQLErrors`), the same way as `HOUSEHOLD_CHANGED`.
- Rejected: an Apollo plugin. `requestDidStart` runs before validation too, but
  a throw there becomes a `500` internal error, not a GraphQL error with our code.
- Rejected: an Express middleware before `expressMiddleware`. It works, but it
  would write a GraphQL response by hand, beside Apollo.
- Socket: `onConnect` in `lib/wsServer.ts` checks the level before the token.
- `/mcp` does not use the context function or the socket, so it is not affected.
  MCP tools run their queries in the process through `runQuery`.

### D5. E2E runs with the minimum at 1

- An E2E-only env var, `E2E_MIN_CLIENT_API_LEVEL`, is read only when
  `E2E_TEST_MODE=true`. `e2e/playwright.config.ts` sets it to `1` for the cloud
  API server.
- So every cloud spec also proves that the web sends the level: a web that
  sends nothing would fail every cloud spec.
- `makeGql` and the other direct `/graphql` calls in `e2e/` send the header too.
  `e2e/` has no `@p1i/types` dependency, so `e2e/constants.ts` re-exports the
  four names from `packages/types/src/clientApiLevel.ts` by path (that file
  imports nothing).
- A new spec, `e2e/tests/client-too-old.spec.ts` (cloud only), checks: the API
  answer for no header, level 0 and the web's level (a query with an unknown
  field gets `CLIENT_TOO_OLD`, not a validation error); the screen and the
  single reload when `page.route` rewrites the header to `0`; the same when
  `page.routeWebSocket` rewrites `connection_init` to level 0; and axe, light
  and dark.

### D6. The level log

- `lib/clientLevelLog.ts` counts requests per `via` (`http` or `ws`) and level,
  and refusals. Once an hour it prints one line per pair, for example
  `client-api-level via=http level=1 requests=42 refused=0`.
- No user, no id, no IP. The line is printed on the first request after the
  hour ends, so it needs no timer. The counts of a process are lost when it
  restarts (a deploy).
- Silent under Vitest, like the old `item-note-use` log.

### D7. CORS

The server calls `cors()` without `allowedHeaders`. The `cors` package then
copies the browser's `Access-Control-Request-Headers` into
`Access-Control-Allow-Headers`. So a new web that sends the new header to an OLD
server passes the preflight. **The deploy order does not matter for CORS.** A
test (`lib/cors.preflight.test.ts`) sends a real preflight and fails if a fixed
header list is ever added without the new header.

### D8. The web screen

- An `ErrorLink` in the HTTP chain (`clientTooOldLink`), and the socket's
  `on.closed` (`onSocketClosed`), call `reportClientTooOld()`
  (`apollo/clientTooOld.ts`). Both in `apollo/client.ts`, for the production
  and the E2E client.
- `ClientTooOldGate` (in `__root.tsx`, every mode) then shows
  `ClientTooOldScreen` over the whole page: "A new version of the app is ready"
  and a Reload button. EN and TW text, design tokens only.
- **Reload once by itself, never in a loop.** On the first refusal the page
  writes `client-too-old-reload` = its own `CLIENT_API_LEVEL` to `sessionStorage`
  and reloads. If the page after the reload has the SAME level (the new bundle is
  not deployed yet, or the reload served the old one), it does not reload again.
  It shows the screen and waits for the button.
- The socket: the close code `4426` is not retried (`shouldRetrySocket`, which
  otherwise keeps graphql-ws's default: retry a close event, not other errors).
- `ClientTooOldGate` replaces the whole page with the screen (it does not lie
  over it). Every request of the page fails anyway, and the reload follows at
  once.
- The Reload button runs `reloadToNewVersion()` once; it is off while that
  runs.

### D9. How the reload finds the new bundle

- `reloadToNewVersion()` asks the service worker registration for an update
  (`registration.update()`), tells a waiting worker to take over
  (`{ type: 'SKIP_WAITING' }`, which the Workbox `generateSW` worker listens
  for), waits up to 10 s for it to be `activated`, then calls
  `location.reload()`. With no service worker (dev, or a browser without one) it
  only reloads.
- Rejected: `updateSW(true)` from `registerSW`. In `prompt` mode it only sends
  `SKIP_WAITING` to a worker that is ALREADY waiting. When the new worker has
  not been found yet it does nothing at all, and the page would never reload.

### D10. Service worker update checks

- `useServiceWorkerUpdate` uses `onRegisteredSW` to start `startUpdateChecks`:
  `registration.update()` every hour, and when the page becomes visible again
  (`visibilitychange`), at most once a minute (`VISIBLE_CHECK_MIN_GAP_MS`), so
  quick app switches send one request. No check offline or while a new worker
  is installing. The checks stop when the hook unmounts.
- The toast stays as it is.
- **No automatic reload at a "safe moment".** The app has no app-wide signal
  for unsaved edits. Each Settings detail page keeps its own `isDirty`
  (`useDetailLeaveGuard`, the Info forms, `useRelationTabSave`), and many inputs
  keep a draft with no dirty flag at all (the notes panel, quantity inputs, the
  search box, the quick edit dialog). A reload when the page becomes visible
  could lose that text. So only the toast reloads, when the person presses it.
  See *Known gaps*.

## What the developer gets

| Where | Before | After |
|---|---|---|
| Removing a GraphQL field | no way to know which bundles still use it; an old bundle fails with a validation error | bump `CLIENT_API_LEVEL`; later raise `MIN_CLIENT_API_LEVEL`; the log shows the levels still in use; old bundles get a named code and a Reload screen |
| root `CLAUDE.md`, *Changing the GraphQL schema* | "check by hand which deployed web bundle still uses it" | the level rule and the order of the two releases |

## Known gaps

- Bundles from before this PR send no level and do not understand
  `CLIENT_TOO_OLD`. The screen helps only from the next breaking change on.
- No automatic reload at a safe moment (D10).
- The level log lives in one process and is lost on restart.
