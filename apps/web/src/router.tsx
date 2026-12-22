import { lazy } from "react";
import { createBrowserRouter, Navigate, useParams } from "react-router";
import { RouteError } from "@/components/boundaries/RouteError";
import { AppLayout } from "@/components/layout/AppLayout";
import { AuthLayout } from "@/components/layout/AuthLayout";
import { ProtectedRoute } from "@/components/layout/ProtectedRoute";
import { DEFAULT_LOCALE, LOCALES, localeFromPath, type AppLocale } from "@/lib/routes";
import { siteMeta } from "@/lib/site-meta";

const HomePage = lazy(() => import("@/pages/HomePage"));
const ArticlesPage = lazy(() => import("@/pages/ArticlesPage"));
const ArticleDetailPage = lazy(() => import("@/pages/ArticleDetailPage"));
const MyArticlesPage = lazy(() => import("@/pages/MyArticlesPage"));
const WriteArticlePage = lazy(() => import("@/pages/WriteArticlePage"));
const NotificationsPage = lazy(() => import("@/pages/NotificationsPage"));
const ProfilePage = lazy(() => import("@/pages/ProfilePage"));
const ChangePasswordPage = lazy(() => import("@/pages/ChangePasswordPage"));
const LoginPage = lazy(() => import("@/pages/LoginPage"));
const RegisterPage = lazy(() => import("@/pages/RegisterPage"));
const ForgotPasswordPage = lazy(() => import("@/pages/ForgotPasswordPage"));
const NotFoundPage = lazy(() => import("@/pages/NotFoundPage"));

function LocaleGuard() {
  const { locale } = useParams<{ locale: string }>();
  if (!locale || !LOCALES.includes(locale as AppLocale)) {
    return <Navigate to={`/${DEFAULT_LOCALE}`} replace />;
  }
  return <AppLayout />;
}

function AuthLocaleGuard() {
  const { locale } = useParams<{ locale: string }>();
  if (!locale || !LOCALES.includes(locale as AppLocale)) {
    return <Navigate to={`/${DEFAULT_LOCALE}/login`} replace />;
  }
  return <AuthLayout />;
}

export const router = createBrowserRouter([
  {
    path: "/",
    element: <Navigate to={`/${DEFAULT_LOCALE}`} replace />,
    errorElement: <RouteError />,
  },
  {
    path: "/:locale",
    element: <AuthLocaleGuard />,
    errorElement: <RouteError />,
    children: [
      { path: "login", element: <LoginPage /> },
      { path: "register", element: <RegisterPage /> },
      { path: "forgot-password", element: <ForgotPasswordPage /> },
    ],
  },
  {
    path: "/:locale",
    element: <LocaleGuard />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <HomePage /> },
      { path: "articles", element: <ArticlesPage /> },
      {
        element: <ProtectedRoute />,
        children: [
          { path: "articles/me", element: <MyArticlesPage /> },
          { path: "write", element: <WriteArticlePage /> },
          { path: "notifications", element: <NotificationsPage /> },
          { path: "profile", element: <ProfilePage /> },
          { path: "change-password", element: <ChangePasswordPage /> },
        ],
      },
      { path: "articles/:slug", element: <ArticleDetailPage /> },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
  {
    path: "*",
    element: <Navigate to={`/${DEFAULT_LOCALE}`} replace />,
  },
]);

let lastPathname = router.state.location.pathname;
router.subscribe((state) => {
  const pathname = state.location.pathname;
  if (pathname === lastPathname) return;
  lastPathname = pathname;
  document.title = siteMeta(localeFromPath(pathname), "default").title;
});
