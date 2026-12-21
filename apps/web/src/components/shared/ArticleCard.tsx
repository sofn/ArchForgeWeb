import { Link } from "react-router";
import { ArrowUpRight, Calendar, FileText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import type { WebArticleSummary } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { isAllowedImageUrl } from "@/lib/image";

const COVER_GRADIENTS = [
  "from-indigo-500/20 via-violet-500/15 to-sky-500/20",
  "from-emerald-500/20 via-teal-500/15 to-cyan-500/20",
  "from-amber-500/20 via-orange-500/15 to-rose-500/20",
  "from-sky-500/20 via-blue-500/15 to-indigo-500/20",
  "from-fuchsia-500/20 via-purple-500/15 to-indigo-500/20",
];

interface ArticleCardProps {
  article: WebArticleSummary;
}

export function ArticleCard({ article }: ArticleCardProps) {
  const { locale, localePath } = useI18n();
  const hasCover = Boolean(article.coverImageUrl && isAllowedImageUrl(article.coverImageUrl));
  const gradient = COVER_GRADIENTS[(article.id ?? 0) % COVER_GRADIENTS.length];

  return (
    <Link to={localePath(`/articles/${article.slug}`)} className="group block h-full">
      <Card className="flex h-full flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md">
        <div className="relative aspect-[16/10] w-full overflow-hidden border-b border-border/60 bg-muted">
          {hasCover ? (
            <img
              src={article.coverImageUrl}
              alt={article.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div
              className={`flex h-full w-full items-center justify-center bg-gradient-to-br ${gradient}`}
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-border/50 bg-card/70 shadow-xs backdrop-blur-xs">
                <FileText className="h-5 w-5 text-primary/70" />
              </div>
            </div>
          )}
          {article.categoryName && (
            <div className="absolute top-3 left-3">
              <Badge
                variant="secondary"
                className="bg-card/90 text-foreground shadow-xs backdrop-blur-md"
              >
                {article.categoryName}
              </Badge>
            </div>
          )}
        </div>

        <CardContent className="flex flex-1 flex-col justify-between p-5">
          <div className="space-y-2">
            <h3 className="line-clamp-2 text-base font-semibold leading-snug tracking-tight text-foreground transition-colors group-hover:text-primary">
              {article.title}
            </h3>
            {article.summary && (
              <p className="line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                {article.summary}
              </p>
            )}
          </div>

          <div className="mt-4 flex items-center justify-between pt-3 text-xs text-muted-foreground border-t border-border/50">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="h-3.5 w-3.5" />
              {article.publishTime ? formatDateTime(article.publishTime, locale) : "—"}
            </span>
            <ArrowUpRight className="h-4 w-4 text-muted-foreground/60 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
