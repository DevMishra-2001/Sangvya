// The one axios instance for every API call. Requests go to this app's own
// /api, which next.config.ts forwards to the backend — so the HttpOnly login
// cookies are same-origin and sent automatically.
//   sangvya_token    access token (short-lived)
//   sangvya_refresh  refresh token, swapped for a new access token via /auth/refresh
import axios, { AxiosError, type AxiosAdapter, type AxiosRequestConfig } from "axios";

declare module "axios" {
  interface AxiosRequestConfig {
    _retried?: boolean;
    _skipAuthRetry?: boolean;
  }
}

export interface ApiErrorBody {
  error?: string;
  code?: string;
  details?: { field: string; message: string }[];
}

export const api = axios.create({ baseURL: "/api", withCredentials: true });

// Same GET already on its way (two components, or React running an effect twice) → share that one request
const inFlight = new Map<string, ReturnType<AxiosAdapter>>();
const sendRequest = axios.getAdapter(api.defaults.adapter);
api.defaults.adapter = (config) => {
  if ((config.method ?? "get").toLowerCase() !== "get" || config.responseType === "blob") return sendRequest(config);
  const key = `${config.url}?${JSON.stringify(config.params ?? {})}`;
  const pending = inFlight.get(key);
  if (pending) return pending;
  const request = sendRequest(config).finally(() => inFlight.delete(key));
  inFlight.set(key, request);
  return request;
};

// The user this tab is showing. Cookies are shared by all tabs, so if another
// tab logs in as someone else the API answers 409 and we reload instead of
// silently acting as that other user.
let sessionUserId: number | null = null;
export function setSessionUser(id: number | null) {
  sessionUserId = id;
}

// Registered by the app shell: logs the user out locally when the session can't be refreshed.
let sessionEndedHandler: (message: string) => void = () => {};
export function onSessionEnded(handler: (message: string) => void) {
  sessionEndedHandler = handler;
}

// Registered by the app shell: the current company was suspended by the Super Admin
let companySuspendedHandler: () => void = () => {};
export function onCompanySuspended(handler: () => void) {
  companySuspendedHandler = handler;
}

// Registered by the app shell: the company's trial / plan has run out
let subscriptionEndedHandler: () => void = () => {};
export function onSubscriptionEnded(handler: () => void) {
  subscriptionEndedHandler = handler;
}

// Registered by the app shell: no paid seat is free for the person being added
let seatsFullHandler: (s: { limit: number; used: number; adding: number }) => void = () => {};
export function onSeatsFull(handler: typeof seatsFullHandler) {
  seatsFullHandler = handler;
}

// ---- Refresh (single flight: parallel requests share one refresh call) ----
let refreshing: Promise<unknown> | null = null;
export function refreshSession() {
  refreshing ??= api.post("/auth/refresh", null, { _skipAuthRetry: true }).finally(() => {
    refreshing = null;
  });
  return refreshing;
}

api.interceptors.request.use((config) => {
  if (sessionUserId) config.headers.set("X-Expected-User", String(sessionUserId));
  return config;
});

// Endpoints that never trigger a refresh-and-retry
const NO_RETRY = /\/auth\/(login|refresh|logout|forgot-password|verify-otp|reset-password|invite\/verify|invite\/accept)$/;
const REFRESHABLE = new Set(["TOKEN_EXPIRED", "NO_TOKEN"]);

api.interceptors.response.use(
  (response) => response,
  async (err: AxiosError<ApiErrorBody>) => {
    const { config, response } = err;
    // Use the server's message (e.g. "You can't approve your own leave") as the error message
    if (response?.data?.error) err.message = response.data.error;

    if (response?.status === 403 && response.data?.code === "COMPANY_SUSPENDED") {
      companySuspendedHandler();
      return Promise.reject(err);
    }
    if (response?.status === 402 && response.data?.code === "SUBSCRIPTION_EXPIRED") {
      subscriptionEndedHandler();
      return Promise.reject(err);
    }
    if (response?.status === 402 && response.data?.code === "SEATS_FULL") {
      const n = (field: string) => Number(response.data.details?.find((d) => d.field === field)?.message ?? 0);
      seatsFullHandler({ limit: n("limit"), used: n("used"), adding: Math.max(1, n("adding")) });
      return Promise.reject(err);
    }
    if (response?.status === 409 && response.data?.code === "SESSION_CHANGED") {
      window.location.reload();
      return Promise.reject(err);
    }
    if (response?.status !== 401 || !config || config._skipAuthRetry || NO_RETRY.test(config.url ?? "")) {
      return Promise.reject(err);
    }

    const code = response.data?.code;
    const isStartupCheck = /\/auth\/me$/.test(config.url ?? "") && !sessionUserId;

    // Access token expired → refresh once, then retry the original request
    if (code && REFRESHABLE.has(code) && !config._retried) {
      try {
        await refreshSession();
        return api({ ...(config as AxiosRequestConfig), _retried: true });
      } catch (refreshErr) {
        if (!isStartupCheck) {
          sessionEndedHandler(errorMessage(refreshErr, "Your session has expired. Please log in again."));
        }
        return Promise.reject(err);
      }
    }

    // Session revoked (logged out elsewhere, password changed, …)
    if (!isStartupCheck) sessionEndedHandler(response.data?.error || "Your session has ended. Please log in again.");
    return Promise.reject(err);
  },
);

const GENERIC_ERROR = "Something went wrong. Please try again.";

// A human message for any thrown error (API message first)
export function errorMessage(err: unknown, fallback = GENERIC_ERROR): string {
  if (axios.isAxiosError<ApiErrorBody>(err)) {
    if (err.response?.data?.error) return err.response.data.error;
    if (!err.response) return "Can't reach the server. Check your connection and try again.";
  }
  if (err instanceof Error && err.message && !err.message.startsWith("Request failed with status code")) return err.message;
  return fallback;
}
