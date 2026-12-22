export const queryKeys = {
  profile: ["profile"] as const,
  metrics: ["dashboard", "metrics"] as const,
  notices: ["dashboard", "notices"] as const,
  operationLogs: ["dashboard", "operation-logs"] as const,
  categories: ["articles", "categories"] as const,
  articles: (params: {
    categoryId?: number;
    currentPage: number;
    pageSize: number;
    keyword?: string;
  }) => ["articles", "list", params] as const,
  article: (slug: string) => ["articles", "detail", slug] as const,
  myArticles: (params: { currentPage: number; pageSize: number }) =>
    ["articles", "mine", params] as const,
};
