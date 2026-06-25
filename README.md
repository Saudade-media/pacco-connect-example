# Pacco Connect — example integration (TypeScript)

A small, self-contained reference app showing how to **connect a third-party app
to a Pacco account** with **OAuth 2.1 + PKCE** and read the account's data
(galleries, orders, analytics).

It's meant to be **cloned and adapted**. Keep the backend (the OAuth flow and API
proxy), swap in your own UI and the endpoints you need. Tokens stay on the server,
the browser never sees them, and the example requests **read-only** scopes.

```
┌─────────┐   Connect with Pacco    ┌────────────────┐   Bearer token    ┌──────────────┐
│ Browser │ ──────────────────────▶ │   Your server   │ ────────────────▶ │  Pacco API   │
│  (UI)   │ ◀──── your data JSON ─── │ (OAuth + proxy) │ ◀──── account ────│ app.pacco... │
└─────────┘                         └────────────────┘                   └──────────────┘
```

Written in **TypeScript** end to end: the server compiles with `tsc`; the browser
UI bundles with `esbuild`; shared API types describe every response on both sides.

---

## What to reuse vs. replace

| Reuse as-is (the integration)              | Replace with your own              |
|--------------------------------------------|------------------------------------|
| `src/server.ts` — OAuth routes + proxy     | `src/client/` + `public/` — the UI |
| `src/lib/oauth.ts` — PKCE + tokens         | the set of endpoints you proxy     |
| `src/lib/pacco.ts` — authenticated calls   | the scopes you request             |
| `src/shared/types.ts` — Pacco API types    |                                    |

`src/lib/demoData.ts` exists only for the no-credentials preview (`DEMO_MODE`);
delete it and the `DEMO_MODE` branches in `src/server.ts` once you don't need it.

---

## Quick start

### Preview with sample data (no Pacco account needed)

```bash
pnpm install
pnpm demo
# open http://localhost:3000
```

`DEMO_MODE` serves fixtures (typed against the real API schemas) so you can see the
whole flow before requesting credentials.

### Connect a real Pacco account (OAuth)

1. **Request OAuth credentials from the Pacco team.** OAuth clients are currently
   provisioned by Pacco (admin-side) — you can't self-register an app yet. Ask Pacco
   for a **Client ID** and **Client Secret**, and give them the redirect URI you'll
   use so they can register it for your client:

   ```
   http://localhost:3000/auth/callback
   ```

2. **Configure:**

   ```bash
   cp .env.example .env
   ```

   Fill in `PACCO_CLIENT_ID`, `PACCO_CLIENT_SECRET`, and a random `SESSION_SECRET`.
   `PACCO_REDIRECT_URI` must exactly match the redirect URI Pacco registered for your client.

3. **Run** (`pnpm start` builds the server + UI, then serves):

   ```bash
   pnpm install
   pnpm start
   # open http://localhost:3000 → "Connect with Pacco"
   ```

---

## How the OAuth flow works

OAuth 2.1 **authorization-code flow with PKCE** (S256). The key idea: the browser
only ever bounces the user between **your app** and **Pacco's consent screen** — the
secret-bearing token exchange happens **server-to-server**, so tokens never touch
the browser.

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant App as Your app<br/>(this server)
    participant Pacco as Pacco

    Note over B,App: 1 · Start the connection
    B->>App: GET /auth/login
    App->>App: create PKCE verifier + challenge + state<br/>(saved in the session)
    App-->>B: redirect to Pacco /oauth/authorize<br/>(client_id, scope, state, code_challenge)

    Note over B,Pacco: 2 · User approves on Pacco
    B->>Pacco: open consent screen, sign in, Approve
    Pacco-->>B: redirect back to /auth/callback?code&state<br/>(code is single-use, short-lived)

    Note over B,App: 3 · Exchange the code (server-side)
    B->>App: GET /auth/callback?code&state
    App->>App: check state matches the session
    App->>Pacco: POST /api/v1/oauth/token<br/>code + code_verifier + client_id/secret
    Pacco-->>App: access_token (pacco_oat_, ~1h) + refresh_token
    App-->>B: redirect to the dashboard (session cookie only)

    Note over B,App: 4 · Read data through your server
    B->>App: GET /api/galleries
    App->>Pacco: GET /api/v1/galleries (Bearer access_token)
    Pacco-->>App: data
    App-->>B: JSON for the UI
```

When the access token expires, the app refreshes it with the refresh token
(`src/server.ts` does this automatically). Refresh tokens **rotate on use** —
replaying an old one revokes the whole grant, so always keep the newest one.
`POST /auth/logout` revokes the token and clears the session.

Endpoints this example reads (from the [OpenAPI spec](https://app.pacco.studio/api/v1/docs)):

| Purpose   | Method & path                  | Scope            |
|-----------|--------------------------------|------------------|
| Account   | `GET /api/v1/me`               | `account:read`   |
| Galleries | `GET /api/v1/galleries`        | `galleries:read` |
| Orders    | `GET /api/v1/orders`           | `orders:read`    |
| Analytics | `GET /api/v1/analytics/events` | `analytics:read` |

List endpoints use cursor pagination (`{ data, has_more, next_cursor }`); the typed
`apiList()` in `src/lib/pacco.ts` walks the cursor for you.

---

## Adapting this for your app

1. **Pick your scopes** — edit `PACCO_SCOPES` in `.env`. The full set Pacco supports
   also includes `images:read/write`, `galleries:write`, `clients:read/write`, and
   `webhooks:read/write`.
2. **Add the calls you need** — `src/lib/pacco.ts` exposes typed `apiGet<T>()` and
   `apiList<T>()`. Add backend routes that call them (see the `/api/*` handlers in
   `src/server.ts`) and keep tokens server-side. Add response types to
   `src/shared/types.ts`.
3. **Bring your own UI** — replace `src/client/` (and `public/`) with whatever
   framework you use; have it call your backend routes.
4. **Productionize** — serve over HTTPS, set `cookie.secure = true`, and swap the
   in-memory session for a persistent store (Redis, a database, etc.).

---

## Project layout

```
pacco-connect-example/
├── src/
│   ├── server.ts          Express app: OAuth routes, API proxy, static hosting
│   ├── config.ts          env-driven configuration
│   ├── lib/
│   │   ├── oauth.ts        PKCE + token exchange / refresh / revoke
│   │   ├── pacco.ts        authenticated, typed GET + cursor pagination
│   │   └── demoData.ts     sample data for DEMO_MODE (optional)
│   ├── shared/
│   │   └── types.ts        Pacco API types — shared by server + UI
│   ├── client/
│   │   └── app.ts          example dashboard (bundled to public/app.js)
│   └── types/
│       └── express-session.d.ts   session field typing
├── public/
│   ├── index.html
│   ├── styles.css
│   └── app.js             ← generated by esbuild (gitignored)
├── dist/                  ← generated by tsc (gitignored)
├── tsconfig.json          server build (NodeNext)
├── tsconfig.client.json   UI type-check (DOM)
├── .env.example
├── package.json
└── LICENSE
```

The frontend only talks to its own backend, so there are **no browser CORS issues**
with the Pacco API.

---

## Configuration

| Variable               | Description                                                         |
|------------------------|---------------------------------------------------------------------|
| `PACCO_CLIENT_ID`      | OAuth client ID from your Pacco app                                 |
| `PACCO_CLIENT_SECRET`  | OAuth client secret                                                 |
| `PACCO_REDIRECT_URI`   | Must match the redirect URI Pacco registered for your client        |
| `PACCO_SCOPES`         | Space-separated scopes (default: account/galleries/orders/analytics read) |
| `PACCO_BASE_URL`       | Pacco host (default `https://app.pacco.studio`)                     |
| `SESSION_SECRET`       | Secret used to sign the session cookie                              |
| `PORT`                 | Port to run on (default `3000`)                                     |
| `DEMO_MODE`            | `1` to serve sample data and skip OAuth                             |

`GET /api/diagnostics` reports whether Pacco is reachable from your server, the
detected API version, and whether credentials are configured — handy while wiring up.

---

## Scripts

| Command              | What it does                                            |
|----------------------|---------------------------------------------------------|
| `pnpm start`         | Build (server + UI) and run on `PORT`                   |
| `pnpm dev`           | Build the UI once, then run the server with `tsx` watch |
| `pnpm dev:client`    | Rebuild the UI on change (run alongside `dev`)          |
| `pnpm demo`          | Sample data, no OAuth (`DEMO_MODE=1`, via `tsx`)        |
| `pnpm build`         | Compile the server (`tsc`) and bundle the UI (`esbuild`)|
| `pnpm typecheck`     | Type-check the server and the UI                        |

Toolchain: **TypeScript** (`tsc` for the server → `dist/`, `esbuild` for the browser
script → `public/app.js`). Requires **Node 18+** and **pnpm 8+** (or run
`corepack enable` to get pnpm). `pnpm dev` uses `tsx`; `pnpm demo` uses `cross-env`
so it works on Windows too.

---

## Notes

- **Money units.** Pacco bills via Stripe, so amounts are treated as **minor units
  (cents)** and divided by 100 for display. If your account returns major units, set
  `MONEY_IN_CENTS = false` at the top of `src/client/app.ts`.
- **Gallery covers.** The API doesn't expose direct image URLs, so the example uses a
  colored placeholder (initial + gradient) rather than the real photo.
- **Security.** Read-only by design; tokens never reach the browser. Keep your client
  secret server-side and out of version control (`.env` is gitignored).

## License

MIT — see [LICENSE](./LICENSE). The copyright line is a placeholder; change it to suit.
