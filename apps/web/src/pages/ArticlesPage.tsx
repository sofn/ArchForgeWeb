import type { ColumnDef } from "@tanstack/react-table";
import { ArrowUpRight, BookOpen, LayoutGrid, Search, Table2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { ArticleCard } from "@/components/shared/ArticleCard";
import { DataTable } from "@/components/shared/DataTable";
import { Pagination } from "@/components/shared/Pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { WebArticleSummary } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { useArticles, useCategories } from "@/lib/query/hooks";
import { siteMeta } from "@/lib/site-meta";
import { useDocumentTitle } from "@/lib/use-document-title";
import { usePreferencesStore } from "@/stores/preferencesStore";

const PAGE_SIZE = 12;

export default function ArticlesPage() {
  const { locale, t, localePath } = useI18n();
  useDocumentTitle(siteMeta(locale, "articles").title);
  const [searchParams, setSearchParams] = useSearchParams();

  const categoryIdRaw = searchParams.get("categoryId");
  const categoryId = categoryIdRaw ? Number(categoryIdRaw) : undefined;
  const keyword = searchParams.get("keyword") ?? "";
  const page = Math.max(1, Number(searchParams.get("page")) || 1);

  const [draftKeyword, setDraftKeyword] = useState(keyword);
  const viewMode = usePreferencesStore((s) => s.articlesViewMode);
  const setViewMode = usePreferencesStore((s) => s.setArticlesViewMode);

  const categoriesQuery = useCategories();
  const articlesQuery = useArticles({
    categoryId: Number.isFinite(categoryId) ? categoryId : undefined,
    currentPage: page,
    pageSize: PAGE_SIZE,
    keyword: keyword || undefined,
  });

  const categories = categoriesQuery.data ?? [];
  const articles = articlesQuery.data?.list ?? [];
  const total = articlesQuery.data?.total ?? 0;

  const updateParams = (patch: { categoryId?: number | null; keyword?: string; page?: number }) => {
    const next = new URLSearchParams(searchParams);
    if (patch.categoryId === null) next.delete("categoryId");
    else if (patch.categoryId !== undefined) next.set("categoryId", String(patch.categoryId));

    if (patch.keyword !== undefined) {
      if (patch.keyword.trim()) next.set("keyword", patch.keyword.trim());
      else next.delete("keyword");
    }

    if (patch.page !== undefined) {
      if (patch.page <= 1) next.delete("page");
      else next.set("page", String(patch.page));
    }
    setSearchParams(next);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    updateParams({ keyword: draftKeyword, page: 1 });
  };

  const columns = useMemo<ColumnDef<WebArticleSummary>[]>(
    () => [
      {
        accessorKey: "title",
        header: t("articles.colTitle"),
        cell: ({ row }) => (
          <Link
            to={localePath(`/articles/${row.original.slug}`)}
            className="group inline-flex flex-col gap-0.5"
          >
            <span className="text-foreground group-hover:text-primary font-medium">
              {row.original.title}
            </span>
            {row.original.summary && (
              <span className="text-muted-foreground line-clamp-1 max-w-md text-xs">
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
        accessorKey: "publishTime",
        header: t("articles.colPublished"),
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs tabular-nums">
            {row.original.publishTime ? formatDateTime(row.original.publishTime, locale) : "—"}
          </span>
        ),
      },
      {
        id: "actions",
        header: t("common.actions"),
        enableSorting: false,
        cell: ({ row }) => (
          <Button variant="ghost" size="sm" asChild>
            <Link to={localePath(`/articles/${row.original.slug}`)}>
              {t("common.open")}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        ),
      },
    ],
    [locale, localePath, t]
  );

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div className="space-y-1.5">
          <h1 className="text-3xl font-bold tracking-tight">{t("articles.title")}</h1>
          <p className="text-muted-foreground text-sm">{t("articles.hero")}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
            <div className="relative">
              <Search className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2" />
              <Input
                value={draftKeyword}
                onChange={(e) => setDraftKeyword(e.target.value)}
                placeholder={t("articles.searchPlaceholder")}
                className="h-9 w-56 pl-9 sm:w-64"
              />
            </div>
            <Button type="submit" size="sm" className="h-9">
              {t("articles.search")}
            </Button>
          </form>

          <div className="border-border bg-card inline-flex items-center rounded-lg border p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              aria-label={t("common.gridView")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === "grid"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("common.gridView")}</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label={t("common.tableView")}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
                viewMode === "table"
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{t("common.tableView")}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Category Filter Pills */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant={!categoryId ? "default" : "outline"}
          className="h-8 rounded-full px-3.5 text-xs"
          onClick={() => updateParams({ categoryId: null, page: 1 })}
        >
          {t("articles.all")}
        </Button>
        {categories.map((cat) => (
          <Button
            key={cat.id}
            size="sm"
            variant={categoryId === cat.id ? "default" : "outline"}
            className="h-8 rounded-full px-3.5 text-xs"
            onClick={() => updateParams({ categoryId: cat.id, page: 1 })}
          >
            {cat.name}
            {typeof cat.articleCount === "number" && (
              <span className="ml-1 tabular-nums opacity-70">{cat.articleCount}</span>
            )}
          </Button>
        ))}
      </div>

      {/* Content Area */}
      {viewMode === "table" ? (
        <DataTable
          columns={columns}
          data={articles}
          loading={articlesQuery.isLoading}
          searchable={false}
          enablePagination={false}
          emptyState={
            <div className="text-muted-foreground flex flex-col items-center gap-2 py-4">
              <BookOpen className="h-7 w-7 opacity-40" />
              <p className="text-sm">{t("articles.empty")}</p>
            </div>
          }
        />
      ) : articlesQuery.isLoading ? (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-72 rounded-2xl" />
          ))}
        </div>
      ) : articles.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <BookOpen className="text-muted-foreground/40 mb-3 h-9 w-9" />
            <p className="text-muted-foreground text-sm">{t("articles.empty")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {articles.map((article) => (
            <ArticleCard key={article.id} article={article} />
          ))}
        </div>
      )}

      <Pagination
        page={page}
        pageSize={PAGE_SIZE}
        total={total}
        onPageChange={(nextPage) => updateParams({ page: nextPage })}
      />
    </div>
  );
}
