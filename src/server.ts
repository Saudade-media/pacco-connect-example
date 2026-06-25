// ──────────────────────────────────────────────────────────────────────────
// Pacco Connect — reference integration server.
//
// A minimal, production-shaped example of how an external app connects to a
// Pacco account and reads its data. The reusable integration lives in this
// file plus lib/; the UI under public/ is only an example you can replace.
//
// Responsibilities:
//   • Serve the example dashboard frontend (public/).
//   • Run the "Connect with Pacco" OAuth 2.1 + PKCE flow.
//   • Proxy read-only Pacco API calls using the session's access token,
//     transparently refreshing it when it expires (no CORS in the browser).
//   • Optionally serve realistic SAMPLE data (DEMO_MODE=1) so the UI can be
//     explored without registering an OAuth app.
//
// Tokens live only in the server-side session; the browser never sees them.
// ──────────────────────────────────────────────────────────────────────────

import path from "node:path";
import { fileURLToPath } from "node:url";
import express, { type Request, type Response, type RequestHandler } from "express";
import session from "express-session";

import { config, DEMO_MODE, PORT, credentialsConfigured } from "./config.js";
import {
  generatePkcePair,
  randomState,
  buildAuthorizeUrl,
  exchangeCodeForToken,
  refreshAccessToken,
  revokeToken,
  expiryFromNow,
} from "./lib/oauth.js";
import { apiGet, apiList } from "./lib/pacco.js";
import { buildDemoData } from "./lib/demoData.js";
import type { OAuthTokenResponse, Account, GalleryListItem, Order, AnalyticsEvent } from "./shared/types.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.disable("x-powered-by");
app.use(express.json());
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-insecure-secret-change-me";

app.use(
  session({
    name: "pacco_connect.sid",
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax", // lets the session cookie ride along on the OAuth redirect back
      secure: false, // set true behind HTTPS in production
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

// ── Helpers ────────────────────────────────────────────────────────────────

const isConnected = (req: Request): boolean => DEMO_MODE || Boolean(req.session.tokens?.accessToken);

/** Attach the latest tokens to the session. */
function storeTokens(req: Request, tokenResponse: OAuthTokenResponse): void {
  req.session.tokens = {
    accessToken: tokenResponse.access_token,
    refreshToken: tokenResponse.refresh_token || req.session.tokens?.refreshToken,
    expiresAt: expiryFromNow(tokenResponse.expires_in),
    scope: tokenResponse.scope || config.scopes,
  };
}

/** Return a non-expired access token, refreshing it first if needed. Throws if not connected. */
async function getValidAccessToken(req: Request): Promise<string> {
  const tokens = req.session.tokens;
  if (!tokens?.accessToken) {
    throw Object.assign(new Error("Not connected"), { code: "UNAUTHORIZED" });
  }
  if (tokens.expiresAt && Date.now() < tokens.expiresAt) {
    return tokens.accessToken;
  }
  // Access token expired (or unknown expiry) — try a refresh.
  if (tokens.refreshToken) {
    const refreshed = await refreshAccessToken(config, { refreshToken: tokens.refreshToken });
    storeTokens(req, refreshed);
    return refreshed.access_token;
  }
  return tokens.accessToken; // last resort; the call may still 401 and be handled below
}

interface CallResult {
  ok: boolean;
  status: number;
  code?: string;
}

/**
 * Run a Pacco API call with one automatic refresh-and-retry if the access
 * token has been rejected. `doCall(token)` resolves to the normalized result
 * from lib/pacco.ts.
 */
async function withRefresh<R extends CallResult>(
  req: Request,
  doCall: (accessToken: string) => Promise<R>
): Promise<R> {
  let token = await getValidAccessToken(req);
  let result = await doCall(token);

  const unauthorized = result.status === 401 || result.code === "TOKEN_EXPIRED";
  if (unauthorized && req.session.tokens?.refreshToken) {
    try {
      const refreshed = await refreshAccessToken(config, {
        refreshToken: req.session.tokens.refreshToken,
      });
      storeTokens(req, refreshed);
      token = refreshed.access_token;
      result = await doCall(token);
    } catch {
      delete req.session.tokens; // refresh failed — force a reconnect
    }
  }
  return result;
}

/** Map an internal/API failure onto a clean JSON error for the frontend. */
function sendApiError(res: Response, result: { status: number; code?: string; data?: unknown }): void {
  const status = result.status >= 400 ? result.status : 502;
  const body = result.data as { error?: string; code?: string } | null | undefined;
  res.status(status).json({
    error: body?.error || "Upstream request to Pacco failed.",
    code: result.code || body?.code || "UPSTREAM_ERROR",
  });
}

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));
const errorCode = (err: unknown): string =>
  (typeof err === "object" && err && "code" in err ? String((err as { code?: unknown }).code) : "") || "UNAUTHORIZED";

// ── OAuth routes ─────────────────────────────────────────────────────────────

app.get("/auth/login", (req: Request, res: Response) => {
  if (DEMO_MODE) return res.redirect("/?demo=1");
  if (!credentialsConfigured) {
    return res
      .status(500)
      .send(
        "OAuth is not configured. Set PACCO_CLIENT_ID and PACCO_CLIENT_SECRET in .env, " +
          "or run the demo with DEMO_MODE=1 (pnpm demo)."
      );
  }

  const { verifier, challenge } = generatePkcePair();
  const state = randomState();
  req.session.oauth = { verifier, state };

  res.redirect(buildAuthorizeUrl(config, { state, challenge }));
});

app.get("/auth/callback", async (req: Request, res: Response) => {
  const { code, state, error, error_description } = req.query;

  if (error) {
    return res.redirect(`/?error=${encodeURIComponent(String(error_description || error))}`);
  }
  const pending = req.session.oauth;
  if (!code || !state || !pending || state !== pending.state) {
    return res.redirect("/?error=" + encodeURIComponent("Invalid or expired authorization state."));
  }

  try {
    const tokenResponse = await exchangeCodeForToken(config, {
      code: String(code),
      codeVerifier: pending.verifier,
    });
    storeTokens(req, tokenResponse);
    delete req.session.oauth;
    res.redirect("/?connected=1");
  } catch (err) {
    res.redirect("/?error=" + encodeURIComponent(errorMessage(err) || "Token exchange failed."));
  }
});

app.post("/auth/logout", async (req: Request, res: Response) => {
  const token = req.session.tokens?.accessToken;
  if (token && !DEMO_MODE) await revokeToken(config, { token });
  req.session.destroy(() => res.json({ ok: true }));
});

// ── Session + diagnostics ────────────────────────────────────────────────────

app.get("/api/session", (req: Request, res: Response) => {
  res.json({
    connected: isConnected(req),
    demo: DEMO_MODE,
    scopes: (req.session.tokens?.scope || config.scopes).split(/\s+/).filter(Boolean),
    credentialsConfigured,
  });
});

// Server-side reachability + config check — handy when wiring up a real app.
app.get("/api/diagnostics", async (_req: Request, res: Response) => {
  let reachable = false;
  let version: string | null = null;
  try {
    const r = await fetch(new URL("/api/v1/ping", config.baseUrl));
    const body = (await r.json().catch(() => ({}))) as { ok?: boolean; version?: string };
    reachable = r.ok && body.ok === true;
    version = body.version ?? null;
  } catch {
    /* network error → reachable stays false */
  }
  res.json({
    pacco_reachable: reachable,
    pacco_version: version,
    base_url: config.baseUrl,
    redirect_uri: config.redirectUri,
    scopes: config.scopes,
    credentials_configured: credentialsConfigured,
    demo_mode: DEMO_MODE,
  });
});

// ── Data proxy (read-only) ───────────────────────────────────────────────────

const demo = buildDemoData();

app.get("/api/me", async (req: Request, res: Response) => {
  if (DEMO_MODE) return res.json(demo.account);
  try {
    const result = await withRefresh(req, (token) => apiGet<Account>(config.baseUrl, token, "/me"));
    if (!result.ok) return sendApiError(res, result);
    res.json(result.data);
  } catch (err) {
    res.status(401).json({ error: errorMessage(err), code: errorCode(err) });
  }
});

type QueryFn = (req: Request) => Record<string, string | undefined>;

/** Shared handler for the cursor-paginated list endpoints. */
function listRoute<T>(pathname: string, demoItems: T[], query: QueryFn = () => ({})): RequestHandler {
  return async (req, res) => {
    if (DEMO_MODE) return res.json({ data: demoItems });
    try {
      const result = await withRefresh(req, (token) =>
        apiList<T>(config.baseUrl, token, pathname, { query: query(req), max: 100 })
      );
      if (!result.ok) return sendApiError(res, result);
      res.json({ data: result.items });
    } catch (err) {
      res.status(401).json({ error: errorMessage(err), code: errorCode(err) });
    }
  };
}

app.get("/api/galleries", listRoute<GalleryListItem>("/galleries", demo.galleries));
app.get(
  "/api/orders",
  listRoute<Order>("/orders", demo.orders, (req) => ({ status: req.query.status as string | undefined }))
);
app.get(
  "/api/analytics",
  listRoute<AnalyticsEvent>("/analytics/events", demo.analytics, (req) => ({
    type: req.query.type as string | undefined,
    gallery_id: req.query.gallery_id as string | undefined,
  }))
);

// ── Static frontend ──────────────────────────────────────────────────────────

app.use(express.static(path.resolve(__dirname, "../public")));

app.listen(PORT, () => {
  const mode = DEMO_MODE ? "DEMO (sample data, no OAuth)" : "LIVE (Connect with Pacco)";
  console.log(`\n  Pacco Connect example running → http://localhost:${PORT}`);
  console.log(`  Mode: ${mode}`);
  if (!DEMO_MODE && !credentialsConfigured) {
    console.log("  ⚠  PACCO_CLIENT_ID / PACCO_CLIENT_SECRET not set — copy .env.example to .env,");
    console.log("     or run `pnpm demo` to preview with sample data.");
  }
  if (!DEMO_MODE && !process.env.SESSION_SECRET) {
    console.log("  ⚠  SESSION_SECRET not set — signing sessions with an insecure dev default;");
    console.log("     set a long random SESSION_SECRET in .env before deploying.");
  }
  console.log("");
});
