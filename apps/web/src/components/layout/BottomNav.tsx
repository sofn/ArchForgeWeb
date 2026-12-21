import { Bell, BookOpen, Home, PenSquare, User } from "lucide-react";
import { NavLink } from "react-router";
import { useI18n } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";

export function BottomNav() {
  const { t, localePath } = useI18n("nav");
  const authenticated = useAuthStore((s) => s.authenticated);

  const items = [
    { to: localePath("/"), label: t("home"), icon: Home, end: true },
    { to: localePath("/articles"), label: t("articles"), icon: BookOpen, end: false },
    ...(authenticated
      ? [
          { to: localePath("/write"), label: t("write"), icon: PenSquare, end: true },
          { to: localePath("/notifications"), label: t("notifications"), icon: Bell, end: true },
          { to: localePath("/profile"), label: t("profile"), icon: User, end: true },
        ]
      : [{ to: localePath("/login"), label: t("login"), icon: User, end: true }]),
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-background/90 backdrop-blur-xl md:hidden"
    >
      <div className="mx-auto flex h-14 max-w-lg items-center justify-around px-2">
        {items.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              cn(
                "flex flex-col items-center justify-center gap-0.5 rounded-lg px-3 py-1 text-[11px] font-medium transition-colors",
                isActive ? "text-primary" : "text-muted-foreground"
              )
            }
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </NavLink>
        ))}
      </div>
    </nav>
  );
}
