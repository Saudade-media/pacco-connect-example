// ──────────────────────────────────────────────────────────────────────────
// Pacco OAuth 2.1 (authorization code + PKCE) helpers.
//
// Flow, end to end:
//   1. /auth/login    → build an authorize URL with a PKCE challenge + state,
//                       redirect the user to Pacco's consent screen.
//   2. /auth/callback → Pacco redirects back with ?code & ?state. Verify state,
//                       then exchange the code (+ the original PKCE verifier)
//                       for an access + refresh token.
//   3. Later API calls use the access token; when it expires we refresh it.
//
// Endpoints (from the Pacco OpenAPI spec):
//   authorize : <baseUrl>/oauth/authorize
//   token     : <baseUrl>/api/v1/oauth/token
//   revoke    : <baseUrl>/api/v1/oauth/revoke
// ──────────────────────────────────────────────────────────────────────────

import crypto from "node:crypto";
import type { PaccoConfig } from "../config.js";
import type { OAuthTokenResponse } from "../shared/types.js";

/** Tokens we keep in the server-side session for an authenticated user. */
export interface StoredTokens {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number; // epoch ms
  scope: string;
}

/** Thrown when the token endpoint rejects a request (RFC 6749 error shape). */
export class OAuthRequestError extends Error {
  constructor(
    message: string,
    public readonly oauthError: string,
    public readonly status: number
  ) {
    super(message);
    this.name = "OAuthRequestError";
  }
}

const base64url = (buf: Buffer): string =>
  buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

/**
 * Create a PKCE verifier/challenge pair (S256). The verifier is a high-entropy
 * random string kept on the server (in the session); the challenge is its
 * SHA-256 hash and is the only part placed in the authorize URL.
 */
export function generatePkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(crypto.randomBytes(32)); // 43 chars, within the 43–128 spec range
  const challenge = base64url(crypto.createHash("sha256").update(verifier).digest());
  return { verifier, challenge };
}

/** Opaque anti-CSRF value echoed back on the callback. */
export function randomState(): string {
  return base64url(crypto.randomBytes(16));
}

/** Build the URL we redirect the browser to so the user can authorize the app. */
export function buildAuthorizeUrl(
  config: PaccoConfig,
  { state, challenge }: { state: string; challenge: string }
): string {
  const url = new URL("/oauth/authorize", config.baseUrl);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: config.clientId,
    redirect_uri: config.redirectUri,
    scope: config.scopes,
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  return url.toString();
}

/**
 * POST the token endpoint with form-encoded params and normalize the result.
 * Pacco's token endpoint speaks RFC 6749 ({ error, error_description }).
 */
async function postToken(
  config: PaccoConfig,
  params: Record<string, string>
): Promise<OAuthTokenResponse> {
  const res = await fetch(new URL("/api/v1/oauth/token", config.baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body: new URLSearchParams(params).toString(),
  });

  let body: Partial<OAuthTokenResponse> & { error?: string; error_description?: string } = {};
  try {
    body = (await res.json()) as typeof body;
  } catch {
    /* non-JSON error body — leave as {} */
  }

  if (!res.ok) {
    throw new OAuthRequestError(
      body.error_description || body.error || `Token request failed (HTTP ${res.status})`,
      body.error || "request_failed",
      res.status
    );
  }
  return body as OAuthTokenResponse;
}

/** Exchange an authorization code (+ PKCE verifier) for tokens. */
export function exchangeCodeForToken(
  config: PaccoConfig,
  { code, codeVerifier }: { code: string; codeVerifier: string }
): Promise<OAuthTokenResponse> {
  return postToken(config, {
    grant_type: "authorization_code",
    code,
    redirect_uri: config.redirectUri,
    code_verifier: codeVerifier,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
}

/** Trade a refresh token for a fresh access token. */
export function refreshAccessToken(
  config: PaccoConfig,
  { refreshToken }: { refreshToken: string }
): Promise<OAuthTokenResponse> {
  return postToken(config, {
    grant_type: "refresh_token",
    refresh_token: refreshToken,
    client_id: config.clientId,
    client_secret: config.clientSecret,
  });
}

/** Best-effort token revocation (RFC 7009). Never throws — logout must always succeed. */
export async function revokeToken(
  config: PaccoConfig,
  { token }: { token?: string }
): Promise<void> {
  if (!token) return;
  try {
    await fetch(new URL("/api/v1/oauth/revoke", config.baseUrl), {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        token,
        client_id: config.clientId,
        client_secret: config.clientSecret,
      }).toString(),
    });
  } catch {
    /* ignore — revocation is idempotent and best-effort */
  }
}

/** Convert an `expires_in` (seconds) into an absolute epoch-ms expiry with a safety skew. */
export function expiryFromNow(expiresInSeconds: number, skewSeconds = 60): number {
  const seconds = Number(expiresInSeconds) || 3600;
  return Date.now() + Math.max(0, seconds - skewSeconds) * 1000;
}
