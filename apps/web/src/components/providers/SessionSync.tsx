import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router";
import { setAuthExpiredHandler } from "@/lib/http/client";
import { ApiError } from "@/lib/http/errors";
import { useI18n } from "@/lib/i18n";
import { useProfile } from "@/lib/query/hooks";
import { isPublicPath, stripLocale } from "@/lib/routes";
import { useAuthStore } from "@/stores/authStore";
import { applyThemeToDocument, usePreferencesStore } from "@/stores/preferencesStore";

/**
 * Synchronizes:
 * 1. `<html lang>` with the active `/:locale` route param.
 * 2. System `prefers-color-scheme` changes when theme === `"system"`.
 * 3. Zustand `useAuthStore` with TanStack Query `useProfile` and 401 expiry callback.
 */
export function SessionSync() {
  const { locale, localePath } = useI18n();
  const location = useLocation();
  const navigate = useNavigate();

  const authenticated = useAuthStore((s) => s.authenticated);
  const passwordChangeRequired = useAuthStore((s) => s.user?.passwordChangeRequired === true);
  const setUser = useAuthStore((s) => s.setUser);
  const clearSession = useAuthStore((s) => s.clearSession);
  const theme = usePreferencesStore((s) => s.theme);

  const profileQuery = useProfile(authenticated);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  useEffect(() => {
    applyThemeToDocument(theme);
    if (theme !== "system") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = () => applyThemeToDocument("system");
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, [theme]);

  useEffect(() => {
    if (authenticated && profileQuery.data) {
      setUser({
        userId: profileQuery.data.userId,
        username: profileQuery.data.username,
        nickname: profileQuery.data.nickname,
        avatar: profileQuery.data.avatar,
        passwordChangeRequired: profileQuery.data.passwordChangeRequired === true,
      });
    }
  }, [authenticated, profileQuery.data, setUser]);

  useEffect(() => {
    // ProtectedRoute and the login/register pages own redirects for their own routes;
    // handle only public content paths here so a single navigation runs per location.
    const barePath = stripLocale(location.pathname.replace(/\/$/, ""));
    if (
      authenticated &&
      passwordChangeRequired &&
      isPublicPath(location.pathname) &&
      barePath !== "/login" &&
      barePath !== "/register"
    ) {
      void navigate(localePath("/change-password"), { replace: true });
    }
  }, [authenticated, passwordChangeRequired, location.pathname, localePath, navigate]);

  // Only treat an explicit 401 (after proxy single-flight refresh failed) as an expired session.
  const isUnauthorized =
    authenticated && profileQuery.error instanceof ApiError && profileQuery.error.status === 401;

  useEffect(() => {
    if (!isUnauthorized) return;
    clearSession();
    void fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
    if (!isPublicPath(location.pathname)) {
      void navigate(localePath("/login"), { replace: true });
    }
  }, [isUnauthorized, clearSession, location.pathname, localePath, navigate]);

  useEffect(() => {
    setAuthExpiredHandler(() => {
      const wasAuthenticated = useAuthStore.getState().authenticated;
      if (!wasAuthenticated && isPublicPath(location.pathname)) {
        return;
      }
      clearSession();
      void fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(
        () => {}
      );
      void navigate(localePath("/login"), { replace: true });
    });
    return () => setAuthExpiredHandler(null);
  }, [clearSession, localePath, location.pathname, navigate]);

  return null;
}
