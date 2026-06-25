// ──────────────────────────────────────────────────────────────────────────
// Tiny authenticated client for the Pacco REST API.
//
// Every call sends `Authorization: Bearer <token>` and returns a normalized,
// generically-typed result so the proxy layer can decide what to do (e.g.
// refresh the token on 401 and retry). Errors follow Pacco's { error, code }.
// ──────────────────────────────────────────────────────────────────────────

import type { Paginated, PaccoErrorCode } from "../shared/types.js";

type QueryValue = string | number | undefined | null;

export interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  /** Pacco's stable error code (e.g. TOKEN_EXPIRED), when the body carries one. */
  code?: PaccoErrorCode | string;
}

export interface ListResult<T> {
  ok: boolean;
  status: number;
  code?: PaccoErrorCode | string;
  data?: unknown;
  items: T[];
}

/** Perform an authenticated GET against the Pacco API and parse the JSON body as `T`. */
export async function apiGet<T>(
  baseUrl: string,
  accessToken: string,
  path: string,
  query: Record<string, QueryValue> = {}
): Promise<ApiResult<T>> {
  const url = new URL(`/api/v1${path}`, baseUrl);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}`, Accept: "application/json" },
  });

  let data: T | null = null;
  let code: string | undefined;
  try {
    const json: unknown = await res.json();
    data = json as T;
    if (json && typeof json === "object" && "code" in json) {
      code = (json as { code?: string }).code;
    }
  } catch {
    /* leave data null on empty/non-JSON body */
  }

  return { ok: res.ok, status: res.status, data, code };
}

/**
 * Walk Pacco's cursor pagination and collect up to `max` items from a list
 * endpoint (galleries / orders / analytics / clients all share the
 * { data, has_more, next_cursor } envelope).
 */
export async function apiList<T>(
  baseUrl: string,
  accessToken: string,
  path: string,
  { query = {}, max = 100 }: { query?: Record<string, QueryValue>; max?: number } = {}
): Promise<ListResult<T>> {
  const items: T[] = [];
  let cursor: string | undefined;
  let lastStatus = 200;

  do {
    const page = await apiGet<Paginated<T>>(baseUrl, accessToken, path, {
      ...query,
      limit: Math.min(100, max - items.length),
      cursor,
    });
    lastStatus = page.status;

    if (!page.ok) {
      // Bubble the failure up; partial results are discarded so callers see a clean error.
      return { ok: false, status: page.status, code: page.code, data: page.data, items: [] };
    }

    const batch = page.data?.data ?? [];
    items.push(...batch);
    cursor = page.data?.has_more ? page.data?.next_cursor ?? undefined : undefined;
  } while (cursor && items.length < max);

  return { ok: true, status: lastStatus, items };
}
