import { ApiError } from "./errors.js";

function readApiBase(): string {
  // Works in Vite client (import.meta.env) and Node server (process.env)
  const metaEnv =
    typeof import.meta !== "undefined"
      ? (import.meta as unknown as { env?: Record<string, string | undefined> }).env
      : undefined;
  const procEnv = typeof process !== "undefined" ? process.env : undefined;
  return (
    procEnv?.API_BASE_URL ||
    procEnv?.VITE_API_BASE_URL ||
    metaEnv?.VITE_API_BASE_URL ||
    "http://localhost:8081"
  );
}

export const API_BASE = readApiBase();

export const DEFAULT_TIMEOUT = 10000;

const ALLOWED_TOKEN_HEADER_NAMES = new Map<string, string>([
  ["authorization", "Authorization"],
  ["satoken", "satoken"],
]);

/**
 * Restricts the upstream auth header name to known sa-token headers so a
 * client-tampered `tokenName` cookie cannot inject arbitrary headers.
 */
export function resolveSafeTokenHeaderName(raw?: string | null): string {
  if (!raw) return "Authorization";
  return ALLOWED_TOKEN_HEADER_NAMES.get(raw.trim().toLowerCase()) ?? "Authorization";
}

/** Builds the sa-token auth header value: `Bearer <token>` for the default header name. */
export function buildAuthHeader(token: string, tokenName: string): string {
  if (tokenName.toLowerCase() === "authorization") {
    return `Bearer ${token}`;
  }
  return token;
}

/** Parses a non-2xx response (envelope or RFC 9457 ProblemDetail) into an ApiError. */
export async function parseErrorResponse(res: Response): Promise<ApiError> {
  try {
    const err = (await res.json()) as { message?: string; detail?: string; code?: number };
    return new ApiError(
      err.message || err.detail || `Request failed: ${res.status}`,
      res.status,
      err.code
    );
  } catch {
    return new ApiError(`Request failed: ${res.status}`, res.status);
  }
}

/** fetch with a default timeout, preserving any caller-provided AbortSignal. */
export function fetchWithTimeout(
  input: string | URL | Request,
  init: RequestInit
): Promise<Response> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT);

  const userSignal = init.signal;
  const onAbort = () => controller.abort();
  if (userSignal) {
    if (userSignal.aborted) {
      controller.abort();
    } else {
      userSignal.addEventListener("abort", onAbort, { once: true });
    }
  }

  return fetch(input, { ...init, signal: controller.signal }).finally(() => {
    clearTimeout(timeoutId);
    if (userSignal) {
      userSignal.removeEventListener("abort", onAbort);
    }
  });
}

/** Unwraps the `{code,message,data}` envelope returned by every success response. */
export async function unwrap<T>(
  call: Promise<{ data?: unknown; error?: unknown; response: Response }>
): Promise<T> {
  const { data, error, response } = await call;
  if (error) {
    throw error instanceof ApiError ? error : new ApiError(String(error), response.status);
  }
  const envelope = data as
    { code: number; message?: string; detail?: string; data?: T } | undefined;
  if (!envelope || envelope.code !== 0) {
    // a business rule answers HTTP 200 with a ProblemDetail-shaped body: the reason is in `detail`
    throw new ApiError(
      envelope?.message || envelope?.detail || "Request failed",
      response.status,
      envelope?.code
    );
  }
  return envelope.data as T;
}
