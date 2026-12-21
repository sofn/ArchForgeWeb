import { Bell, BookOpen, Home, KeyRound, LogOut, PenSquare, Sparkles, User } from "lucide-react";
import { Link, NavLink, useNavigate } from "react-router";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { LocaleSwitcher } from "@/components/layout/LocaleSwitcher";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useI18n } from "@/lib/i18n";
import { useLogoutMutation } from "@/lib/query/hooks";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/authStore";

export function Header() {
  const { t, localePath } = useI18n("nav");
  const navigate = useNavigate();
  const authenticated = useAuthStore((s) => s.authenticated);
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);
  const logoutMutation = useLogoutMutation();

  const displayName = user?.nickname || user?.username || "";
  const initial = (displayName || "U").charAt(0).toUpperCase();

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Cookies cleared server-side even on backend error
    }
    clearSession();
    void navigate(localePath("/login"));
  };

  const navItems = [
    { to: localePath("/"), label: t("home"), icon: Home, end: true },
    { to: localePath("/articles"), label: t("articles"), icon: BookOpen, end: false },
    ...(authenticated
      ? [
          { to: localePath("/write"), label: t("write"), icon: PenSquare, end: true },
          { to: localePath("/notifications"), label: t("notifications"), icon: Bell, end: true },
        ]
      : []),
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-border/70 bg-background/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-6">
          <Link
            to={localePath("/")}
            className="flex items-center gap-2.5 text-base font-bold tracking-tight text-foreground transition-opacity hover:opacity-85"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-sm">
              <Sparkles className="h-4 w-4" />
            </span>
            <span>ArchForge</span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary">
            {navItems.map(({ to, label, icon: Icon, end }) => (
              <NavLink
                key={to}
                to={to}
                end={end}
                className={({ isActive }) =>
                  cn(
                    "inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors",
                    isActive
                      ? "bg-primary/10 text-primary"
                      : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                  )
                }
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2">
          <LocaleSwitcher />
          <ThemeToggle />

          {authenticated ? (
            <div className="flex items-center gap-1.5 pl-1">
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button
                    type="button"
                    aria-label={t("profile")}
                    className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-border/80 bg-card py-1 pr-3 pl-1 text-sm font-medium text-foreground shadow-2xs transition-colors hover:border-primary/40"
                  >
                    <Avatar className="h-7 w-7">
                      {user?.avatar && <AvatarImage src={user.avatar} alt={displayName} />}
                      <AvatarFallback className="text-xs">{initial}</AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-[110px] truncate sm:inline">
                      {displayName || t("profile")}
                    </span>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuLabel className="truncate">
                    {displayName || t("profile")}
                  </DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link to={localePath("/profile")}>
                      <User className="h-4 w-4" />
                      {t("profile")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to={localePath("/articles/me")}>
                      <BookOpen className="h-4 w-4" />
                      {t("myArticles")}
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem asChild>
                    <Link to={localePath("/change-password")}>
                      <KeyRound className="h-4 w-4" />
                      {t("profile")} · Key
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => void handleLogout()}
                className="h-9 gap-1.5 text-muted-foreground hover:text-destructive"
              >
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">{t("logout")}</span>
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 pl-1">
              <Button variant="ghost" size="sm" asChild className="hidden sm:inline-flex">
                <Link to={localePath("/register")}>{t("register")}</Link>
              </Button>
              <Button size="sm" asChild>
                <Link to={localePath("/login")}>{t("login")}</Link>
              </Button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
