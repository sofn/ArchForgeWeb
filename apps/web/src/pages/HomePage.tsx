import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  FileText,
  LogIn,
  PenSquare,
  RefreshCw,
  Sparkles,
  User,
  Users,
  Wifi,
} from "lucide-react";
import { Link } from "react-router";
import { ArticleCard } from "@/components/shared/ArticleCard";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { useArticles, useMetrics, useNotices, useOperationLogs } from "@/lib/query/hooks";
import { siteMeta } from "@/lib/site-meta";
import { useDocumentTitle } from "@/lib/use-document-title";
import { queryKeys } from "@/lib/query/keys";
import { useAuthStore } from "@/stores/authStore";

function getGreetingKey(): "greeting_morning" | "greeting_afternoon" | "greeting_evening" {
  const hour = new Date().getHours();
  if (hour < 12) return "greeting_morning";
  if (hour < 18) return "greeting_afternoon";
  return "greeting_evening";
}

export default function HomePage() {
  const { locale, t, localePath } = useI18n();
  useDocumentTitle(siteMeta(locale, "home").title);
  const queryClient = useQueryClient();
  const authenticated = useAuthStore((s) => s.authenticated);
  const user = useAuthStore((s) => s.user);

  const metricsQuery = useMetrics(authenticated);
  const noticesQuery = useNotices(authenticated);
  const logsQuery = useOperationLogs(authenticated);
  const articlesQuery = useArticles({ currentPage: 1, pageSize: 4 });

  const displayName = user?.nickname || user?.username || t("home.guest");
  const greeting = t(`home.${getGreetingKey()}`);
  const isRefreshing = metricsQuery.isFetching || noticesQuery.isFetching;

  const handleRefresh = () => {
    void queryClient.invalidateQueries({ queryKey: queryKeys.metrics });
    void queryClient.invalidateQueries({ queryKey: queryKeys.notices });
    void queryClient.invalidateQueries({ queryKey: ["articles"] });
    if (authenticated) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.operationLogs });
    }
  };

  const statCards = [
    {
      label: t("home.userTotal"),
      value: metricsQuery.data?.userTotal,
      icon: Users,
      accent: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    },
    {
      label: t("home.onlineNow"),
      value: metricsQuery.data?.onlineNow,
      icon: Wifi,
      accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
    {
      label: t("home.todayLogin"),
      value: metricsQuery.data?.todayLogin,
      icon: LogIn,
      accent: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
    },
    {
      label: t("home.todayOperation"),
      value: metricsQuery.data?.todayOperation,
      icon: Activity,
      accent: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    },
  ];

  const quickLinks = [
    {
      to: localePath("/articles"),
      label: t("home.allArticles"),
      icon: BookOpen,
      tone: "text-indigo-600 dark:text-indigo-400 bg-indigo-500/10",
    },
    {
      to: localePath("/write"),
      label: t("home.write"),
      icon: PenSquare,
      tone: "text-emerald-600 dark:text-emerald-400 bg-emerald-500/10",
    },
    {
      to: localePath("/notifications"),
      label: t("home.notifications"),
      icon: Bell,
      tone: "text-amber-600 dark:text-amber-400 bg-amber-500/10",
    },
    {
      to: localePath("/profile"),
      label: t("home.profile"),
      icon: User,
      tone: "text-sky-600 dark:text-sky-400 bg-sky-500/10",
    },
  ];

  const featuredArticles = articlesQuery.data?.list ?? [];
  const latestNotices = (noticesQuery.data ?? []).slice(0, 5);
  const latestLogs = (logsQuery.data ?? []).slice(0, 5);

  return (
    <div className="space-y-8">
      {/* Editorial Hero Banner */}
      <section className="hero-mesh border-border/80 bg-card relative overflow-hidden rounded-3xl border p-6 sm:p-8 lg:p-10">
        <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl space-y-3">
            <Badge variant="default" className="gap-1.5 px-3 py-1">
              <Sparkles className="h-3.5 w-3.5" />
              {t("home.badge")}
            </Badge>
            <h1 className="text-foreground text-3xl font-bold tracking-tight sm:text-4xl">
              {greeting}
              {t("home.colon")}
              {displayName}
            </h1>
            <p className="text-muted-foreground text-base leading-relaxed">{t("home.welcome")}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button asChild size="lg">
              <Link to={localePath("/articles")}>
                <BookOpen className="h-4 w-4" />
                {t("home.allArticles")}
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link to={localePath("/write")}>
                <PenSquare className="h-4 w-4" />
                {t("home.write")}
              </Link>
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleRefresh}
              aria-label={t("home.refresh")}
              className="border-border/70 bg-card/80 h-11 w-11 rounded-xl border"
            >
              <RefreshCw className={`h-4 w-4 ${isRefreshing ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </div>
      </section>

      {/* Platform Pulse KPI Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-muted-foreground text-sm font-semibold tracking-wider uppercase">
            {t("home.metrics_title")}
          </h2>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {statCards.map(({ label, value, icon: Icon, accent }) => (
            <Card key={label} className="hover:border-primary/30 transition-all duration-150">
              <CardContent className="flex items-center justify-between p-5">
                <div className="space-y-1">
                  <p className="text-muted-foreground text-xs font-medium">{label}</p>
                  {metricsQuery.isLoading ? (
                    <Skeleton className="h-8 w-16" />
                  ) : (
                    <p className="text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">
                      {value ?? 0}
                    </p>
                  )}
                </div>
                <div
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${accent}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </section>

      {/* Quick Links Bar */}
      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {quickLinks.map(({ to, label, icon: Icon, tone }) => (
          <Link key={to} to={to} className="group">
            <Card className="hover:border-primary/40 transition-all duration-150 hover:-translate-y-0.5 hover:shadow-sm">
              <CardContent className="flex items-center gap-3 p-4">
                <span
                  className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${tone}`}
                >
                  <Icon className="h-4 w-4" />
                </span>
                <span className="text-foreground group-hover:text-primary truncate text-sm font-medium">
                  {label}
                </span>
              </CardContent>
            </Card>
          </Link>
        ))}
      </section>

      {/* Featured Published Articles */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold tracking-tight">{t("home.latestArticles")}</h2>
          <Button variant="ghost" size="sm" asChild className="text-primary gap-1">
            <Link to={localePath("/articles")}>
              {t("home.viewAll")}
              <ArrowRight className="h-4 w-4" />
            </Link>
          </Button>
        </div>

        {articlesQuery.isLoading ? (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-72 rounded-2xl" />
            ))}
          </div>
        ) : featuredArticles.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center justify-center py-12 text-center">
              <FileText className="text-muted-foreground/50 mb-3 h-8 w-8" />
              <p className="text-muted-foreground text-sm">{t("home.noArticles")}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {featuredArticles.map((article) => (
              <ArticleCard key={article.id} article={article} />
            ))}
          </div>
        )}
      </section>

      {/* Bento: System Notices & Recent Activity */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Bell className="text-primary h-4 w-4" />
              {t("home.latestNotices")}
            </CardTitle>
            <Button variant="ghost" size="sm" asChild className="text-muted-foreground h-8 text-xs">
              <Link to={localePath("/notifications")}>{t("home.viewAll")}</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {noticesQuery.isLoading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)
            ) : latestNotices.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                {t("home.noNotices")}
              </p>
            ) : (
              latestNotices.map((notice) => (
                <div
                  key={notice.id}
                  className="border-border/60 bg-muted/30 hover:bg-muted/60 rounded-xl border p-3.5 transition-colors"
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-foreground text-sm font-medium">{notice.title}</p>
                    <span className="text-muted-foreground shrink-0 text-[11px] tabular-nums">
                      {formatDateTime(notice.createTime, locale)}
                    </span>
                  </div>
                  {notice.content && (
                    <p className="text-muted-foreground mt-1 line-clamp-2 text-xs">
                      {notice.content}
                    </p>
                  )}
                </div>
              ))
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <Activity className="text-primary h-4 w-4" />
              {t("home.latestLogs")}
            </CardTitle>
            {authenticated && (
              <Button
                variant="ghost"
                size="sm"
                asChild
                className="text-muted-foreground h-8 text-xs"
              >
                <Link to={localePath("/notifications")}>{t("home.viewAll")}</Link>
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-2.5">
            {!authenticated ? (
              <div className="flex flex-col items-center justify-center gap-3 py-8 text-center">
                <p className="text-muted-foreground text-sm">{t("home.noLogs")}</p>
                <Button size="sm" variant="outline" asChild>
                  <Link to={localePath("/login")}>{t("nav.login")}</Link>
                </Button>
              </div>
            ) : logsQuery.isLoading ? (
              Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-12 w-full" />)
            ) : latestLogs.length === 0 ? (
              <p className="text-muted-foreground py-6 text-center text-sm">
                {t("notifications.noLogs")}
              </p>
            ) : (
              latestLogs.map((logItem) => (
                <div
                  key={logItem.id}
                  className="border-border/60 bg-muted/30 flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3"
                >
                  <div className="min-w-0">
                    <p className="text-foreground truncate text-sm font-medium">
                      {logItem.summary || logItem.module}
                    </p>
                    <p className="text-muted-foreground truncate text-xs">
                      {logItem.module} · @{logItem.username}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge variant="secondary">{logItem.module}</Badge>
                    <span className="text-muted-foreground hidden text-[11px] tabular-nums sm:inline">
                      {formatDateTime(logItem.operatingTime, locale)}
                    </span>
                  </div>
                </div>
              ))
            )}
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
