import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpRight, Copy, FileText, LayoutGrid, PenSquare, Table2 } from "lucide-react";
import { useMemo } from "react";
import { Link, useSearchParams } from "react-router";
import { toast } from "sonner";
import { ArticleCard } from "@/components/shared/ArticleCard";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { WebArticleSummary } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { useMyArticles } from "@/lib/query/hooks";
import { usePreferencesStore } from "@/stores/preferencesStore";

const PAGE_SIZE = 20;

export default function MyArticlesPage() {
  const { locale, t, localePath } = useI18n();
  const [searchParams, setSearchParams] = useSearchParams();
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  const viewMode = usePreferencesStore((s) => s.myArticlesViewMode);
  const setViewMode = usePreferencesStore((s) => s.setMyArticlesViewMode);

  const query = useMyArticles(page, PAGE_SIZE);
  const articles = query.data?.list ?? [];
  const total = query.data?.total ?? 0;

  const columns = useMemo<ColumnDef<WebArticleSummary>[]>(
    () => [
      {
        accessorKey: "title",
        header: t("articles.colTitle"),
        cell: ({ row }) => (
          <Link
            to={localePath(`/articles/${row.original.slug}`)}
            className="group flex flex-col gap-0.5"
          >
            <span className="font-medium text-foreground group-hover:text-primary">
              {row.original.title}
            </span>
            {row.original.summary && (
              <span className="line-clamp-1 max-w-md text-xs text-muted-foreground">
                {row.original.summary}
              </span>
            )}
          </Link>
        ),
      },
      {
        accessorKey: "categoryName",
        header: t("articles.colCategory"),
        cell: ({ row }) =>
          row.original.categoryName ? (
            <Badge variant="secondary">{row.original.categoryName}</Badge>
          ) : (
            "—"
          ),
      },
      {
        id: "status",
        header: t("common.status"),
        accessorFn: (row) => (row.publishTime ? "published" : "draft"),
        cell: ({ row }) =>
          row.original.publishTime ? (
            <Badge variant="success">{t("articles.myArticles.publishedHint")}</Badge>
          ) : (
            <Badge variant="warning">{t("articles.myArticles.draftHint")}</Badge>
          ),
      },
      {
        accessorKey: "publishTime",
        header: t("articles.colPublished"),
        cell: ({ row }) => (
          <span className="text-xs text-muted-foreground tabular-nums">
            {row.original.publishTime ? formatDateTime(row.original.publishTime, locale) : "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: t("common.actions"),
        enableSorting: false,
        cell: ({ row }) => {
          const href = localePath(`/articles/${row.original.slug}`);
          return (
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="sm" asChild>
                <Link to={href}>
                  {t("common.open")}
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </Button>
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                aria-label={t("common.copyLink")}
                onClick={() => {
                  const full = `${window.location.origin}${href}`;
                  void navigator.clipboard
                    .writeText(full)
                    .then(() => toast.success(t("common.copied")));
                }}
              >
                <Copy className="h-3.5 w-3.5" />
              </Button>
            </div>
          );
        },
      },
    ],
    [locale, localePath, t]
  );

  const handlePageChange = (nextPage: number) => {
    const next = new URLSearchParams(searchParams);
    if (nextPage <= 1) next.delete("page");
    else next.set("page", String(nextPage));
    setSearchParams(next);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold tracking-tight">{t("articles.myArticles.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("articles.myArticles.subtitle")}</p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              {t("common.tableView")}
            </button>
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === "grid"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              {t("common.gridView")}
            </button>
          </div>

          <Button asChild>
            <Link to={localePath("/write")}>
              <PenSquare className="h-4 w-4" />
              {t("articles.myArticles.write")}
            </Link>
          </Button>
        </div>
      </div>

      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={articles}
          loading={query.isLoading}
          searchPlaceholder={t("articles.searchPlaceholder")}
          enablePagination={false}
          emptyState={
            <div className="flex flex-col items-center gap-3 py-6">
              <FileText className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{t("articles.myArticles.empty")}</p>
              <Button size="sm" asChild>
                <Link to={localePath("/write")}>{t("articles.myArticles.write")}</Link>
              </Button>
            </div>
          }
        />
      ) : query.isLoading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-16 text-center">
            <FileText className="h-9 w-9 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">{t("articles.myArticles.empty")}</p>
            <Button asChild>
              <Link to={localePath("/write")}>{t("articles.myArticles.write")}</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      )}

      <Pagination page={page} pageSize={PAGE_SIZE} total={total} onPageChange={handlePageChange} />
    </div>
  );
}
