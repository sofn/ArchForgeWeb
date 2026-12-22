import type { AppLocale } from "./routes.js";

export const SITE_NAME = "ArchForgeWeb";

export interface SitePageMeta {
  title: string;
  description: string;
}

export const SITE_META: Record<
  AppLocale,
  { default: SitePageMeta; home: SitePageMeta; articles: SitePageMeta }
> = {
  en: {
    default: {
      title: "ArchForgeWeb — Modern Community & Workspace",
      description: "A refined C-end experience powered by ArchForge.",
    },
    home: {
      title: "ArchForgeWeb — Home",
      description:
        "Your workspace at a glance: live metrics, notices, activity logs, and curated community articles.",
    },
    articles: {
      title: "Articles — ArchForgeWeb",
      description: "Explore deep dives, engineering notes, and insights from the community.",
    },
  },
  zh: {
    default: {
      title: "ArchForgeWeb — 现代社区与工作台",
      description: "基于 ArchForge 后端构建的现代化 C 端门户与内容创作平台。",
    },
    home: {
      title: "ArchForgeWeb — 首页",
      description: "一览平台脉搏：实时指标、系统通知、个人操作日志与精选社区文章。",
    },
    articles: {
      title: "文章 — ArchForgeWeb",
      description: "探索社区最新深度技术文章、工程实践与精选见解。",
    },
  },
};

export function siteMeta(locale: AppLocale, page: "default" | "home" | "articles"): SitePageMeta {
  return SITE_META[locale][page] ?? SITE_META[locale].default;
}
