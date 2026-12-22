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
    <div className="bg-background text-foreground min-h-screen">
      <SessionSync />
      <div className="grid min-h-screen lg:grid-cols-2">
        {/* Left brand showcase panel */}
        <div className="hero-mesh border-border/70 relative hidden flex-col justify-between border-r p-12 lg:flex">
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
            <h2 className="text-foreground text-3xl font-bold tracking-tight">
              {t("auth.heroTagline")}
            </h2>
            <p className="text-muted-foreground text-base leading-relaxed">
              {t("auth.heroDescription")}
            </p>
            <ul className="space-y-3 pt-2">
              {features.map((feat) => (
                <li key={feat} className="text-foreground/90 flex items-start gap-2.5 text-sm">
                  <CheckCircle2 className="text-primary mt-0.5 h-4 w-4 shrink-0" />
                  <span>{feat}</span>
                </li>
              ))}
            </ul>
          </div>

          <p className="text-muted-foreground text-xs">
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
