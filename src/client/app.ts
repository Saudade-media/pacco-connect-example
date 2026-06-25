/* ──────────────────────────────────────────────────────────────────────────
   Pacco Connect — EXAMPLE dashboard UI (TypeScript, bundled by esbuild).

   This is just a sample front end to visualize the data — replace it with your
   own. The reusable integration is the backend: src/server.ts + src/lib/.
   This file talks only to the app's own backend (/api/*, /auth/*); the backend
   holds the OAuth tokens and proxies Pacco.

   Money amounts arrive in MINOR units (cents) to match Pacco's Stripe
   billing — see MONEY_IN_CENTS below.
   ────────────────────────────────────────────────────────────────────────── */

import type {
  Account,
  GalleryListItem,
  GalleryType,
  Order,
  OrderStatus,
  AnalyticsEvent,
  AnalyticsEventType,
  SessionInfo,
} from "../shared/types.js";

const MONEY_IN_CENTS = true; // flip to false if your Pacco account returns major units

type ViewId = "overview" | "galleries" | "orders" | "analytics";

interface AppState {
  session: SessionInfo;
  account: Account | null;
  galleries: GalleryListItem[];
  orders: Order[];
  analytics: AnalyticsEvent[];
  view: ViewId;
  loading: boolean;
}

const state: AppState = {
  session: { connected: false, demo: false, scopes: [], credentialsConfigured: true },
  account: null,
  galleries: [],
  orders: [],
  analytics: [],
  view: "overview",
  loading: false,
};

// ── DOM helpers ──────────────────────────────────────────────────────────────
const $ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document): T | null =>
  el.querySelector<T>(sel);
const $$ = <T extends Element = HTMLElement>(sel: string, el: ParentNode = document): T[] =>
  Array.from(el.querySelectorAll<T>(sel));
const root = (): HTMLElement => {
  const r = document.getElementById("root");
  if (!r) throw new Error("#root element is missing");
  return r;
};

const esc = (v: unknown): string =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );

interface FetchError extends Error {
  status?: number;
  code?: string;
}

async function getJSON<T>(path: string): Promise<T> {
  const res = await fetch(path, { headers: { Accept: "application/json" } });
  const body: unknown = await res.json().catch(() => ({}));
  if (!res.ok) {
    const b = body as { error?: string; code?: string };
    const err: FetchError = new Error(b.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = b.code;
    throw err;
  }
  return body as T;
}

// ── Formatters ───────────────────────────────────────────────────────────────
const fmtMoney = (amount: number, currency = "EUR"): string => {
  const value = MONEY_IN_CENTS ? (Number(amount) || 0) / 100 : Number(amount) || 0;
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`;
  }
};
const fmtNum = (n: number): string => new Intl.NumberFormat().format(Number(n) || 0);
const fmtCompact = (n: number): string =>
  new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(Number(n) || 0);

const fmtDate = (s: string): string => {
  const d = new Date(s);
  return Number.isNaN(d.getTime())
    ? "—"
    : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
};
const fmtRelative = (s: string): string => {
  const d = new Date(s).getTime();
  if (Number.isNaN(d)) return "—";
  const mins = Math.round((Date.now() - d) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days}d ago`;
  return fmtDate(s);
};
const titleCase = (s: string): string =>
  String(s || "").replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

// Deterministic warm gradient from a string (for gallery cover placeholders).
function hueFromString(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
}
function coverGradient(seed: string): string {
  const h = hueFromString(seed || "pacco");
  const h2 = (h + 38) % 360;
  return `linear-gradient(135deg, hsl(${h} 55% 52%), hsl(${h2} 60% 38%))`;
}

const GALLERY_TYPE_BADGE: Record<GalleryType, string> = {
  public: "badge-info",
  private: "badge-outline",
  paid: "badge-success",
  selective: "badge-purple",
};
const ORDER_STATUS_BADGE: Record<OrderStatus, string> = {
  completed: "badge-success",
  pending: "badge-warning",
  failed: "badge-destructive",
  refunded: "badge-outline",
};
const EVENT_ICON: Record<AnalyticsEventType, string> = {
  gallery_view: "eye",
  image_view: "image",
  download: "download",
  share: "share",
};
const SCOPE_LABEL: Record<string, string> = {
  "account:read": "Read your account profile",
  "galleries:read": "Read your galleries",
  "orders:read": "Read your orders and revenue",
  "analytics:read": "Read your gallery analytics",
  "images:read": "Read images in your galleries",
  "clients:read": "Read your client share links",
  "webhooks:read": "Read your webhook endpoints",
};

// ── Icons (lucide-style, 24×24, currentColor) ───────────────────────────────
const I: Record<string, string> = {
  home: '<path d="M3 9.5 12 3l9 6.5V21a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/>',
  images: '<rect width="14" height="14" x="3" y="3" rx="2"/><path d="m3 14 4-4 5 5"/><path d="M21 17v2a2 2 0 0 1-2 2H7"/><circle cx="9" cy="8" r="1.4"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1V2l-2 1-2-1-2 1-2-1-2 1-2-1Z"/><path d="M8 7h8M8 11h8M8 15h5"/>',
  chart: '<path d="M3 3v18h18"/><rect x="7" y="11" width="3" height="6" rx="1"/><rect x="12" y="7" width="3" height="10" rx="1"/><rect x="17" y="13" width="3" height="4" rx="1"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
  image: '<rect width="18" height="18" x="3" y="3" rx="2"/><circle cx="9" cy="9" r="1.6"/><path d="m21 15-5-5L5 21"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M5 21h14"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  euro: '<path d="M15 7a5 5 0 1 0 0 10"/><path d="M5 10h7M5 14h7"/>',
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h2l2.4 12.4a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L21 7H5"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8.5 12 2.5 2.5 4.5-5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/>',
  spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
  pin: '<path d="M12 21s7-6.3 7-11a7 7 0 0 0-14 0c0 4.7 7 11 7 11Z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M3 9h18M8 2v4M16 2v4"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.5 2.5 15 0 18M12 3c-2.5 2.5-2.5 15 0 18"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.3M21 4v5h-5"/>',
  link: '<path d="M9 12a3 3 0 0 0 3 3h3a4 4 0 0 0 0-8h-1"/><path d="M15 12a3 3 0 0 0-3-3H9a4 4 0 0 0 0 8h1"/>',
};
const svg = (name: string, cls = ""): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${cls}">${I[name] || ""}</svg>`;

// ── Toasts ───────────────────────────────────────────────────────────────────
function toast(message: string, kind: "ok" | "err" = "ok"): void {
  const wrap = document.getElementById("toast");
  if (!wrap) return;
  const el = document.createElement("div");
  el.className = `toast ${kind === "err" ? "err" : "ok"}`;
  el.innerHTML = `${svg(kind === "err" ? "alert" : "checkCircle")}<span>${esc(message)}</span>`;
  wrap.appendChild(el);
  setTimeout(() => {
    el.style.transition = "opacity .3s ease";
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  }, 4200);
}

// ── Theme ────────────────────────────────────────────────────────────────────
function initTheme(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem("pacco-theme");
  } catch {
    /* private mode */
  }
  const prefersDark = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)").matches : false;
  const dark = saved ? saved === "dark" : prefersDark;
  document.documentElement.classList.toggle("dark", dark);
}
function toggleTheme(): void {
  const dark = document.documentElement.classList.toggle("dark");
  try {
    localStorage.setItem("pacco-theme", dark ? "dark" : "light");
  } catch {
    /* ignore */
  }
  const btn = $("#themeBtn");
  if (btn) btn.innerHTML = svg(dark ? "sun" : "moon");
}
const isDark = (): boolean => document.documentElement.classList.contains("dark");

// ── Boot ─────────────────────────────────────────────────────────────────────
async function boot(): Promise<void> {
  initTheme();
  handleQueryFlags();
  try {
    state.session = await getJSON<SessionInfo>("/api/session");
  } catch {
    state.session.connected = false;
  }
  if (state.session.connected) {
    renderDashboardShell();
    await loadData();
  } else {
    renderLanding();
  }
}

function handleQueryFlags(): void {
  const p = new URLSearchParams(location.search);
  const flags: [string, "ok" | "err"][] = [];
  if (p.get("connected")) flags.push(["Connected to Pacco.", "ok"]);
  const error = p.get("error");
  if (error) flags.push([decodeURIComponent(error), "err"]);
  if (flags.length) {
    history.replaceState({}, "", location.pathname);
    setTimeout(() => flags.forEach(([m, k]) => toast(m, k)), 60);
  }
}

// ── Data loading ─────────────────────────────────────────────────────────────
async function loadData(): Promise<void> {
  state.loading = true;
  renderView();

  const [me, gal, ord, ana] = await Promise.allSettled([
    getJSON<Account>("/api/me"),
    getJSON<{ data: GalleryListItem[] }>("/api/galleries"),
    getJSON<{ data: Order[] }>("/api/orders"),
    getJSON<{ data: AnalyticsEvent[] }>("/api/analytics"),
  ]);

  // If the account call is unauthorized, the connection is gone — back to landing.
  if (me.status === "rejected") {
    const reason = me.reason as FetchError;
    if (reason?.status === 401 || reason?.code === "UNAUTHORIZED") {
      state.session.connected = false;
      renderLanding();
      toast("Your Pacco connection expired. Please reconnect.", "err");
      return;
    }
  }

  state.account = me.status === "fulfilled" ? me.value : null;
  state.galleries = gal.status === "fulfilled" ? gal.value.data ?? [] : [];
  state.orders = ord.status === "fulfilled" ? ord.value.data ?? [] : [];
  state.analytics = ana.status === "fulfilled" ? ana.value.data ?? [] : [];

  const failed = [gal, ord, ana].filter((r) => r.status === "rejected").length;
  if (failed) toast(`${failed} data source(s) failed to load.`, "err");

  state.loading = false;
  updateAccountChip();
  renderView();
}

// ── Derived metrics ──────────────────────────────────────────────────────────
interface Metrics {
  galleries: number;
  images: number;
  views: number;
  revenue: number;
  currency: string;
  completedCount: number;
  ordersCount: number;
}
function metrics(): Metrics {
  const g = state.galleries;
  const completed = state.orders.filter((o) => o.status === "completed");
  const currency = completed[0]?.currency || state.account?.default_currency || "EUR";
  const revenue = completed.reduce((sum, o) => sum + (Number(o.amount_paid) || 0), 0);
  return {
    galleries: g.length,
    images: g.reduce((s, x) => s + (Number(x.image_count) || 0), 0),
    views: g.reduce((s, x) => s + (Number(x.views) || 0), 0),
    revenue,
    currency,
    completedCount: completed.length,
    ordersCount: state.orders.length,
  };
}

// ── Landing (not connected) ──────────────────────────────────────────────────
function renderLanding(): void {
  const scopes = state.session.scopes?.length
    ? state.session.scopes
    : ["account:read", "galleries:read", "orders:read", "analytics:read"];
  const noCreds = state.session.credentialsConfigured === false;

  root().innerHTML = `
    <div class="landing">
      <div class="card landing-card">
        <div class="brand-mark">P</div>
        <h1>Connect your Pacco account</h1>
        <p>This example links to a Pacco account using OAuth&nbsp;2.1 and reads your
           studio data — galleries, orders, and analytics — to display the dashboard.
           It never sees your password, and the access is read-only.</p>
        <div class="scopes">
          ${scopes.map((s) => `<div class="scope">${svg("check")}<span>${esc(SCOPE_LABEL[s] || s)}</span></div>`).join("")}
        </div>
        <a class="btn btn-primary btn-lg btn-block" href="/auth/login">
          ${svg("link")} Connect with Pacco
        </a>
        ${
          noCreds
            ? `<div class="landing-foot" style="color:hsl(var(--destructive))">
                 ${svg("alert")} OAuth credentials aren't set. Add <code>PACCO_CLIENT_ID</code> and
                 <code>PACCO_CLIENT_SECRET</code> to <code>.env</code>, or run <code>pnpm demo</code>.
               </div>`
            : `<div class="landing-foot">You'll be redirected to Pacco to approve access, then back here.
               <br/>Tip: run <code>pnpm demo</code> to preview with sample data.</div>`
        }
      </div>
      <button id="themeBtn" class="btn btn-icon btn-ghost" style="position:fixed;top:1rem;right:1rem"
        aria-label="Toggle theme">${svg(isDark() ? "sun" : "moon")}</button>
    </div>`;
  $("#themeBtn")?.addEventListener("click", toggleTheme);
}

// ── Dashboard shell ──────────────────────────────────────────────────────────
const NAV: [ViewId, string, string][] = [
  ["overview", "Overview", "home"],
  ["galleries", "Galleries", "images"],
  ["orders", "Orders", "receipt"],
  ["analytics", "Analytics", "chart"],
];

function renderDashboardShell(): void {
  root().innerHTML = `
    <div class="app">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <div class="brand-mark">P</div>
          <div>
            <div class="brand-name">Pacco</div>
            <div class="brand-sub">Connect example</div>
          </div>
        </div>
        <nav class="nav" id="nav">
          ${NAV.map(
            ([id, label, icon]) => `
            <button class="nav-item ${id === state.view ? "active" : ""}" data-view="${id}">
              ${svg(icon)}<span>${label}</span>
            </button>`
          ).join("")}
        </nav>
        <div class="sidebar-foot">
          <div class="account-chip" id="accountChip">
            <div class="avatar">·</div>
            <div class="meta"><div class="name">Loading…</div><div class="mail"></div></div>
          </div>
          <div class="row">
            <button id="themeBtn" class="btn btn-icon btn-outline" aria-label="Toggle theme">
              ${svg(isDark() ? "sun" : "moon")}
            </button>
            <button id="logoutBtn" class="btn btn-outline" style="flex:1">${svg("logout")} Disconnect</button>
          </div>
        </div>
      </aside>
      <div id="scrim"></div>
      <main class="main">
        <div class="topbar">
          <div class="row">
            <button class="btn btn-icon btn-ghost menu-btn" id="menuBtn" aria-label="Menu">${svg("menu")}</button>
            <div>
              <div class="page-title" id="pageTitle">Overview</div>
              <div class="page-sub" id="pageSub"></div>
            </div>
          </div>
          <button id="refreshBtn" class="btn btn-outline" aria-label="Refresh">${svg("refresh")} Refresh</button>
        </div>
        ${state.session.demo ? `<div class="demo-banner">${svg("spark")} Showing sample data (DEMO_MODE) — no account connected</div>` : ""}
        <div class="content" id="view"></div>
      </main>
    </div>`;

  $("#nav")?.addEventListener("click", (e: Event) => {
    const btn = (e.target as HTMLElement | null)?.closest<HTMLElement>(".nav-item");
    if (!btn) return;
    state.view = (btn.dataset.view as ViewId) || "overview";
    $$(".nav-item").forEach((n) => n.classList.toggle("active", n.dataset.view === state.view));
    closeSidebar();
    renderView();
  });
  $("#logoutBtn")?.addEventListener("click", disconnect);
  $("#themeBtn")?.addEventListener("click", toggleTheme);
  $("#refreshBtn")?.addEventListener("click", () => loadData());
  $("#menuBtn")?.addEventListener("click", () => $("#sidebar")?.classList.toggle("open"));
  $("#scrim")?.addEventListener("click", closeSidebar);
  updateAccountChip();
}
function closeSidebar(): void {
  $("#sidebar")?.classList.remove("open");
}

function initials(name: string): string {
  return (name.match(/\b\w/g) || ["P"]).slice(0, 2).join("").toUpperCase();
}

function updateAccountChip(): void {
  const chip = $("#accountChip");
  if (!chip) return;
  const a = state.account;
  const name = a ? [a.first_name, a.last_name].filter(Boolean).join(" ") || a.subdomain || "Pacco user" : "Loading…";
  chip.innerHTML = `
    <div class="avatar">${a ? esc(initials(name)) : "·"}</div>
    <div class="meta">
      <div class="name">${esc(name)}</div>
      <div class="mail">${esc(a?.email || "")}</div>
    </div>`;
}

const PAGE_SUB: Record<ViewId, string> = {
  overview: "A snapshot of your studio on Pacco.",
  galleries: "Every gallery in your account.",
  orders: "Sales and their payment status.",
  analytics: "Recent visitor activity across your galleries.",
};

function renderView(): void {
  const title = $("#pageTitle");
  const sub = $("#pageSub");
  if (title) title.textContent = NAV.find(([id]) => id === state.view)?.[1] || "Overview";
  if (sub) sub.textContent = PAGE_SUB[state.view] || "";

  const host = $("#view");
  if (!host) return;
  if (state.loading) {
    host.innerHTML = skeleton(state.view);
    return;
  }
  if (state.view === "overview") host.innerHTML = viewOverview();
  else if (state.view === "galleries") host.innerHTML = viewGalleries();
  else if (state.view === "orders") host.innerHTML = viewOrders();
  else if (state.view === "analytics") host.innerHTML = viewAnalytics();
}

// ── View: Overview ───────────────────────────────────────────────────────────
function viewOverview(): string {
  const m = metrics();
  const a = state.account;
  const stats: [string, string, string, string][] = [
    ["folder", "Galleries", fmtNum(m.galleries), `${fmtNum(m.images)} photos total`],
    ["eye", "Total views", fmtCompact(m.views), "across all galleries"],
    ["euro", "Revenue", fmtMoney(m.revenue, m.currency), `${fmtNum(m.completedCount)} completed orders`],
    ["cart", "Orders", fmtNum(m.ordersCount), `${fmtNum(m.completedCount)} completed`],
  ];

  const topGalleries = [...state.galleries].sort((x, y) => (y.views || 0) - (x.views || 0)).slice(0, 5);
  const maxViews = Math.max(1, ...topGalleries.map((g) => g.views || 0));
  const recentOrders = [...state.orders]
    .sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at))
    .slice(0, 5);

  const accountCard = a
    ? `<div class="card card-pad">
        <div class="row" style="justify-content:space-between;align-items:flex-start">
          <div class="row" style="gap:.9rem">
            <div class="avatar" style="width:3rem;height:3rem;font-size:1.05rem">
              ${esc(initials([a.first_name, a.last_name].filter(Boolean).join(" ") || "P"))}
            </div>
            <div>
              <div style="font-weight:600;font-size:1.05rem">${esc([a.first_name, a.last_name].filter(Boolean).join(" ") || a.subdomain)}</div>
              <div class="text-muted" style="font-size:.85rem">${esc(a.email)}</div>
            </div>
          </div>
          <span class="badge badge-purple">${esc(titleCase(a.plan))} plan</span>
        </div>
        <div class="stat-grid" style="margin-top:1.2rem;gap:.6rem">
          ${infoTile("Studio URL", `${esc(a.subdomain)}.pacco.studio`)}
          ${infoTile(
            "Custom domain",
            a.custom_domain
              ? `${esc(a.custom_domain)} ${
                  a.custom_domain_verified
                    ? `<span class="badge badge-success" style="margin-left:.3rem">${svg("check")}verified</span>`
                    : `<span class="badge badge-warning" style="margin-left:.3rem">pending</span>`
                }`
              : '<span class="text-muted">—</span>'
          )}
          ${infoTile("Default currency", esc(a.default_currency))}
          ${infoTile("Member since", fmtDate(a.created_at))}
        </div>
      </div>`
    : `<div class="card card-pad text-muted">Account profile unavailable.</div>`;

  return `
    <div class="stat-grid">
      ${stats
        .map(
          ([icon, label, value, hint]) => `
        <div class="card stat">
          <div class="label">${svg(icon)} ${label}</div>
          <div class="value">${value}</div>
          <div class="hint">${hint}</div>
        </div>`
        )
        .join("")}
    </div>

    <div class="section-title">Account</div>
    ${accountCard}

    <div class="two-col" style="margin-top:1.2rem">
      <div class="card card-pad">
        <div class="row" style="justify-content:space-between;margin-bottom:.4rem">
          <strong>Top galleries by views</strong>
          <span class="text-muted" style="font-size:.8rem">${fmtNum(state.galleries.length)} total</span>
        </div>
        ${
          topGalleries.length
            ? topGalleries
                .map(
                  (g) => `
          <div class="bar-row">
            <div class="bar-label">${esc(g.name)}</div>
            <div class="bar-value">${fmtNum(g.views)}</div>
            <div class="bar-track"><div class="bar-fill" style="width:${Math.round(((g.views || 0) / maxViews) * 100)}%"></div></div>
          </div>`
                )
                .join("")
            : emptyState("folder", "No galleries yet")
        }
      </div>
      <div class="card card-pad">
        <strong>Recent orders</strong>
        <div class="list" style="margin-top:.5rem">
          ${
            recentOrders.length
              ? recentOrders
                  .map(
                    (o) => `<div class="list-row">
              <div class="list-icon">${svg("euro")}</div>
              <div class="list-main">
                <div class="list-title">${fmtMoney(o.amount_paid, o.currency)} · ${esc(galleryName(o.gallery_id))}</div>
                <div class="list-meta">${esc(o.customer_email || "—")}</div>
              </div>
              <span class="badge ${ORDER_STATUS_BADGE[o.status] || "badge-muted"}">${esc(o.status)}</span>
            </div>`
                  )
                  .join("")
              : emptyState("receipt", "No orders yet")
          }
        </div>
      </div>
    </div>`;
}

function infoTile(label: string, valueHTML: string): string {
  return `<div class="card stat" style="box-shadow:none;background:hsl(var(--muted)/.5);border:none;padding:.85rem 1rem">
    <div class="label" style="font-size:.68rem">${label}</div>
    <div style="font-weight:600;font-size:.95rem;margin-top:.35rem">${valueHTML}</div>
  </div>`;
}

// ── View: Galleries ──────────────────────────────────────────────────────────
function viewGalleries(): string {
  if (!state.galleries.length) return emptyState("folder", "No galleries in this account yet");
  return `<div class="gallery-grid">
    ${state.galleries
      .map(
        (g) => `
      <div class="card gallery-card">
        <div class="cover" style="background:${coverGradient(g.id || g.slug)}">
          <span class="initial">${esc((g.name || "G").trim().charAt(0).toUpperCase())}</span>
          <span class="cover-type badge ${GALLERY_TYPE_BADGE[g.type] || "badge-muted"}">${esc(g.type)}</span>
          ${g.has_completed_orders ? `<span class="cover-orders badge badge-success">${svg("euro")}sold</span>` : ""}
        </div>
        <div class="gallery-body">
          <div class="gallery-name">${esc(g.name)}</div>
          ${g.description ? `<div class="gallery-desc">${esc(g.description)}</div>` : ""}
          <div class="gallery-meta">
            <span>${svg("image")} ${fmtNum(g.image_count)}</span>
            <span>${svg("eye")} ${fmtNum(g.views)}</span>
            <span>${svg("calendar")} ${fmtDate(g.created_at)}</span>
          </div>
        </div>
      </div>`
      )
      .join("")}
  </div>`;
}

// ── View: Orders ─────────────────────────────────────────────────────────────
function viewOrders(): string {
  if (!state.orders.length) return emptyState("receipt", "No orders yet");
  const m = metrics();
  const byStatus = (s: OrderStatus): number => state.orders.filter((o) => o.status === s).length;
  const summary: [string, string, string][] = [
    ["euro", "Revenue (completed)", fmtMoney(m.revenue, m.currency)],
    ["checkCircle", "Completed", fmtNum(byStatus("completed"))],
    ["alert", "Pending", fmtNum(byStatus("pending"))],
    ["refresh", "Refunded", fmtNum(byStatus("refunded"))],
  ];
  const rows = [...state.orders]
    .sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at))
    .map(
      (o) => `
      <tr>
        <td class="cell-mono text-muted">${esc(o.id)}</td>
        <td class="cell-strong">${esc(galleryName(o.gallery_id))}</td>
        <td>${esc(o.customer_email || "—")}</td>
        <td><span class="badge badge-outline">${esc(titleCase(o.purchase_type))}</span></td>
        <td class="text-right cell-mono cell-strong">${fmtMoney(o.amount_paid, o.currency)}</td>
        <td><span class="badge ${ORDER_STATUS_BADGE[o.status] || "badge-muted"}">${esc(o.status)}</span></td>
        <td class="text-muted" style="white-space:nowrap">${fmtDate(o.created_at)}</td>
      </tr>`
    )
    .join("");

  return `
    <div class="stat-grid" style="margin-bottom:1.3rem">
      ${summary
        .map(
          ([icon, label, value]) => `
        <div class="card stat">
          <div class="label">${svg(icon)} ${label}</div>
          <div class="value" style="font-size:1.5rem">${value}</div>
        </div>`
        )
        .join("")}
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th>Order</th><th>Gallery</th><th>Customer</th><th>Type</th>
          <th class="text-right">Amount</th><th>Status</th><th>Date</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </div>`;
}

// ── View: Analytics ──────────────────────────────────────────────────────────
function viewAnalytics(): string {
  if (!state.analytics.length) return emptyState("chart", "No analytics events yet");
  const ev = state.analytics;
  const count = (t: AnalyticsEventType): number => ev.filter((e) => e.type === t).length;
  const tiles: [string, string, number][] = [
    ["eye", "Gallery views", count("gallery_view")],
    ["image", "Image views", count("image_view")],
    ["download", "Downloads", count("download")],
    ["share", "Shares", count("share")],
  ];

  const countries: Record<string, number> = {};
  ev.forEach((e) => {
    if (e.country) countries[e.country] = (countries[e.country] || 0) + 1;
  });
  const topCountries = Object.entries(countries).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const maxC = Math.max(1, ...topCountries.map(([, n]) => n));

  const recent = [...ev]
    .sort((x, y) => +new Date(y.created_at) - +new Date(x.created_at))
    .slice(0, 14)
    .map(
      (e) => `
      <div class="list-row">
        <div class="list-icon">${svg(EVENT_ICON[e.type] || "eye")}</div>
        <div class="list-main">
          <div class="list-title">${esc(titleCase(e.type))}${e.download_type ? ` · ${esc(e.download_type)}` : ""}</div>
          <div class="list-meta">${esc(e.gallery_name || galleryName(e.gallery_id))}${
            e.city ? ` · ${esc(e.city)}, ${esc(e.country)}` : e.country ? ` · ${esc(e.country)}` : ""
          }</div>
        </div>
        <div class="list-time">${fmtRelative(e.created_at)}</div>
      </div>`
    )
    .join("");

  return `
    <div class="stat-grid" style="margin-bottom:.4rem">
      ${tiles
        .map(
          ([icon, label, value]) => `
        <div class="card stat">
          <div class="label">${svg(icon)} ${label}</div>
          <div class="value" style="font-size:1.6rem">${fmtNum(value)}</div>
        </div>`
        )
        .join("")}
    </div>
    <div class="two-col" style="margin-top:1.2rem">
      <div class="card card-pad">
        <strong>Recent activity</strong>
        <div class="list" style="margin-top:.5rem">${recent}</div>
      </div>
      <div class="card card-pad">
        <strong>Top locations</strong>
        <div style="margin-top:.8rem">
          ${
            topCountries.length
              ? topCountries
                  .map(
                    ([c, n]) => `
            <div class="bar-row">
              <div class="bar-label">${svg("pin")} ${esc(c)}</div>
              <div class="bar-value">${fmtNum(n)}</div>
              <div class="bar-track"><div class="bar-fill" style="width:${Math.round((n / maxC) * 100)}%"></div></div>
            </div>`
                  )
                  .join("")
              : emptyState("globe", "No location data")
          }
        </div>
      </div>
    </div>`;
}

// ── Shared bits ──────────────────────────────────────────────────────────────
function galleryName(id: string): string {
  return state.galleries.find((g) => g.id === id)?.name || "Unknown gallery";
}
function emptyState(icon: string, text: string): string {
  return `<div class="empty">${svg(icon)}<div>${esc(text)}</div></div>`;
}
function skeleton(view: ViewId): string {
  const tiles = `<div class="stat-grid">${Array.from({ length: 4 })
    .map(() => `<div class="skeleton" style="height:104px"></div>`)
    .join("")}</div>`;
  if (view === "galleries") {
    return `<div class="gallery-grid">${Array.from({ length: 6 })
      .map(() => `<div class="skeleton" style="height:248px"></div>`)
      .join("")}</div>`;
  }
  return `${tiles}<div class="skeleton" style="height:280px;margin-top:1.3rem"></div>`;
}

async function disconnect(): Promise<void> {
  try {
    await fetch("/auth/logout", { method: "POST" });
  } catch {
    /* ignore */
  }
  state.session.connected = false;
  state.account = null;
  state.galleries = [];
  state.orders = [];
  state.analytics = [];
  renderLanding();
  toast("Disconnected from Pacco.", "ok");
}

document.addEventListener("DOMContentLoaded", boot);
