import { CheckCircle2, Sparkles } from "lucide-react";
import { Suspense } from "react";
import { Link, Outlet } from "react-router";
import { RouteLoading } from "@/components/boundaries/RouteLoading";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { SessionSync } from "@/components/providers/SessionSync";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useI18n } from "@/lib/i18n";

export function AuthLayout() {
  const { t, localePath } = useI18n();

  const features = [t("auth.feature1"), t("auth.feature2"), t("auth.feature3")];

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SessionSync />
      <div className="grid min-h-screen lg:grid-cols-2">
        {/* Left brand showcase panel */}
        <div className="hero-mesh relative hidden flex-col justify-between border-r border-border/70 p-12 lg:flex">
          <Link
            to={localePath("/")}
            className="inline-flex items-center gap-2.5 text-lg font-bold tracking-tight"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <Sparkles className="h-4.5 w-4.5" />
            </span>
            <span>ArchForgeWeb</span>
          </Link>

          <div className="max-w-md space-y-6">
            <h2 className="text-3xl font-bold tracking-tight text-foreground">
              {t("auth.heroTagline")}
            </h2>
            <p className="text-base leading-relaxed text-muted-foreground">
              {t("auth.heroDescription")}
            </p>
            <ul className="space-y-3 pt-2">
              {features.map((feat) => (
                <li key={feat} className="flex items-start gap-2.5 text-sm text-foreground/90">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-xs text-muted-foreground">
            ArchForge Platform · HttpOnly BFF · Nonce CSP
          </p>
        </div>

        {/* Right form panel */}
        <div className="flex flex-col">
          <div className="flex items-center justify-between p-4 sm:p-6">
            <Link
              to={localePath("/")}
              className="inline-flex items-center gap-2 text-sm font-semibold lg:hidden"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white">
                <Sparkles className="h-3.5 w-3.5" />
              </span>
              <span>ArchForge</span>
            </Link>
            <div className="ml-auto flex items-center gap-1">
              <LocaleSwitcher />
              <ThemeToggle />
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8">
            <div className="w-full max-w-md">
              <Suspense fallback={<RouteLoading />}>
                <Outlet />
              </Suspense>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
