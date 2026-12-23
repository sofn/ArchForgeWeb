import { zodResolver } from "@hookform/resolvers/zod";
import {
  Bold,
  Code,
  Columns2,
  Eye,
  Heading2,
  ImagePlus,
  Italic,
  Link as LinkIcon,
  PenLine,
  Quote,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import { Markdown } from "@/components/shared/Markdown";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import type { WebArticleDetail } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import {
  useArticle,
  useCategories,
  useCreateArticle,
  useIdempotencyToken,
  useUpdateArticle,
  useUploadImage,
} from "@/lib/query/hooks";
import { writeArticleSchema, type WriteArticleValues } from "@/lib/validation/article";
import { usePreferencesStore } from "@/stores/preferencesStore";
import { CmsArticleStatus } from "@/types/enums.generated";

const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

export default function WriteArticlePage() {
  // /write creates; /write?edit=<slug> edits the author's own draft or rejected article
  const [searchParams] = useSearchParams();
  const slug = searchParams.get("edit");
  const articleQuery = useArticle(slug ?? "");
  if (slug && articleQuery.isPending) return <Skeleton className="h-96 w-full rounded-2xl" />;
  if (slug && !articleQuery.data) {
    return <Alert variant="destructive">{articleQuery.error?.message}</Alert>;
  }
  // key: the form reads its initial values once, so it must remount when the article arrives
  return (
    <ArticleForm
      key={articleQuery.data?.id ?? "new"}
      article={slug ? articleQuery.data : undefined}
    />
  );
}

/** The write form. With an `article` it edits the author's own draft or rejected article. */
function ArticleForm({ article }: { article?: WebArticleDetail }) {
  const { t, localePath } = useI18n("write");
  const navigate = useNavigate();

  const [coverFileId, setCoverFileId] = useState<number | null>(article?.coverImageFileId ?? null);
  const [coverPreview, setCoverPreview] = useState(article?.coverImageUrl ?? "");
  const [formError, setFormError] = useState("");

  const coverInputRef = useRef<HTMLInputElement>(null);
  const insertInputRef = useRef<HTMLInputElement>(null);

  const editorLayout = usePreferencesStore((s) => s.editorLayout);
  const setEditorLayout = usePreferencesStore((s) => s.setEditorLayout);

  const categoriesQuery = useCategories();
  const createArticle = useCreateArticle();
  const updateArticle = useUpdateArticle();
  const tokenQuery = useIdempotencyToken(!article);
  const uploadImage = useUploadImage();

  const {
    register,
    control,
    handleSubmit,
    setValue,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<WriteArticleValues>({
    resolver: zodResolver(writeArticleSchema),
    defaultValues: {
      title: article?.title ?? "",
      categoryId: article?.categoryId ? String(article.categoryId) : "",
      summary: article?.summary ?? "",
      content: article?.content ?? "",
    },
  });

  const contentValue = useWatch({ control, name: "content" }) ?? "";

  const validateImageFile = (file: File): boolean => {
    if (file.size > MAX_IMAGE_SIZE) {
      setFormError(t("error_file_too_large"));
      return false;
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setFormError(t("error_file_type"));
      return false;
    }
    return true;
  };

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !validateImageFile(file)) return;
    try {
      const res = await uploadImage.mutateAsync(file);
      setCoverFileId(res.fileId);
      setCoverPreview(res.url);
      setFormError("");
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_upload"));
    }
  };

  const handleInsertImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !validateImageFile(file)) return;
    try {
      const res = await uploadImage.mutateAsync(file);
      const current = getValues("content") || "";
      setValue(
        "content",
        `${current}${current.endsWith("\n") || !current ? "" : "\n"}![${res.name}](${res.url})\n`,
        {
          shouldValidate: true,
        }
      );
      setFormError("");
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_insert"));
    }
  };

  const appendSnippet = (snippet: string) => {
    const current = getValues("content") || "";
    setValue("content", `${current}${current && !current.endsWith("\n") ? "\n" : ""}${snippet}`, {
      shouldValidate: true,
    });
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError("");
    const data = {
      categoryId: Number(values.categoryId),
      title: values.title,
      summary: values.summary,
      content: values.content,
      coverImageFileId: coverFileId ?? undefined,
    };
    try {
      if (article) {
        await updateArticle.mutateAsync({
          id: article.id,
          data: { ...data, version: article.version },
        });
        toast.success(t("saved"));
      } else {
        if (!tokenQuery.data) return;
        await createArticle.mutateAsync({ data, idempotencyToken: tokenQuery.data });
        toast.success(t("submitted"));
      }
      void navigate(localePath("/articles/me"));
    } catch (err: unknown) {
      // a failed attempt may already have spent the token
      if (!article) void tokenQuery.refetch();
      setFormError(err instanceof Error ? err.message : t("error_publish"));
    }
  });

  const categories = categoriesQuery.data ?? [];

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
          <p className="text-muted-foreground text-sm">{t("subtitle")}</p>
        </div>

        <div className="border-border bg-card inline-flex items-center rounded-lg border p-0.5">
          {(
            [
              { id: "write", label: t("modeWrite"), icon: PenLine },
              { id: "split", label: t("modeSplit"), icon: Columns2 },
              { id: "preview", label: t("modePreview"), icon: Eye },
            ] as const
          ).map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setEditorLayout(id)}
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md px-3 text-xs font-medium transition-colors ${
                editorLayout === id
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          ))}
        </div>
      </div>

      {formError && <Alert variant="destructive">{formError}</Alert>}

      {article?.status === CmsArticleStatus.REJECTED && article.rejectReason && (
        <Alert variant="destructive">
          {t("rejectedBecause")}：{article.rejectReason}
        </Alert>
      )}

      <form onSubmit={onSubmit} className="space-y-6">
        <Card>
          <CardContent className="grid grid-cols-1 gap-5 p-6 lg:grid-cols-3">
            <div className="space-y-4 lg:col-span-2">
              <div className="space-y-1.5">
                <Label htmlFor="article-title">{t("title_label")}</Label>
                <Input
                  id="article-title"
                  placeholder={t("title_placeholder")}
                  className="h-11 text-base font-medium"
                  {...register("title")}
                />
                {errors.title && <p className="text-destructive text-xs">{t("error_required")}</p>}
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>{t("category")}</Label>
                  <Controller
                    control={control}
                    name="categoryId"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={field.onChange}>
                        <SelectTrigger>
                          <SelectValue placeholder={t("category_placeholder")} />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((cat) => (
                            <SelectItem key={cat.id} value={String(cat.id)}>
                              {cat.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  {errors.categoryId && (
                    <p className="text-destructive text-xs">{t("error_required")}</p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="article-summary">{t("summary")}</Label>
                  <Input
                    id="article-summary"
                    placeholder={t("summary_placeholder")}
                    {...register("summary")}
                  />
                </div>
              </div>
            </div>

            {/* Cover Image Dropzone */}
            <div className="space-y-1.5">
              <Label>{t("cover")}</Label>
              <input
                ref={coverInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
                className="hidden"
                onChange={(e) => void handleCoverUpload(e)}
              />
              {coverPreview ? (
                <div className="group border-border bg-muted relative aspect-[16/10] overflow-hidden rounded-xl border">
                  <img
                    src={coverPreview}
                    alt="Cover preview"
                    className="h-full w-full object-cover"
                  />
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    onClick={() => {
                      setCoverFileId(null);
                      setCoverPreview("");
                    }}
                    className="absolute top-2 right-2 h-7 px-2 text-xs"
                  >
                    <X className="h-3.5 w-3.5" />
                    {t("removeCover")}
                  </Button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => coverInputRef.current?.click()}
                  className="border-border bg-muted/30 hover:border-primary/50 hover:bg-muted/60 flex aspect-[16/10] w-full cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-4 text-center transition-colors"
                >
                  <Upload className="text-muted-foreground h-5 w-5" />
                  <span className="text-foreground text-xs font-medium">{t("cover")}</span>
                  <span className="text-muted-foreground text-[11px]">{t("coverHint")}</span>
                </button>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Markdown Editor + Live Preview */}
        <Card className="overflow-hidden">
          <div className="border-border/80 bg-muted/40 flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2">
            <div className="flex flex-wrap items-center gap-1">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("## Heading\n")}
                aria-label="Heading"
              >
                <Heading2 className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("**bold text**")}
                aria-label="Bold"
              >
                <Bold className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("*italic text*")}
                aria-label="Italic"
              >
                <Italic className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("> Quote\n")}
                aria-label="Quote"
              >
                <Quote className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("```ts\n// code\n```\n")}
                aria-label="Code"
              >
                <Code className="h-4 w-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => appendSnippet("[Link text](https://example.com)")}
                aria-label="Link"
              >
                <LinkIcon className="h-4 w-4" />
              </Button>

              <input
                ref={insertInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
                className="hidden"
                onChange={(e) => void handleInsertImage(e)}
              />
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 gap-1.5 text-xs"
                onClick={() => insertInputRef.current?.click()}
              >
                <ImagePlus className="h-3.5 w-3.5" />
                {t("insertImage")}
              </Button>
            </div>

            <span className="text-muted-foreground text-xs tabular-nums">
              {contentValue.length} chars
            </span>
          </div>

          <div
            className={`grid min-h-[420px] ${
              editorLayout === "split"
                ? "grid-cols-1 divide-y lg:grid-cols-2 lg:divide-x lg:divide-y-0"
                : "grid-cols-1"
            }`}
          >
            {editorLayout !== "preview" && (
              <div className="p-4">
                <Textarea
                  placeholder={t("content_placeholder")}
                  className="min-h-[390px] resize-none border-0 bg-transparent p-0 font-mono text-sm leading-relaxed shadow-none focus-visible:ring-0"
                  {...register("content")}
                />
                {errors.content && (
                  <p className="text-destructive mt-2 text-xs">{t("error_required")}</p>
                )}
              </div>
            )}

            {editorLayout !== "write" && (
              <div className="bg-muted/15 max-h-[520px] overflow-y-auto p-6">
                {contentValue.trim() ? (
                  <Markdown content={contentValue} />
                ) : (
                  <p className="text-muted-foreground text-sm">{t("previewEmpty")}</p>
                )}
              </div>
            )}
          </div>
        </Card>

        <div className="flex items-center justify-end gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={() => void navigate(localePath("/articles/me"))}
          >
            {t("cancel")}
          </Button>
          <Button
            type="submit"
            size="lg"
            disabled={
              isSubmitting ||
              createArticle.isPending ||
              updateArticle.isPending ||
              (!article && !tokenQuery.data)
            }
          >
            {isSubmitting || createArticle.isPending || updateArticle.isPending
              ? t("submitting")
              : t("submit")}
          </Button>
        </div>
      </form>
    </div>
  );
}
