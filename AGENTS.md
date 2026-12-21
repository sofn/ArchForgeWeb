# AGENTS.md

## Git Commit Rules

- Do NOT append `Co-Authored-By` lines to commit messages.

## Directory Structure

```
apps/web/
├── index.html                  # SPA shell with __CSP_NONCE__ theme bootstrap (zero FOUC)
├── vite.config.ts              # Vite 8 + React + Tailwind v4 + dev BFF/CSP middleware plugin
├── src/
│   ├── main.tsx                # App entry (QueryProvider + TooltipProvider + RouterProvider + Toaster)
│   ├── router.tsx              # React Router v7 routes (/:locale, AuthLayout, AppLayout, ProtectedRoute)
│   ├── pages/                  # Route pages (Home, Articles, ArticleDetail, MyArticles, Write, Notifications, Profile, ChangePassword, Auth)
│   ├── stores/                 # Zustand stores (authStore, preferencesStore)
│   ├── server/                 # Node HttpOnly BFF + Nonce CSP + static/SPA server (dev & prod)
│   ├── components/             # ui/ (shadcn/ui Radix atoms) · shared/ (DataTable, ArticleCard, Markdown…) · layout/ · providers/ · theme/ · boundaries/
│   ├── lib/
│   │   ├── i18n/               # Locale catalog hook (useI18n, translate)
│   │   ├── http/               # client.ts (browser openapi-fetch) · shared.ts · proxy-path.ts · rate-limit.ts · errors.ts
│   │   ├── api/                # Schema-typed endpoint wrappers
│   │   ├── query/              # TanStack Query keys & hooks for all server data
│   │   └── validation/         # Zod schemas for React Hook Form
│   ├── styles/globals.css      # Tailwind v4 theme tokens & Markdown typography
│   └── types/                  # GENERATED schema.d.ts + enums.generated.ts — regenerate, never hand-edit
└── messages/                   # en.json / zh.json i18n catalogs
```

## Tech Stack

- **Routing**: React Router v7 (`react-router`) with locale prefixes (`/en`, `/zh`)
- **UI**: shadcn/ui (Radix UI primitives) + Tailwind CSS v4 + Lucide icons + Sonner toasts
- **Client State**: Zustand (`useAuthStore`, `usePreferencesStore`)
- **Server Data**: TanStack Query (`@tanstack/react-query`) + `openapi-fetch`
- **Tables**: TanStack Table (`@tanstack/react-table`) via reusable `<DataTable />`
- **Forms**: React Hook Form + Zod (`@hookform/resolvers/zod`)
- **Build & Runtime**: Vite 8 + Node 22 HttpOnly BFF server (`dist-server/server/index.js`)

## Quality Gates

- `pnpm lint` — `--max-warnings=0` (ESLint 10 + typescript-eslint + react-hooks `set-state-in-effect` + `no-console`)
- `pnpm typecheck` — client (`tsconfig.json`) + Node BFF server (`tsconfig.server.json`)
- `pnpm test` — Vitest unit tests (routes, client, validation, Zustand stores, i18n, Node BFF security)
- `pnpm build` + `pnpm --filter @archforge/web size:check` — production bundle + gzip size budget
- Commit messages — conventional commits enforced by commitlint + husky

## Security Architecture (HttpOnly BFF, Nonce CSP, Proxy)

- **Credentials are HttpOnly-only.** The BFF (`/api/auth/login|register|logout|refresh`) exchanges backend tokens for `HttpOnly; SameSite=Lax` (and HTTPS `Secure`) cookies. NEVER write tokens to `localStorage`, Zustand, or JS-readable cookies (`hasSession` is the only readable signal).
- **Same-origin API proxy (`/api/proxy/*`)**: validates & normalizes paths to the `web/` prefix allowlist, blocks auth endpoints and upstream redirects (`redirect: "manual"`), allowlists `tokenName` (`Authorization`/`satoken`), isolates single-flight 401 token refresh per `sha256(refreshToken)`, checks `Origin`/`Sec-Fetch-Site` on mutations, and enforces memory-bounded sliding-window rate limits (`TRUSTED_PROXY_HOPS`).
- **Nonce CSP**: both the Vite dev plugin and production `server/index.ts` generate a per-request cryptographic nonce, inject it into `index.html`, and stamp `Content-Security-Policy` + security headers + prod HSTS.
- **AI training bots** are blocked with 403 via `src/lib/bots.ts`.

## Project Context

This repository is the **C-end web client** in the ArchForge multi-repository project.
- Backend: `../ArchForge` → `server-web` (port **8081**). Do **not** call `server-admin` :8080 from here.
- Contracts: `../ArchForge/spec/openapi.yaml` and `enums.yaml`. Sync via `pnpm --filter @archforge/web gen:api`.
- Never introduce Git submodules.
