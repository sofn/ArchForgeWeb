import { Navigate, Outlet, useLocation } from "react-router";
import { useI18n } from "@/lib/i18n";
import { useAuthStore } from "@/stores/authStore";

/** Client-side guard complementing the server-side cookie guard on private routes. */
export function ProtectedRoute() {
  const { localePath } = useI18n();
  const location = useLocation();
  const authenticated = useAuthStore((s) => s.authenticated);
  const required = useAuthStore((s) => s.user?.passwordChangeRequired === true);

  if (!authenticated) {
    const onChangePassword =
      location.pathname.replace(/\/$/, "") === localePath("/change-password");
    const search = onChangePassword
      ? ""
      : `?from=${encodeURIComponent(location.pathname + location.search)}`;
    return <Navigate to={`${localePath("/login")}${search}`} replace />;
  }

  const passwordPath = localePath("/change-password");
  if (required && location.pathname.replace(/\/$/, "") !== passwordPath) {
    return <Navigate to={passwordPath} replace />;
  }
  return <Outlet />;
}
