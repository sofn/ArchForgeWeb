import { NextRequest, NextResponse } from "next/server";
import { API_BASE, buildAuthHeader, resolveSafeTokenHeaderName } from "@/lib/http/shared";
import { AUTH_COOKIE_REFRESH, AUTH_COOKIE_TOKEN, AUTH_COOKIE_TOKEN_NAME, clearAuthCookies } from "@/lib/http/auth-cookies";
import { isSameOriginMutation, safeRedirectTarget } from "@/lib/http/origin-check";

/**
 * Logout of the BFF auth flow.
 *
 * POST  /api/auth/logout                 — called by the SPA (same-origin checked);
 *        revokes the backend session + drops HttpOnly cookies.
 * GET   /api/auth/logout?redirect=/path  — used by server components to bounce dead
 *        sessions: clears local cookies only (never revokes backend sessions on GET,
 *        eliminating cross-site Logout CSRF) and redirects to a validated same-origin path.
 */

async function invalidateBackendSession(request: NextRequest): Promise<void> {
  const token = request.cookies.get(AUTH_COOKIE_TOKEN)?.value;
  const tokenName = resolveSafeTokenHeaderName(request.cookies.get(AUTH_COOKIE_TOKEN_NAME)?.value);
  const refreshToken = request.cookies.get(AUTH_COOKIE_REFRESH)?.value;
  if (!token && !refreshToken) return;
  try {
    await fetch(`${API_BASE}/web/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { [tokenName]: buildAuthHeader(token, tokenName) } : {}),
      },
      body: JSON.stringify(refreshToken ? { refreshToken } : {}),
      redirect: "manual",
    });
  } catch {
    // Backend unreachable / session already dead — cookies still get dropped.
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOriginMutation(request)) {
    return NextResponse.json({ code: 403, message: "Forbidden" }, { status: 403 });
  }
  await invalidateBackendSession(request);
  const response = NextResponse.json({ code: 0, message: "ok", data: true });
  clearAuthCookies(response);
  return response;
}

export async function GET(request: NextRequest) {
  const target = safeRedirectTarget(request.nextUrl.searchParams.get("redirect"), request.nextUrl.origin);
  const response = target
    ? NextResponse.redirect(new URL(target, request.nextUrl.origin))
    : NextResponse.json({ code: 0, message: "ok", data: true });
  clearAuthCookies(response);
  return response;
}
