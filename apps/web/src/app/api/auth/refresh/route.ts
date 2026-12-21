import { NextRequest, NextResponse } from "next/server";
import { API_BASE, resolveSafeTokenHeaderName } from "@/lib/http/shared";
import {
  AUTH_COOKIE_REFRESH,
  AUTH_COOKIE_TOKEN_NAME,
  clearAuthCookies,
  setAuthCookies,
} from "@/lib/http/auth-cookies";
import { safeRedirectTarget } from "@/lib/http/origin-check";
import { DEFAULT_LOCALE } from "@/lib/routes";

/**
 * SSR session-refresh trampoline (`GET /api/auth/refresh?redirect=/zh/profile`).
 *
 * Server Components cannot mutate cookies on their own response. When an RSC
 * sees an expired access token while a refresh token cookie still exists, it
 * redirects here so this Route Handler can rotate the HttpOnly cookies and
 * bounce the user back seamlessly instead of destroying a valid session.
 */
export async function GET(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const fallbackLogin = `/${DEFAULT_LOCALE}/login`;
  const target = safeRedirectTarget(request.nextUrl.searchParams.get("redirect"), origin) ?? `/${DEFAULT_LOCALE}`;
  const loginTarget =
    safeRedirectTarget(request.nextUrl.searchParams.get("login"), origin) ?? fallbackLogin;

  const refreshToken = request.cookies.get(AUTH_COOKIE_REFRESH)?.value;
  if (!refreshToken) {
    const res = NextResponse.redirect(new URL(loginTarget, origin));
    clearAuthCookies(res);
    return res;
  }

  try {
    const upstream = await fetch(`${API_BASE}/web/refresh-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
      redirect: "manual",
    });
    if (upstream.ok) {
      const json = (await upstream.json().catch(() => null)) as {
        code?: number;
        data?: { accessToken?: string; tokenName?: string; refreshToken?: string };
      } | null;
      if (json && json.code === 0 && json.data?.accessToken) {
        const res = NextResponse.redirect(new URL(target, origin));
        setAuthCookies(res, {
          accessToken: json.data.accessToken,
          tokenName: resolveSafeTokenHeaderName(
            json.data.tokenName || request.cookies.get(AUTH_COOKIE_TOKEN_NAME)?.value
          ),
          refreshToken: json.data.refreshToken ?? refreshToken,
        });
        return res;
      }
    }
  } catch {
    // Fall through to dead-session cleanup
  }

  const failed = NextResponse.redirect(new URL(loginTarget, origin));
  clearAuthCookies(failed);
  return failed;
}
