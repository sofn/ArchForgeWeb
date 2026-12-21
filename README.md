# ArchForgeWeb

English | [中文](README.zh-CN.md)

[![CI](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

C-end (consumer) **React Router + shadcn/ui** web client for ArchForge. It talks to **`server-web` on port 8081** exclusively through a built-in same-origin HttpOnly BFF — never exposing tokens to browser storage.

Docs: [https://archforge.lesofn.com](https://archforge.lesofn.com)

## Tech Stack

- **Routing**: React Router v7 (`react-router`) with locale-prefixed routes (`/en`, `/zh`)
- **UI**: shadcn/ui (Radix UI primitives) + Tailwind CSS v4 + Lucide + Sonner
- **State Management**: Zustand (`useAuthStore`, `usePreferencesStore`)
- **Server Data**: TanStack Query (`@tanstack/react-query`) + `openapi-fetch`
- **Tables**: TanStack Table (`@tanstack/react-table`) powering `<DataTable />`
- **Forms**: React Hook Form + Zod (`@hookform/resolvers/zod`)
- **Build & BFF**: Vite 8 + Node 22 HttpOnly BFF server (Nonce CSP, CSRF origin check, per-session single-flight token refresh, rate limiting)
- **Testing**: Vitest + Playwright

## Quick Start

```bash
pnpm install
# Start backend in ../ArchForge: ./gradlew :archforge-server-web:bootRun
pnpm dev
```

Open [http://localhost:3000/en](http://localhost:3000/en).

## Scripts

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
