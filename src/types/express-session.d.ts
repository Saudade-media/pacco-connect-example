// Teach express-session about the fields we store on the session: the active
// tokens, and the short-lived PKCE state held between /auth/login and /auth/callback.
import "express-session";
import type { StoredTokens } from "../lib/oauth.js";

declare module "express-session" {
  interface SessionData {
    tokens?: StoredTokens;
    oauth?: { verifier: string; state: string };
  }
}
