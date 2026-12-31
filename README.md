# ArchForgeWeb

Try the [web demo](https://demo.lesofn.com) and [admin demo](https://admin-demo.lesofn.com). Public accounts: `demo`, `demo.lead`, `demo.dev`, and `demo.market`; password: `demo123`. Demo data resets daily and shared-account security settings and uploads are restricted. [Report feedback](https://github.com/sofn/ArchForge/issues/new/choose).

English | [中文](README.zh-CN.md)

[![CI](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml/badge.svg)](https://github.com/sofn/ArchForgeWeb/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

C-end (consumer) **React Router + shadcn/ui** web client for ArchForge. It talks to **`server-web` on port 8081** exclusively through a built-in same-origin HttpOnly Node BFF — never exposing tokens to browser storage.

Docs: [https://archforge.lesofn.com](https://archforge.lesofn.com)

## Tech Stack

- **Routing**: React Router v7 (`react-router`) with locale-prefixed routes (`/en`, `/zh`)
- **UI**: shadcn/ui (Radix UI primitives) + Tailwind CSS v4 + Lucide + Sonner
- **State Management**: Zustand (`useAuthStore`, `usePreferencesStore`)
- **Server Data**: TanStack Query (`@tanstack/react-query`) + `openapi-fetch`
- **Tables**: TanStack Table (`@tanstack/react-table`) powering `<DataTable />`
- **Forms**: React Hook Form + Zod (`@hookform/resolvers/zod`)
- **Build & BFF**: Vite 8 + Node 22 HttpOnly BFF server (Nonce CSP, CSRF origin check, per-session single-flight token refresh, rate limiting, server-side `<head>` and sitemap)
- **Testing**: Vitest (with coverage floors) + Playwright

## Quick Start

```bash
pnpm install
# Start backend in ../ArchForge: ./gradlew :archforge-server-web:bootRun
pnpm dev
```

Open [http://localhost:3000/en](http://localhost:3000/en). Local server variables can go in `apps/web/.env.local`.

## Scripts

`pnpm verify` is the single gate — it runs format, lint, typecheck, tests with coverage floors, build and bundle-size budget in one pass.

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

`--e2e` runs Playwright against the production server, `--contract` regenerates the API types and
requires no diff, and `--audit` fails on high/critical advisories. `--json` prints a machine-readable
summary as the last stdout line.

## Configuration

The Node BFF loads `apps/web/.env.local` then `.env` from the same directory; real environment variables win.

| Variable | Default | Purpose |
|----------|---------|---------|
| `API_BASE_URL` | `http://localhost:8081` | Backend origin the Node BFF calls |
| `TRUSTED_PROXY_HOPS` | `0` | Trusted hops from the right in `X-Forwarded-For`; `0` trusts only the socket address |
| `UPSTREAM_TIMEOUT_MS` | `15000` | Timeout for backend calls (minimum 1000) |
| `SITE_URL` | request origin | Public origin for robots.txt, sitemap.xml and rss.xml links |
| `HOSTNAME` | `0.0.0.0` | Listen address |
| `PORT` | `3000` | Listen port |
| `VITE_API_BASE_URL` | `http://localhost:8081` | Build-time browser fallback origin |
| `VITE_ALLOWED_IMAGE_DOMAINS` | (empty) | Extra comma-separated hosts allowed for cover images |
| `E2E_PORT` | `3000` | Port Playwright starts the production server on |
| `E2E_USERNAME` / `E2E_PASSWORD` | (empty) | Credentials for the optional login e2e test |

## Deployment

```bash
docker build -t archforge-web-ui .
docker run -p 3000:3000 \
  -e API_BASE_URL=http://server-web:8081 \
  -e SITE_URL=https://www.example.com \
  archforge-web-ui
```

The server listens on `PORT` (default 3000) and serves `/healthz` for liveness checks. When a
reverse proxy is in front of the container, it must set `X-Forwarded-Proto` and overwrite
`X-Forwarded-Host` (the BFF derives its public origin from it), and `TRUSTED_PROXY_HOPS` must be
set to the number of proxy hops. On the backend side, set `WEB_PUBLIC_URL` to
`<site>/api/proxy` so uploaded files are served through the BFF. Setting it to the site origin
instead only works if the edge proxy also forwards `/web/file/` requests to the backend.
Include the BFF address in `TRUSTED_PROXIES` so per-IP backend limits see real visitors.

## License

MIT
