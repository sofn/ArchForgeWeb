import { api, unwrap } from "@/lib/http/client";
import type {
  FileUploadResponse,
  PageResult,
  WebArticleCreateRequest,
  WebArticleDetail,
  WebArticleUpdateRequest,
  WebArticleSummary,
  WebCategory,
} from "./types";

export async function getCategories(): Promise<WebCategory[]> {
  return unwrap<WebCategory[]>(api.GET("/web/categories"));
}

export async function getArticles(
  categoryId?: number,
  currentPage = 1,
  pageSize = 10,
  keyword?: string
): Promise<PageResult<WebArticleSummary>> {
  return unwrap<PageResult<WebArticleSummary>>(
    api.GET("/web/articles", {
      params: { query: { categoryId, currentPage, pageSize, keyword } },
    })
  );
}

export async function getMyArticles(
  currentPage = 1,
  pageSize = 10
): Promise<PageResult<WebArticleSummary>> {
  return unwrap<PageResult<WebArticleSummary>>(
    api.GET("/web/user/articles", { params: { query: { currentPage, pageSize } } })
  );
}

export async function getArticle(slug: string): Promise<WebArticleDetail> {
  return unwrap<WebArticleDetail>(api.GET("/web/articles/{slug}", { params: { path: { slug } } }));
}

/** A one-time token; the backend spends it on the first POST that carries it. */
export async function getIdempotencyToken(): Promise<string> {
  return unwrap<string>(api.GET("/web/idempotent/token"));
}

export async function createArticle(
  data: WebArticleCreateRequest,
  idempotencyToken: string
): Promise<number> {
  return unwrap<number>(
    api.POST("/web/articles", {
      body: data,
      headers: { "X-Idempotent-Token": idempotencyToken },
    })
  );
}

export async function updateArticle(id: number, data: WebArticleUpdateRequest): Promise<boolean> {
  return unwrap<boolean>(
    api.PUT("/web/user/articles/{id}", { params: { path: { id } }, body: data })
  );
}

export async function deleteArticle(id: number): Promise<boolean> {
  return unwrap<boolean>(api.DELETE("/web/user/articles/{id}", { params: { path: { id } } }));
}

export async function uploadImage(file: File): Promise<FileUploadResponse> {
  const form = new FormData();
  form.append("file", file);
  // Schema types binary fields as strings; at runtime openapi-fetch passes FormData straight to fetch.
  return unwrap<FileUploadResponse>(
    api.POST("/web/file/upload", { body: form as unknown as { file: string } })
  );
}
