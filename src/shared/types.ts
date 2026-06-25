// ──────────────────────────────────────────────────────────────────────────
// Pacco API types — the subset this example uses, mirroring the OpenAPI
// schemas at https://app.pacco.studio/api/v1/docs.
//
// Shared by the server (proxy) and the browser UI so a single source of truth
// describes every response. Add more fields/resources here as you need them.
// ──────────────────────────────────────────────────────────────────────────

export type GalleryType = "public" | "private" | "paid" | "selective";
export type OrderStatus = "pending" | "completed" | "failed" | "refunded";
export type PurchaseType = "full_gallery" | "selective_photos";
export type AnalyticsEventType = "gallery_view" | "image_view" | "download" | "share";

/** `GET /api/v1/me` */
export interface Account {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  subdomain: string;
  custom_domain: string | null;
  custom_domain_verified: boolean;
  default_currency: string;
  plan: string;
  created_at: string;
}

/** Item shape from `GET /api/v1/galleries` */
export interface GalleryListItem {
  id: string;
  name: string;
  slug: string;
  description: string;
  type: GalleryType;
  image_count: number;
  views: number;
  cover_image_id: string | null;
  has_completed_orders: boolean;
  created_at: string;
  updated_at: string;
}

export interface PhotoBreakdown {
  base_count: number;
  additional_count: number;
  total_count: number;
  base_price: number;
  additional_price: number;
  total_price: number;
}

/** Item shape from `GET /api/v1/orders` */
export interface Order {
  id: string;
  gallery_id: string;
  status: OrderStatus;
  amount_paid: number; // minor units (cents)
  currency: string;
  tax_amount: number | null;
  customer_email: string | null;
  purchase_type: PurchaseType;
  selected_photo_ids: string[];
  photo_breakdown: PhotoBreakdown | null;
  receipt_url: string | null;
  hosted_invoice_url: string | null;
  created_at: string;
}

/** Item shape from `GET /api/v1/analytics/events` */
export interface AnalyticsEvent {
  id: string;
  type: AnalyticsEventType;
  gallery_id: string;
  gallery_name: string;
  image_id: string | null;
  visitor_id: string;
  country: string | null;
  city: string | null;
  download_type: "image" | "gallery" | null;
  referrer: string | null;
  duration: number | null;
  created_at: string;
}

/** Envelope returned by every cursor-paginated list endpoint. */
export interface Paginated<T> {
  data: T[];
  has_more: boolean;
  next_cursor: string | null;
}

/** Successful `POST /api/v1/oauth/token` response (RFC 6749). */
export interface OAuthTokenResponse {
  access_token: string;
  token_type: "Bearer";
  expires_in: number;
  refresh_token?: string;
  scope: string;
}

/** Stable, switchable error codes from the API-wide `{ error, code }` envelope. */
export type PaccoErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "BAD_REQUEST"
  | "CONFLICT"
  | "RATE_LIMITED"
  | "INTERNAL_ERROR"
  | "TOKEN_INVALID"
  | "TOKEN_EXPIRED"
  | "INSUFFICIENT_SCOPE"
  | "VALIDATION_ERROR";

export interface PaccoError {
  error: string;
  code: PaccoErrorCode;
}

/** Shape the server's own /api/session endpoint returns to the browser. */
export interface SessionInfo {
  connected: boolean;
  demo: boolean;
  scopes: string[];
  credentialsConfigured: boolean;
}
