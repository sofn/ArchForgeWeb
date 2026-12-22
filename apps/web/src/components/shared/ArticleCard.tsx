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
      <Card className="hover:border-primary/40 flex h-full flex-col overflow-hidden transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
        <div className="border-border/60 bg-muted relative aspect-[16/10] w-full overflow-hidden border-b">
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
              <div className="border-border/50 bg-card/70 flex h-11 w-11 items-center justify-center rounded-2xl border shadow-xs backdrop-blur-xs">
                <FileText className="text-primary/70 h-5 w-5" />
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
            <h3 className="text-foreground group-hover:text-primary line-clamp-2 text-base leading-snug font-semibold tracking-tight transition-colors">
              {article.title}
            </h3>
            {article.summary && (
              <p className="text-muted-foreground line-clamp-2 text-sm leading-relaxed">
                {article.summary}
              </p>
            )}
          </div>

          <div className="text-muted-foreground border-border/50 mt-4 flex items-center justify-between border-t pt-3 text-xs">
            <span className="inline-flex items-center gap-1.5 tabular-nums">
              <Calendar className="h-3.5 w-3.5" />
              {article.publishTime ? formatDateTime(article.publishTime, locale) : "—"}
            </span>
            <ArrowUpRight className="text-muted-foreground/60 group-hover:text-primary h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
          </div>
        </CardContent>
      </Card>
    </Link>
  );
}
