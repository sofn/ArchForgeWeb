import { Navigate, Outlet, useLocation } from "react-router";
import { useI18n } from "@/lib/i18n";
import { useAuthStore } from "@/stores/authStore";

/** Client-side guard complementing the server-side cookie guard on private routes. */
export function ProtectedRoute() {
  const { localePath } = useI18n();
  const location = useLocation();
  const authenticated = useAuthStore((s) => s.authenticated);

  if (!authenticated) {
    return (
      <Navigate
        to={`${localePath("/login")}?from=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }

  return <Outlet />;
}
