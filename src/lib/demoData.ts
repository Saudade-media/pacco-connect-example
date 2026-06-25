// ──────────────────────────────────────────────────────────────────────────
// Sample data for DEMO_MODE. Typed against the same Pacco API interfaces the
// real responses use, so the dashboard renders identically either way.
//
// Money is in MINOR units (cents), matching Pacco's Stripe-based billing; the
// frontend divides by 100 for display.
//
// Optional: used only when DEMO_MODE=1. Delete this file and the DEMO_MODE
// branches in server.ts if you don't need the no-credentials preview.
// ──────────────────────────────────────────────────────────────────────────

import type {
  Account,
  GalleryListItem,
  Order,
  OrderStatus,
  PurchaseType,
  AnalyticsEvent,
  AnalyticsEventType,
} from "../shared/types.js";

const DAY = 86_400_000;
const now = Date.now();
const iso = (msAgo: number): string => new Date(now - msAgo).toISOString();

export const account: Account = {
  id: "acct_9f2c1a7b40e5",
  email: "studio@saudade.studio",
  first_name: "Mara",
  last_name: "Saudade",
  subdomain: "saudade",
  custom_domain: "gallery.saudade.studio",
  custom_domain_verified: true,
  default_currency: "EUR",
  plan: "pro",
  created_at: iso(540 * DAY),
};

export const galleries: GalleryListItem[] = [
  {
    id: "65a1f0c2e1b4a9d3c7f10a21", name: "Elena & Tomás — Wedding",
    slug: "elena-tomas-wedding", description: "Coastal ceremony at Cascais, golden hour portraits and the late-night party.",
    type: "paid", image_count: 412, views: 3187, cover_image_id: "img_a1",
    has_completed_orders: true, created_at: iso(38 * DAY), updated_at: iso(9 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a22", name: "Atelier Norra — Lookbook SS26",
    slug: "atelier-norra-ss26", description: "Spring/Summer 2026 campaign for Atelier Norra.",
    type: "selective", image_count: 96, views: 1442, cover_image_id: "img_b2",
    has_completed_orders: true, created_at: iso(26 * DAY), updated_at: iso(4 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a23", name: "Lisbon Marathon 2026",
    slug: "lisbon-marathon-2026", description: "Finish-line and course coverage. Searchable by bib number.",
    type: "public", image_count: 2840, views: 19204, cover_image_id: null,
    has_completed_orders: true, created_at: iso(19 * DAY), updated_at: iso(2 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a24", name: "The Vasconcelos Family",
    slug: "vasconcelos-family", description: "Autumn family session in Sintra.",
    type: "private", image_count: 58, views: 211, cover_image_id: "img_d4",
    has_completed_orders: false, created_at: iso(12 * DAY), updated_at: iso(12 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a25", name: "Cafe Mira — Brand Shoot",
    slug: "cafe-mira-brand", description: "Interiors, menu and team headshots for Café Mira.",
    type: "paid", image_count: 134, views: 884, cover_image_id: "img_e5",
    has_completed_orders: true, created_at: iso(8 * DAY), updated_at: iso(1 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a26", name: "Júlia — Newborn",
    slug: "julia-newborn", description: "Studio newborn session, 10 days new.",
    type: "private", image_count: 47, views: 96, cover_image_id: "img_f6",
    has_completed_orders: false, created_at: iso(5 * DAY), updated_at: iso(5 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a27", name: "Porto Jazz Festival — Night 2",
    slug: "porto-jazz-night-2", description: "Stage and crowd photography, main stage acts.",
    type: "selective", image_count: 318, views: 2566, cover_image_id: "img_g7",
    has_completed_orders: true, created_at: iso(3 * DAY), updated_at: iso(1 * DAY),
  },
  {
    id: "65a1f0c2e1b4a9d3c7f10a28", name: "Inês & Rui — Engagement",
    slug: "ines-rui-engagement", description: "Sunset engagement session along the Douro.",
    type: "paid", image_count: 71, views: 402, cover_image_id: "img_h8",
    has_completed_orders: false, created_at: iso(1 * DAY), updated_at: iso(6 * 3_600_000),
  },
];

const galleryById: Record<string, GalleryListItem> = Object.fromEntries(
  galleries.map((g) => [g.id, g])
);

// [galleryId, status, amount(cents), purchaseType, customerEmail, daysAgo]
type OrderSeed = [string, OrderStatus, number, PurchaseType, string, number];
const orderSeeds: OrderSeed[] = [
  ["65a1f0c2e1b4a9d3c7f10a21", "completed", 24500, "full_gallery", "elena.tomas@example.com", 1],
  ["65a1f0c2e1b4a9d3c7f10a23", "completed", 1500, "selective_photos", "runner.342@example.com", 2],
  ["65a1f0c2e1b4a9d3c7f10a23", "completed", 1500, "selective_photos", "bib1187@example.com", 2],
  ["65a1f0c2e1b4a9d3c7f10a25", "completed", 18000, "full_gallery", "hello@cafemira.pt", 3],
  ["65a1f0c2e1b4a9d3c7f10a22", "completed", 9000, "selective_photos", "studio@ateliernorra.se", 4],
  ["65a1f0c2e1b4a9d3c7f10a27", "completed", 4200, "selective_photos", "press@portojazz.pt", 6],
  ["65a1f0c2e1b4a9d3c7f10a23", "completed", 1500, "selective_photos", "marta.l@example.com", 7],
  ["65a1f0c2e1b4a9d3c7f10a21", "completed", 6000, "selective_photos", "guest.party@example.com", 10],
  ["65a1f0c2e1b4a9d3c7f10a25", "refunded", 18000, "full_gallery", "old.lead@example.com", 14],
  ["65a1f0c2e1b4a9d3c7f10a23", "pending", 1500, "selective_photos", "late.runner@example.com", 0],
  ["65a1f0c2e1b4a9d3c7f10a27", "failed", 4200, "selective_photos", "declined.card@example.com", 1],
  ["65a1f0c2e1b4a9d3c7f10a22", "completed", 12000, "selective_photos", "buyer@boutique.example", 16],
];

export const orders: Order[] = orderSeeds.map(([galleryId, status, amount, type, email, daysAgo], i) => {
  const isSelective = type === "selective_photos";
  const photoCount = isSelective ? 3 + (i % 4) : galleryById[galleryId].image_count;
  return {
    id: `ord_${(i + 1).toString().padStart(4, "0")}f3a9c2`,
    gallery_id: galleryId,
    status,
    amount_paid: amount,
    currency: "EUR",
    tax_amount: Math.round(amount * 0.23),
    customer_email: email,
    purchase_type: type,
    selected_photo_ids: isSelective
      ? Array.from({ length: photoCount }, (_, n) => `img_${galleryId.slice(-3)}_${n + 1}`)
      : [],
    photo_breakdown: isSelective
      ? {
          base_count: 1, additional_count: photoCount - 1, total_count: photoCount,
          base_price: 1500, additional_price: (photoCount - 1) * 900, total_price: amount,
        }
      : null,
    receipt_url: status === "completed" ? "https://pay.stripe.com/receipts/demo_receipt" : null,
    hosted_invoice_url: status === "completed" ? "https://invoice.stripe.com/i/demo_invoice" : null,
    created_at: iso(daysAgo * DAY + (i % 12) * 3_600_000),
  };
});

const EVENT_TYPES: AnalyticsEventType[] = ["gallery_view", "image_view", "download", "share"];
const PLACES: [string, string][] = [
  ["PT", "Lisbon"], ["PT", "Porto"], ["ES", "Madrid"], ["FR", "Paris"],
  ["SE", "Stockholm"], ["GB", "London"], ["DE", "Berlin"], ["US", "New York"],
  ["BR", "São Paulo"], ["NL", "Amsterdam"],
];
const REFERRERS: (string | null)[] = [
  "https://www.instagram.com/", "https://www.google.com/", null,
  "https://gallery.saudade.studio/", "https://www.facebook.com/", "https://t.co/",
];

export const analytics: AnalyticsEvent[] = Array.from({ length: 36 }, (_, i) => {
  const g = galleries[i % galleries.length];
  const type = EVENT_TYPES[(i * 3 + 1) % EVENT_TYPES.length];
  const [country, city] = PLACES[i % PLACES.length];
  const isImage = type === "image_view" || type === "download";
  return {
    id: `evt_${(i + 1).toString().padStart(4, "0")}b7d1`,
    type,
    gallery_id: g.id,
    gallery_name: g.name,
    image_id: isImage ? `img_${g.id.slice(-3)}_${(i % 20) + 1}` : null,
    visitor_id: `vis_${((i * 7) % 14) + 1}`,
    country,
    city,
    download_type: type === "download" ? (i % 5 === 0 ? "gallery" : "image") : null,
    referrer: REFERRERS[i % REFERRERS.length],
    duration: type === "gallery_view" ? 30 + ((i * 17) % 240) : null,
    created_at: iso(i * 4_200_000),
  };
});

export function buildDemoData(): {
  account: Account;
  galleries: GalleryListItem[];
  orders: Order[];
  analytics: AnalyticsEvent[];
} {
  return { account, galleries, orders, analytics };
}
