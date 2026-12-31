# ArchForgeWeb

[English](README.md) | 中文

[![CI](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

ArchForge 的现代化 C 端 Web 客户端。基于 **React Router + shadcn/ui + Tailwind CSS v4 + Zustand + TanStack Query + TanStack Table + React Hook Form + Zod** 构建，内置同源 Node HttpOnly BFF 对接 **`server-web`（8081 端口）**，浏览器零令牌存储。

文档站：[https://archforge.lesofn.com](https://archforge.lesofn.com)

体验 [C 端演示站](https://demo.lesofn.com) 和 [管理台演示站](https://admin-demo.lesofn.com)。公开账号：`demo`、`demo.lead`、`demo.dev`、`demo.market`，密码均为 `demo123`。数据每天重置，共享账号的账号安全设置和上传受到限制。通过 [GitHub issue](https://github.com/sofn/ArchForge/issues/new/choose) 反馈问题。

## 技术栈

- **路由**：React Router v7（`react-router`），支持 `/en`、`/zh` 多语言路由与懒加载分包
- **UI**：shadcn/ui（Radix UI 原语）+ Tailwind CSS v4 + Lucide + Sonner
- **状态管理**：Zustand（`useAuthStore`、`usePreferencesStore`）
- **服务端数据**：TanStack Query（`@tanstack/react-query`）+ `openapi-fetch`
- **数据表格**：TanStack Table（`@tanstack/react-table`），通用 `<DataTable />` 驱动我的文章与操作日志表格
- **表单校验**：React Hook Form + Zod（`@hookform/resolvers/zod`）
- **构建与安全 BFF**：Vite 8 + Node 22 HttpOnly BFF（Nonce CSP、同源 CSRF 校验、按会话隔离的单飞令牌刷新、限流、服务端 `<head>` 与 sitemap）
- **测试**：Vitest（含覆盖率下限）+ Playwright

## 快速开始

```bash
pnpm install
# 在 ../ArchForge 启动后端: ./gradlew :archforge-server-web:bootRun
pnpm dev
```

访问 [http://localhost:3000/en](http://localhost:3000/en)。本地服务端变量可写入 `apps/web/.env.local`。

## 常用命令

`pnpm verify` 是唯一门禁入口：一次运行 format、lint、typecheck、带覆盖率下限的单元测试、构建与包体积预算。

```bash
pnpm verify
pnpm verify --e2e
pnpm verify --contract --audit
node apps/web/scripts/verify.mjs --json
pnpm dev
pnpm --filter @archforge/web start
pnpm --filter @archforge/web size:check
pnpm --filter @archforge/web gen:api
```

`--e2e` 针对生产服务器运行 Playwright；`--contract` 重新生成接口类型并要求无差异；`--audit` 遇到 high/critical 漏洞失败；`--json` 在标准输出最后一行打印机器可读结果。

## 配置

Node BFF 依次加载 `apps/web/.env.local` 与同目录下的 `.env`，真实环境变量优先。

| 变量 | 默认值 | 作用 |
|------|--------|------|
| `API_BASE_URL` | `http://localhost:8081` | Node BFF 调用后端的基础地址 |
| `TRUSTED_PROXY_HOPS` | `0` | 从右信任的 `X-Forwarded-For` 跳数；`0` 只信任 socket 地址 |
| `UPSTREAM_TIMEOUT_MS` | `15000` | 后端调用超时（最小 1000） |
| `SITE_URL` | 请求 origin | robots.txt、sitemap.xml、rss.xml 链接使用的公开源 |
| `HOSTNAME` | `0.0.0.0` | 监听地址 |
| `PORT` | `3000` | 监听端口 |
| `VITE_API_BASE_URL` | `http://localhost:8081` | 构建期浏览器兜底地址 |
| `VITE_ALLOWED_IMAGE_DOMAINS` | （空） | 封面图额外允许的逗号分隔主机 |
| `E2E_PORT` | `3000` | Playwright 启动生产服务器的端口 |
| `E2E_USERNAME` / `E2E_PASSWORD` | （空） | 可选登录 e2e 用例的凭据 |

## 部署

```bash
docker build -t archforge-web-ui .
docker run -p 3000:3000 \
  -e API_BASE_URL=http://server-web:8081 \
  -e SITE_URL=https://www.example.com \
  archforge-web-ui
```

服务器监听 `PORT`（默认 3000），并提供 `/healthz` 存活探针。前面有反向代理时必须设置
`X-Forwarded-Proto` 并覆盖 `X-Forwarded-Host`（BFF 据此推导公开源），且把 `TRUSTED_PROXY_HOPS`
设为代理跳数。后端侧请把 `WEB_PUBLIC_URL` 设为 `<site>/api/proxy` 以经 BFF 提供文件下载；
设为站点源仅在边缘代理同时把 `/web/file/` 请求转发给后端时才可行。
并把 BFF 地址加入 `TRUSTED_PROXIES`，后端按 IP 的限流才能看到真实访客。

## License

MIT
