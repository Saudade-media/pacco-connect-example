// Configuration, loaded once from the environment (.env via dotenv).
import "dotenv/config";

export interface PaccoConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scopes: string;
}

const truthy = (value: string | undefined): boolean =>
  ["1", "true", "yes"].includes(String(value).toLowerCase());

export const config: PaccoConfig = {
  baseUrl: process.env.PACCO_BASE_URL || "https://app.pacco.studio",
  clientId: process.env.PACCO_CLIENT_ID || "",
  clientSecret: process.env.PACCO_CLIENT_SECRET || "",
  redirectUri: process.env.PACCO_REDIRECT_URI || "http://localhost:3000/auth/callback",
  scopes: process.env.PACCO_SCOPES || "account:read galleries:read orders:read analytics:read",
};

/** When true, the app serves sample data and skips OAuth entirely. */
export const DEMO_MODE = truthy(process.env.DEMO_MODE);

export const PORT = Number(process.env.PORT) || 3000;

/** Whether OAuth client credentials are present (false → only DEMO_MODE works). */
export const credentialsConfigured = Boolean(config.clientId && config.clientSecret);
