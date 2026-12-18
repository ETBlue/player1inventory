# Deploy runbook — the API on a custom domain

> **On hold (owner decision, 2026-12-18).** Do not run this runbook for now.
>
> **Why:** Railway's free plan has no custom domains. Step 2 (add the domain in Railway)
> cannot be done on the current plan.
>
> **The `up.railway.app` address is safe to keep:**
>
> - Every request uses HTTPS.
> - Every request needs a token: a Clerk session token on `/graphql`, or a personal
>   access token on `/mcp`. The address alone gives no access.
> - The web sends the token in the `authorization` header, not in a cookie. So another
>   site cannot make a browser send it.
> - CORS allows only the web's own addresses (`apps/server/src/lib/cors.ts`).
>
> **Two small risks remain:**
>
> 1. The address is tied to Railway. A move to another host changes the address, so the
>    web build setting and every MCP client must change too.
> 2. When a Railway service is deleted, its `up.railway.app` address may later go to
>    someone else. So if you delete or rename the service, update the Cloudflare Pages
>    build variables (`VITE_GRAPHQL_HTTP_URL` and `VITE_GRAPHQL_WS_URL`) the same day.
>
> **A free alternative, for later:** a Cloudflare Worker on
> `player1inventory.etblue.tw/api/*` that forwards each request to Railway, WebSockets
> included. Then the web would call `https://player1inventory.etblue.tw/api/graphql`.
> It is not built. It is listed here only as an option.

**Date written:** 2026-12-18
**Migration:** none
**Code change:** none (see section 1)
**Who runs it:** the owner. Every step is a dashboard step: Railway, Cloudflare DNS,
Cloudflare Pages, Clerk, and the owner's own MCP clients.

## Goal

Today the production web sends its requests to the server's Railway address
(`https://<service>.up.railway.app/graphql`). After this runbook it sends them to our own
domain:

| What | New address |
|---|---|
| GraphQL over HTTP | `https://api.player1inventory.etblue.tw/graphql` |
| Live updates (GraphQL over WebSocket) | `wss://api.player1inventory.etblue.tw/graphql` |
| MCP endpoint for AI agents | `https://api.player1inventory.etblue.tw/mcp` |
| Clerk webhook | `https://api.player1inventory.etblue.tw/webhooks/clerk` |

The old Railway address keeps working the whole time (step 7). So every step can be undone
on its own, and no step has downtime.

**Rule for every step: never paste the Railway hostname, a database connection string, a
database hostname or a secret into a chat, a commit, a document or a screenshot.** In this
file the old address is written as `<old railway address>`. The new public API address is
fine to write.

## 1. What the code check found (2026-12-18)

The code was checked on `develop` at `a1851fc8c`, read only. **No code change is needed
before the switch.**

| Question | Answer |
|---|---|
| Is a production or Railway address written in the code? | No. `git grep 'railway.app'` outside `docs/` finds nothing. The web reads the server address only from `VITE_GRAPHQL_HTTP_URL` and `VITE_GRAPHQL_WS_URL` (`apps/web/src/apollo/client.ts`); the defaults are `localhost` (`apps/web/src/apollo/constants.ts`). |
| Does CORS check the API's own host? | No. `apps/server/src/lib/cors.ts` checks only the request's `Origin`, which is the WEB's address (`CLIENT_ORIGIN`, plus the `*.player1inventory.pages.dev` previews). The web's address does not change, so `CLIENT_ORIGIN` stays as it is. |
| Does the WebSocket server check Host or Origin? | No. `apps/server/src/lib/wsServer.ts` creates `new WebSocketServer({ server, path: GRAPHQL_PATH })` with no `verifyClient` and no Host check. It checks the Clerk token in `connectionParams`. |
| Does the MCP endpoint check the Host? | No. `apps/server/src/lib/mcp/` sets no `allowedHosts` and no DNS-rebinding check. It checks only the bearer token (`lib/mcpAuth.ts`). |
| Does the server build an absolute URL from its own host? | No. There is no OAuth metadata (`.well-known`), no `req.hostname`, no `x-forwarded-host`, no `trust proxy`. The webhook and the links never name the server's own address. |
| Where does the app show the MCP URL? | The new token dialog shows `mcpEndpointUrl()` (`apps/web/src/lib/mcpEndpoint.ts`). It takes `VITE_GRAPHQL_HTTP_URL` and swaps `/graphql` for `/mcp`. So after step 4 the dialog shows the new address by itself. The public guide (`apps/design/src/content/docs/guides/mcp.mdx`) writes `<SERVER_URL>`, so it needs no change. |
| Does Clerk care about the API host? | No. The web sends the Clerk session token as a header (HTTP) and in `connectionParams` (WebSocket), never as a cookie. The server sets no `authorizedParties`. Only the webhook URL in the Clerk dashboard names the server (step 5). |
| Does a CSP list the Railway host? | No. There is no CSP: no `<meta http-equiv>` in `apps/web/index.html`, and no `_headers` file in `apps/web/public/` (only `_redirects`). So `connect-src` does not need a change. |
| Does the service worker cache the API? | No. `apps/web/vite.config.ts` has only `navigateFallback`, no `runtimeCaching` for the API. |

## 2. A trap: Cloudflare's free certificate covers only one level

`etblue.tw` is a Cloudflare zone. Cloudflare's free edge certificate (Universal SSL) covers
`etblue.tw` and `*.etblue.tw`, ONE level deep. `api.player1inventory.etblue.tw` is two
levels deep. So if the record is **Proxied** (orange cloud), the browser gets a certificate
error, unless the zone has Advanced Certificate Manager.

**So keep the record "DNS only" (grey cloud), for good.** Railway then serves its own
Let's Encrypt certificate for the name. This is the normal setup for a Railway custom domain.

## 3. Owner steps

Do the steps in this order. Each step has a check and a rollback.

### Step 1. Add the custom domain in Railway

1. Railway → the production project → the **server** service → **Settings** → **Networking**
   → **Custom Domain**.
2. Enter `api.player1inventory.etblue.tw`. If Railway asks for a port, give the port the
   service already uses for its Railway address.
3. Railway shows the DNS records it needs: a `CNAME` target, and maybe a `TXT` record for
   checking that you own the name. Keep this page open for step 2.

- **Check:** the custom domain is listed under the service, with the old Railway address
  still listed next to it.
- **Rollback:** delete the custom domain in Railway. The old address is not touched.

### Step 2. Add the DNS record in Cloudflare, "DNS only"

1. Cloudflare → `etblue.tw` → **DNS** → **Records** → **Add record**.
2. Type `CNAME`, name `api.player1inventory`, target: the value Railway showed in step 1.
3. **Proxy status: DNS only (grey cloud).** See section 2 for why.
4. If Railway showed a `TXT` record, add it too, exactly as shown.

- **Check:** in a terminal, `dig +short CNAME api.player1inventory.etblue.tw` prints the
  Railway target. (It may take a few minutes.)
- **Rollback:** delete the record(s). Nothing uses the name yet.

### Step 3. Wait for the certificate, then check `/graphql`, the WebSocket and `/mcp`

Railway shows the domain as ready (a green mark) when the certificate is issued. This
usually takes a few minutes, sometimes up to an hour.

Run these checks from a terminal:

```bash
API=https://api.player1inventory.etblue.tw

# 3a. HTTPS and GraphQL. Expect a JSON answer from Apollo (HTTP 200, or an error
#     about the missing sign-in). A TLS error, or a Railway "not found" page,
#     means the domain is not ready yet.
curl -sS -X POST "$API/graphql" -H 'content-type: application/json' \
  -d '{"query":"{ __typename }"}' -w '\nHTTP %{http_code}\n'

# 3b. The WebSocket upgrade. Expect "HTTP/1.1 101 Switching Protocols".
#     Press Ctrl+C after the first lines.
curl -sS -i --http1.1 "$API/graphql" \
  -H 'Connection: Upgrade' -H 'Upgrade: websocket' \
  -H 'Sec-WebSocket-Version: 13' \
  -H 'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==' \
  -H 'Sec-WebSocket-Protocol: graphql-transport-ws' | head -5

# 3c. MCP without a token. Expect HTTP 401: the server is there and refuses.
curl -sS -o /dev/null -w 'HTTP %{http_code}\n' -X POST "$API/mcp"
```

Run 3a against the old address too. The two answers must be the same.

- **Rollback:** none needed. Nothing uses the new name yet. If the certificate never
  arrives, check that the record is "DNS only" and that the `TXT` record (if any) is there.

### Step 4. Change the Pages build variables, then redeploy

1. Cloudflare → **Workers & Pages** → the web project → **Settings** → **Variables and
   Secrets**, environment **Production**.
2. Write down the current values of `VITE_GRAPHQL_HTTP_URL` and `VITE_GRAPHQL_WS_URL`
   somewhere private (not in a doc or chat). You need them for the rollback.
3. Set:
   - `VITE_GRAPHQL_HTTP_URL` = `https://api.player1inventory.etblue.tw/graphql`
   - `VITE_GRAPHQL_WS_URL` = `wss://api.player1inventory.etblue.tw/graphql`
4. The values are read at BUILD time. So start a new build: **Deployments** → the latest
   production deployment → **Retry deployment**.
5. Do not change the **Preview** environment unless you want previews on the new address
   too. Both addresses reach the same server, so either is fine.

- **Check:** open `https://player1inventory.etblue.tw`, sign in, and open DevTools →
  **Network**:
  - the `graphql` requests go to `api.player1inventory.etblue.tw`;
  - the **WS** filter shows one socket to `wss://api.player1inventory.etblue.tw/graphql`
    with status `101`;
  - live updates work: change a stock count in one tab and see it in a second tab in about a
    second.
  - Settings → Account → create a new MCP token: the dialog shows
    `https://api.player1inventory.etblue.tw/mcp`. Revoke the test token after.
- **Note:** an installed app (the PWA) keeps its old bundle until it updates. That bundle
  still calls the old address. This is why step 7 keeps it working.
- **Rollback:** set the two variables back to the old values and retry the deployment
  again. Or, faster: **Deployments** → the deployment from before step 4 →
  **Rollback to this deployment**.

### Step 5. The Clerk webhook URL, if it points to Railway

1. Clerk dashboard → the production instance → **Webhooks** (or **Configure** →
   **Webhooks**).
2. Open the endpoint. If its URL starts with `<old railway address>`, change it to
   `https://api.player1inventory.etblue.tw/webhooks/clerk`. Keep the same signing secret:
   the server checks the signature, not the URL, so `CLERK_WEBHOOK_SECRET` on Railway stays
   as it is.
3. If the URL already uses another name, leave it.

- **Check:** on the endpoint page, **Testing** → send a `user.updated` test event. Expect a
  `2xx` in the endpoint's **Logs**. Or change your own display name in the app's account
  page and see the event succeed in the logs.
- **Rollback:** set the endpoint URL back to `<old railway address>/webhooks/clerk`.

### Step 6. The MCP client settings

Every AI agent that you connected with the old address keeps working (step 7). Move them
when it suits you:

- **Claude Code:** `claude mcp remove p1i`, then add it again with the new URL, the
  command from the public guide, with `https://api.player1inventory.etblue.tw/mcp`. The
  same token works: tokens do not depend on the address.
- **Other clients** (Claude Desktop, other apps): change the URL field to
  `https://api.player1inventory.etblue.tw/mcp`. Keep the `Authorization` header.

- **Check:** in the client, call a read tool such as `list_locations`. Expect your
  locations.
- **Rollback:** put the old URL back in the client.

### Step 7. Keep the old `railway.app` address working

Do **not** remove the Railway address from the service. It keeps working next to the custom
domain, and these still use it:

- installed PWAs that have not updated yet (step 4);
- any MCP client not moved yet (step 6);
- any bookmark or script that names the old address.

The server needs no setting for this. Railway serves the same service on both names.

- **Check:** step 3a against the old address still answers the same as the new one.
- **When to remove it:** not before every client has moved. There is no log line that
  shows which address a request used, so wait at least a few weeks, and move the MCP
  clients first. Removing the Railway address is a separate decision for the owner.

## 4. What does not change

- `CLIENT_ORIGIN` on Railway: it is the web's address, and the web's address stays
  `https://player1inventory.etblue.tw`.
- The database, the secrets, and the Clerk keys.
- `CLIENT_API_LEVEL`: no field changes.
- The design guide and the public MCP guide: they never name the server's host.
