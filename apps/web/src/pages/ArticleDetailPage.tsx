import { ArrowLeft, Calendar, Clock } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Markdown } from "@/components/shared/Markdown";
import { ShareButtons } from "@/components/shared/ShareButtons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { isAllowedImageUrl } from "@/lib/image";
import { useArticle } from "@/lib/query/hooks";
import { SITE_NAME } from "@/lib/site-meta";
import { useDocumentTitle } from "@/lib/use-document-title";

function estimateReadingMinutes(content: string): number {
  const words = content.trim().split(/\s+/).length;
  const cjkChars = (content.match(/[\u4e00-\u9fff]/g) ?? []).length;
  const effectiveWords = words + cjkChars * 0.6;
  return Math.max(1, Math.round(effectiveWords / 220));
}

export default function ArticleDetailPage() {
  const { slug = "" } = useParams<{ slug: string }>();
  const { locale, t, localePath } = useI18n();
  const [progress, setProgress] = useState(0);

  const articleQuery = useArticle(slug);
  useDocumentTitle(articleQuery.data ? `${articleQuery.data.title} — ${SITE_NAME}` : undefined);

  useEffect(() => {
    const onScroll = () => {
      const scrollable = document.documentElement.scrollHeight - window.innerHeight;
      if (scrollable <= 0) {
        setProgress(0);
        return;
      }
      setProgress(Math.min(100, Math.max(0, (window.scrollY / scrollable) * 100)));
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  if (articleQuery.isLoading) {
    return (
      <div className="mx-auto max-w-3xl space-y-6 py-4">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-10 w-3/4" />
        <Skeleton className="h-64 w-full rounded-2xl" />
        <Skeleton className="h-40 w-full" />
      </div>
    );
  }

  if (articleQuery.isError || !articleQuery.data) {
    return (
      <div className="mx-auto max-w-xl py-16 text-center">
        <Card>
          <CardContent className="space-y-4 p-8">
            <h1 className="text-xl font-semibold">{t("errors.not_found")}</h1>
            <Button asChild>
              <Link to={localePath("/articles")}>{t("articles.back")}</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  const article = articleQuery.data;
  const readingMinutes = estimateReadingMinutes(article.content ?? "");
  const hasCover = Boolean(article.coverImageUrl && isAllowedImageUrl(article.coverImageUrl));

  return (
    <>
      {/* Top reading progress indicator */}
      <div className="fixed inset-x-0 top-16 z-30 h-0.5 bg-transparent">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-[width] duration-75"
          style={{ width: `${progress}%` }}
        />
      </div>

      <article className="mx-auto max-w-3xl space-y-8 pb-8">
        <div>
          <Button variant="ghost" size="sm" asChild className="text-muted-foreground -ml-2">
            <Link to={localePath("/articles")}>
              <ArrowLeft className="h-4 w-4" />
              {t("articles.back")}
            </Link>
          </Button>
        </div>

        <header className="space-y-4">
          <div className="flex flex-wrap items-center gap-2.5">
            {article.categoryName && <Badge>{article.categoryName}</Badge>}
            <span className="text-muted-foreground inline-flex items-center gap-1 text-xs">
              <Clock className="h-3.5 w-3.5" />
              {t("common.minRead", { minutes: readingMinutes })}
            </span>
            {article.publishTime && (
              <span className="text-muted-foreground inline-flex items-center gap-1 text-xs tabular-nums">
                <Calendar className="h-3.5 w-3.5" />
                {formatDateTime(article.publishTime, locale)}
              </span>
            )}
          </div>

          <h1 className="text-foreground text-3xl leading-tight font-bold tracking-tight sm:text-4xl">
            {article.title}
          </h1>

          {article.summary && (
            <p className="text-muted-foreground text-lg leading-relaxed">{article.summary}</p>
          )}

          <div className="flex items-center justify-between pt-2">
            <ShareButtons title={article.title} />
          </div>
        </header>

        <Separator />

        {hasCover && (
          <div className="border-border/70 bg-muted overflow-hidden rounded-2xl border shadow-xs">
            <img
              src={article.coverImageUrl}
              alt={article.title}
              referrerPolicy="no-referrer"
              className="max-h-[420px] w-full object-cover"
            />
          </div>
        )}

        <div className="border-border/60 bg-card rounded-2xl border p-6 sm:p-8">
          <Markdown content={article.content ?? ""} />
        </div>
      </article>
    </>
  );
}
