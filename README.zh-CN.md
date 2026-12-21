# ArchForgeWeb

[English](README.md) | 中文

[![CI](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

ArchForge 的现代化 C 端 Web 客户端。基于 **React Router + shadcn/ui + Tailwind CSS v4 + Zustand + TanStack Query + TanStack Table + React Hook Form + Zod** 构建，内置同源 Node HttpOnly BFF 对接 **`server-web`（8081 端口）**，浏览器零令牌存储。

文档站：[https://archforge.lesofn.com](https://archforge.lesofn.com)

## 技术栈

- **路由**：React Router v7（`react-router`），支持 `/en`、`/zh` 多语言路由与懒加载分包
- **UI**：shadcn/ui（Radix UI 原语）+ Tailwind CSS v4 + Lucide + Sonner
- **状态管理**：Zustand（`useAuthStore`、`usePreferencesStore`）
- **服务端数据**：TanStack Query（`@tanstack/react-query`）+ `openapi-fetch`
- **数据表格**：TanStack Table（`@tanstack/react-table`），通用 `<DataTable />` 驱动我的文章与操作日志表格
- **表单校验**：React Hook Form + Zod（`@hookform/resolvers/zod`）
- **构建与安全 BFF**：Vite 8 + Node 22 HttpOnly BFF（Nonce CSP、同源 CSRF 校验、按会话隔离的单飞令牌刷新与限流）
- **测试**：Vitest + Playwright

## 快速开始

```bash
pnpm install
# 在 ../ArchForge 启动后端: ./gradlew :archforge-server-web:bootRun
pnpm dev
```

访问 [http://localhost:3000/en](http://localhost:3000/en)。

## 常用命令

```bash
pnpm dev
pnpm test
pnpm typecheck
pnpm lint
pnpm build
pnpm --filter @archforge/web start
pnpm --filter @archforge/web size:check
```

## License

MIT
