/**
 * lib/api.ts
 *
 * Typed HTTP client for the novatip-backend REST API.
 * All methods throw ApiError on non-2xx responses.
 */

import { config, DEFAULT_REQUEST_TIMEOUT_MS, RETRY_DELAY_MS } from "./config";
import { emitUnauthorized } from "./authEvents";
import { emitConnectionFailure, emitConnectionSuccess } from "./connectionEvents";
import type { Split } from "./types";

export interface RequestOptions extends Omit<RequestInit, "signal"> {
  timeout?: number;
  signal?: AbortSignal | null;
  /**
   * Skip the global "session expired" broadcast on a 401.
   *
   * Set for the sign-in endpoints. A 401 from /auth/challenge or /auth/verify
   * means the login attempt failed, not that an existing session died — and
   * broadcasting it tears down the wallet connection the user just made,
   * bouncing them back to "Connect wallet".
   */
  skipUnauthorizedBroadcast?: boolean;
}

// ── Error ─────────────────────────────────────────────────────────────────────

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

/**
 * Safely read a message out of a caught value of unknown shape.
 *
 * A rejected request is almost always an ApiError or a plain Error, but
 * nothing guarantees it — `throw "oops"` is valid JS. Narrow before reading
 * `.message` rather than trusting every catch's shape.
 */
export function getErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  return err instanceof Error ? err.message : fallback;
}

// ── Base fetch ────────────────────────────────────────────────────────────────

/** Statuses a sleeping or restarting backend answers with while it comes up. */
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

/**
 * Only a GET with no body is safe to send twice. Anything that carries a body
 * (POST, PATCH, PUT, DELETE with a payload) may already have taken effect when
 * the response is lost, and sending it again could apply it twice.
 */
function isRetryable(init: RequestOptions): boolean {
  return (init.method ?? "GET").toUpperCase() === "GET" && init.body == null;
}

/** Wait before the retry, but stop waiting the moment the caller aborts. */
function waitBeforeRetry(signal: AbortSignal | null | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = () => new ApiError(0, "ABORTED", "Request aborted");
    if (signal?.aborted) return reject(aborted());

    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, RETRY_DELAY_MS);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/**
 * One attempt: builds the timeout/abort signal and calls fetch().
 *
 * Resolves with whatever response came back, whatever its status. Rejects with
 * an ApiError for a timeout or a caller abort, and with the raw error for a
 * network failure. `willRetry` says another attempt follows a network failure,
 * so the connection banner is not told about one that is about to be retried.
 */
async function fetchOnce(
  path: string,
  init: RequestOptions,
  headers: Record<string, string>,
  willRetry: boolean,
): Promise<Response> {
  const timeoutMs = init.timeout ?? DEFAULT_REQUEST_TIMEOUT_MS;
  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const callerSignal = init.signal;

  let signal: AbortSignal;
  let cleanup: (() => void) | undefined;
  if (callerSignal) {
    if (typeof AbortSignal.any === "function") {
      signal = AbortSignal.any([callerSignal, timeoutSignal]);
    } else {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      cleanup = () => {
        callerSignal.removeEventListener("abort", onAbort);
        timeoutSignal.removeEventListener("abort", onAbort);
      };
      if (callerSignal.aborted) {
        controller.abort(callerSignal.reason);
      } else {
        callerSignal.addEventListener("abort", onAbort);
      }
      if (timeoutSignal.aborted) {
        controller.abort(timeoutSignal.reason);
      } else {
        timeoutSignal.addEventListener("abort", onAbort);
      }
      signal = controller.signal;
    }
  } else {
    signal = timeoutSignal;
  }

  try {
    const res = await fetch(`${config.apiUrl}${path}`, {
      ...init,
      headers,
      signal,
    });
    cleanup?.();
    return res;
  } catch (err: unknown) {
    cleanup?.();
    // fetch() rejects with a DOMException (AbortError) or a TypeError
    // (network failure) — neither is guaranteed to be an Error instance, so
    // .name is read via a duck-typed check rather than assuming the shape.
    const errName =
      typeof err === "object" && err !== null && "name" in err
        ? String((err as { name: unknown }).name)
        : undefined;
    const isAbort =
      errName === "AbortError" ||
      errName === "TimeoutError" ||
      callerSignal?.aborted ||
      timeoutSignal.aborted;

    if (isAbort) {
      if (timeoutSignal.aborted && (!callerSignal || !callerSignal.aborted)) {
        emitConnectionFailure();
        throw new ApiError(408, "TIMEOUT", "Request timed out");
      }
      // A caller-initiated abort says nothing about the backend's health.
      throw new ApiError(0, "ABORTED", "Request aborted");
    }
    // A failure that is about to be retried is not yet news about the
    // backend's health; only the final outcome is reported.
    if (!willRetry) emitConnectionFailure();
    throw new ApiError(
      0,
      "NETWORK",
      "Could not reach the server. Check your internet connection and try again.",
    );
  }
}

/**
 * Pick a message for a failed response. Prefers `error.message`, then the first
 * `formErrors` or `fieldErrors` entry (the validation shape), then a generic
 * sentence with the status code, so the result is never empty.
 */
function errorMessageFrom(
  err: Record<string, unknown> | undefined,
  status: number,
  statusText: string,
): string {
  const first = (list: unknown): string | undefined =>
    Array.isArray(list) ? list.find((m): m is string => typeof m === "string" && !!m) : undefined;

  const message = err?.["message"];
  if (typeof message === "string" && message) return message;

  const fieldErrors = err?.["fieldErrors"];
  const fieldMessage =
    fieldErrors && typeof fieldErrors === "object"
      ? Object.values(fieldErrors).map(first).find(Boolean)
      : undefined;

  return (
    first(err?.["formErrors"]) ??
    fieldMessage ??
    (statusText || `The request failed (status ${status}). Please try again.`)
  );
}

async function request<T>(path: string, init: RequestOptions = {}, jwt?: string): Promise<T> {
  const headers: Record<string, string> = {
    ...(init.body ? { "Content-Type": "application/json" } : {}),
    ...(init.headers as Record<string, string>),
  };

  if (jwt) headers["Authorization"] = `Bearer ${jwt}`;

  const canRetry = isRetryable(init);
  let retried = false;

  let res: Response;
  try {
    res = await fetchOnce(path, init, headers, canRetry);
  } catch (err: unknown) {
    // An ApiError here is a timeout or an abort: neither is retried. A NETWORK
    // error is a failed fetch, which is what a sleeping backend looks like.
    if (!canRetry || (err instanceof ApiError && err.code !== "NETWORK")) throw err;
    await waitBeforeRetry(init.signal);
    retried = true;
    res = await fetchOnce(path, init, headers, false);
  }

  if (canRetry && !retried && RETRYABLE_STATUSES.has(res.status)) {
    await waitBeforeRetry(init.signal);
    res = await fetchOnce(path, init, headers, false);
  }

  // Any HTTP response, even an error status, proves the backend is reachable.
  emitConnectionSuccess();

  if (!res.ok) {
    const parsedBody: unknown = await res.json().catch(() => ({}));
    const body =
      typeof parsedBody === "object" && parsedBody !== null && !Array.isArray(parsedBody)
        ? (parsedBody as Record<string, unknown>)
        : {};
    const err = body["error"] as Record<string, unknown> | undefined;

    // A 401 from any endpoint means the session is no longer valid, whether
    // it expired or was never valid to begin with. Handle it in one place
    // rather than leaving every caller to notice its own 401.
    if (res.status === 401 && !init.skipUnauthorizedBroadcast) emitUnauthorized();

    throw new ApiError(
      res.status,
      (err?.["code"] as string) ?? "UNKNOWN",
      errorMessageFrom(err, res.status, res.statusText),
    );
  }

  // 204 No Content
  if (res.status === 204) return undefined as T;

  try {
    return (await res.json()) as T;
  } catch (err: unknown) {
    // A proxy or error page can answer 200 with HTML. json() then rejects with
    // a SyntaxError about a parse position, which means nothing to a creator.
    // Anything else (e.g. an abort while the body streams) is passed through.
    if (err instanceof SyntaxError) {
      throw new ApiError(
        res.status,
        "INVALID_RESPONSE",
        "The server sent a response we couldn't read. Please try again in a moment.",
      );
    }
    throw err;
  }
}

// ── Auth ──────────────────────────────────────────────────────────────────────

export const authApi = {
  challenge: (walletAddress: string, options?: RequestOptions) =>
    request<{ nonce: string }>("/auth/challenge", {
      ...options,
      skipUnauthorizedBroadcast: true,
      method: "POST",
      body: JSON.stringify({ walletAddress }),
    }),

  verify: (walletAddress: string, signatureHex: string, options?: RequestOptions) =>
    request<{ jwt: string; isNewUser: boolean }>("/auth/verify", {
      ...options,
      skipUnauthorizedBroadcast: true,
      method: "POST",
      body: JSON.stringify({ walletAddress, signatureHex }),
    }),

  me: (jwt: string, options?: RequestOptions) =>
    request<{ user: { sub: string; wallet: string; slug: string } }>("/auth/me", options, jwt),
};

// ── Creators ──────────────────────────────────────────────────────────────────

export interface CreatorProfile {
  id: string;
  slug: string;
  displayName: string | null;
  bio: string | null;
  avatarUrl: string | null;
  /** Address tip-received emails are sent to. Null means notifications are off. */
  email: string | null;
  jarId: string;
  splits: Split[];
  createdAt: string;
}

export const creatorApi = {
  getBySlug: (slug: string, options?: RequestOptions) =>
    request<{ creator: CreatorProfile }>(`/creators/${encodeURIComponent(slug)}`, options),

  checkSlug: (slug: string, options?: RequestOptions) =>
    request<{ slug: string; available: boolean }>(
      `/creators/check/${encodeURIComponent(slug)}`,
      options,
    ),

  claim: (
    jwt: string,
    data: { slug: string; jarId: string; displayName?: string; bio?: string },
    options?: RequestOptions,
  ) =>
    request<{ creator: CreatorProfile }>(
      "/creators/claim",
      {
        ...options,
        method: "POST",
        body: JSON.stringify(data),
      },
      jwt,
    ),

  updateProfile: (
    jwt: string,
    data: { 
      displayName?: string | null; 
      bio?: string | null; 
      avatarUrl?: string | null; 
      email?: string | null 
    },
    options?: RequestOptions,
  ) =>
    request<{ creator: CreatorProfile }>(
      "/creators/me",
      {
        ...options,
        method: "PATCH",
        body: JSON.stringify(data),
      },
      jwt,
    ),

  setMessageHidden: (jwt: string, tipId: string, hidden: boolean) =>
    request<unknown>(
      `/creators/tips/${encodeURIComponent(tipId)}/message`,
      { method: "PATCH", body: JSON.stringify({ hidden }) },
      jwt,
    ),

  updateSplits: (
    jwt: string,
    splits: Split[],
    options?: RequestOptions,
  ) =>
    request<{ creator: CreatorProfile }>(
      "/creators/me/splits",
      {
        ...options,
        method: "PATCH",
        body: JSON.stringify({ splits }),
      },
      jwt,
    ),

  // Renames the creator's public slug. Does not touch jarId — the on-chain
  // jar stays registered under the id it was created with, so a rename only
  // ever changes where the tip page and links resolve, never the contract
  // state splits are paid through.
  updateSlug: (jwt: string, slug: string, options?: RequestOptions) =>
    request<{ creator: CreatorProfile }>(
      "/creators/me/slug",
      {
        ...options,
        method: "PATCH",
        body: JSON.stringify({ slug }),
      },
      jwt,
    ),
};

// ── Resolver ──────────────────────────────────────────────────────────────────

export interface PublicTip {
  txHash: string;
  fromAddress: string;
  amount: string;
  message: string;
  ledgerAt: string;
}

export interface ResolvedPage {
  creator: CreatorProfile;
  tipUrl: string;
  qrSvgUrl: string;
  qrPngUrl: string;
}

export const resolverApi = {
  resolve: (slug: string, options?: RequestOptions) =>
    request<ResolvedPage>(`/resolve/${encodeURIComponent(slug)}`, options),
};

export const publicApi = {
  /** The public supporters feed: GET /public/:slug/recent. */
  recentTips: (slug: string, options?: RequestOptions) =>
    request<{ tips: PublicTip[] }>(`/public/${encodeURIComponent(slug)}/recent`, options),
};

// ── Analytics ─────────────────────────────────────────────────────────────────

/** The largest `limit` the backend accepts on /analytics/recent. */
export const RECENT_TIPS_MAX_LIMIT = 100;

/** Bounds the backend accepts on /analytics/timeseries `days`. */
export const TIMESERIES_MIN_DAYS = 1;
export const TIMESERIES_MAX_DAYS = 365;

/** Bounds the backend accepts on /analytics/top-supporters `limit`. */
export const TOP_SUPPORTERS_MIN_LIMIT = 1;
export const TOP_SUPPORTERS_MAX_LIMIT = 100;

/** Clamp to [min, max]; a non-finite value falls back to `min`. */
function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(Math.max(Math.trunc(value), min), max);
}

export const analyticsApi = {
  totals: (jwt: string, options?: RequestOptions) =>
    request<{
      totalTips: number;
      totalAmountRaw: string;
      uniqueSupporters: number;
    }>("/analytics/totals", options, jwt),

  timeSeries: (jwt: string, days = 30, options?: RequestOptions) =>
    request<{ series: Array<{ date: string; tipCount: number; amountRaw: string }> }>(
      `/analytics/timeseries?days=${clampInt(days, TIMESERIES_MIN_DAYS, TIMESERIES_MAX_DAYS)}`,
      options,
      jwt,
    ),

  topSupporters: (jwt: string, limit = 10, options?: RequestOptions) =>
    request<{
      supporters: Array<{ fromAddress: string; tipCount: number; totalAmountRaw: string }>;
    }>(
      `/analytics/top-supporters?limit=${clampInt(limit, TOP_SUPPORTERS_MIN_LIMIT, TOP_SUPPORTERS_MAX_LIMIT)}`,
      options,
      jwt,
    ),

  recent: (jwt: string, limit = 20, options?: RequestOptions, cursor?: string | null) =>
    request<{
      tips: Array<{
        id: string;
        fromAddress: string;
        amount: string;
        message: string;
        ledgerAt: string;
        messageHidden?: boolean;
        txHash?: string;
      }>;
      /** Pass back as `cursor` for the next older page; `null` on the last page. */
      nextCursor: string | null;
    }>(
      // Clamped here so no caller can send a limit the backend rejects.
      `/analytics/recent?limit=${Math.min(Math.max(limit, 1), RECENT_TIPS_MAX_LIMIT)}${
        cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""
      }`,
      options,
      jwt,
    ),

  collaborators: (jwt: string, options?: RequestOptions) =>
    request<{
      collaborators: Array<{
        to: string;
        bps: number;
        sharePercent: number;
        totalEarnedRaw: string;
      }>;
    }>("/analytics/collaborators", options, jwt),
};

// ── Notifications ─────────────────────────────────────────────────────────────

export interface NotificationPreferences {
  /** Receive an email after each indexed tip. */
  emailEnabled: boolean;
  /** Receive a webhook POST after each indexed tip. */
  webhookEnabled: boolean;
}

export const notificationsApi = {
  getPreferences: (jwt: string, options?: RequestOptions) =>
    request<{ preferences: NotificationPreferences }>("/notifications/preferences", options, jwt),

  updatePreferences: (
    jwt: string,
    prefs: Partial<NotificationPreferences>,
    options?: RequestOptions,
  ) =>
    request<{ preferences: NotificationPreferences }>(
      "/notifications/preferences",
      { ...options, method: "PATCH", body: JSON.stringify(prefs) },
      jwt,
    ),
};

// ── Webhooks ──────────────────────────────────────────────────────────────────

export interface WebhookDelivery {
  id: string;
  /** `null` when the request never got an answer. */
  statusCode: number | null;
  success: boolean;
  response: string | null;
  attemptedAt: string;
}

export const webhookApi = {
  list: (jwt: string, options?: RequestOptions) =>
    request<{ webhooks: Array<{ id: string; url: string; enabled: boolean }> }>(
      "/webhooks",
      options,
      jwt,
    ),

  create: (jwt: string, url: string, secret?: string, options?: RequestOptions) =>
    request<{ webhook: { id: string; url: string; secret: string } }>(
      "/webhooks",
      { ...options, method: "POST", body: JSON.stringify({ url, secret }) },
      jwt,
    ),

  remove: (jwt: string, id: string, options?: RequestOptions) =>
    request<void>(`/webhooks/${encodeURIComponent(id)}`, { ...options, method: "DELETE" }, jwt),

  deliveries: (jwt: string, id: string, options?: RequestOptions) =>
    request<{ deliveries: WebhookDelivery[] }>(
      `/webhooks/${encodeURIComponent(id)}/deliveries`,
      options,
      jwt,
    ),

  ping: (jwt: string, id: string, options?: RequestOptions) =>
    request<{ delivery: { success: boolean; statusCode: number | null; response: string | null } }>(
      `/webhooks/${encodeURIComponent(id)}/ping`,
      { ...options, method: "POST" },
      jwt,
    ),

  rotateSecret: (jwt: string, id: string, options?: RequestOptions) =>
    request<{ webhook: { id: string; secret: string } }>(
      `/webhooks/${encodeURIComponent(id)}/secret`,
      { ...options, method: "POST" },
      jwt,
    ),

  update: (jwt: string, id: string, data: { enabled: boolean }, options?: RequestOptions) =>
    request<{ webhook: { id: string; url: string; enabled: boolean } }>(
      `/webhooks/${encodeURIComponent(id)}`,
      { ...options, method: "PATCH", body: JSON.stringify(data) },
      jwt,
    ),
};
