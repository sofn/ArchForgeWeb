# AGENTS.md

Guidance for agents working in **ArchForgeWeb**, the C-end React Router + Vite client with its
own Node HttpOnly BFF. This file is the canonical guide for this repository.

## Git Commit Rules

- Do NOT append `Co-Authored-By` lines to commit messages.
- Use Conventional Commits (`type(scope): summary`, at most 108 characters) and explain *why* in
  the body.
- Every commit of a change ends with `Change: ../codeplans/ArchForge/changes/<dir>` (the archive
  lives outside this repository, in `../codeplans/ArchForge/changes/`).

## Workflow: Plan Before Execute

The shared workflow lives in `../ArchForge/AGENTS.md`; follow it for every non-trivial change.
The short version for this repository:

1. **Write a plan first** — create `../codeplans/ArchForge/changes/<date>-<topic>/` with
   `spec.md`, `tasks.md` and an `execution-log.md` (as work proceeds).
2. **Classify the change** — `node apps/web/scripts/change-tier.mjs` (or with `--paths ...`).
   T2 paths are owned in `.github/CODEOWNERS`: the owner approves the plan before code and
   reviews the pull request. T0 / T1 proceed with the same plan/verify/review trail.
3. **Work on a branch** (`feature/...`, `fix/...`, `docs/...`) and open a pull request; never push
   to `main`.
4. **Verify every edit** — see the protocol below; append real commands and output to the archive
   `execution-log.md`. Never claim "passed" without evidence.
5. **Decisions before code** — structural decisions get an ADR in `../ArchForge/docs/adr/`;
   breaking changes get an entry in `../ArchForge/docs/breaking-changes.md` in the same change.
6. **Measure** — `python3 ../ArchForge/scripts/ai-metrics.py` reports change traceability.
   Independent review perspectives live in `../ArchForge/.agents/agents/`.

## Verify (MANDATORY)

`pnpm verify` is the single answer to "is this change done?":

```bash
pnpm verify                        # format, lint, typecheck, test+coverage, build, size
pnpm verify --e2e                  # also Playwright against the production server
pnpm verify --contract --audit     # also API-type sync and pnpm audit (high/critical)
node apps/web/scripts/verify.mjs --json   # machine-readable summary
```

Per-edit protocol:

- After editing browser or server code: `pnpm lint && pnpm typecheck` and the affected test file
  (`pnpm --filter @archforge/web exec vitest run src/...test.ts`).
- After changing gates, config or dependencies: `pnpm verify --contract --audit`.
- Before claiming complete: `pnpm verify --e2e --contract --audit` and record the evidence in the
  change `execution-log.md`.
- Do not bypass gates: no skipping or deleting failing tests, no `--no-verify`, no lowered
  coverage floors or bundle budget, no ESLint disable comments or extra `ignores`, no audit
  exceptions, no `continue-on-error` in CI.

## Directory Structure

```
apps/web/
├── index.html                  # SPA shell with __CSP_NONCE__ theme bootstrap (zero FOUC)
├── vite.config.ts              # Vite 8 + React + Tailwind v4 + dev BFF/CSP plugin
├── src/
│   ├── main.tsx                # App entry (QueryProvider + TooltipProvider + RouterProvider + Toaster)
│   ├── router.tsx              # React Router v7 routes (/:locale, AuthLayout, AppLayout, ProtectedRoute)
│   ├── pages/                  # Route pages (Home, Articles, ArticleDetail, MyArticles, Write, Notifications, Profile, ChangePassword, Auth)
│   ├── stores/                 # Zustand stores (authStore, preferencesStore)
│   ├── server/                 # Node HttpOnly BFF + Nonce CSP + head resolver + static/SPA server
│   ├── components/             # ui/ (shadcn/ui Radix atoms) · shared/ · layout/ · providers/ · theme/ · boundaries/
│   ├── lib/
│   │   ├── i18n/               # Locale catalog hook (useI18n, translate)
│   │   ├── http/               # client.ts (browser openapi-fetch) · shared.ts · proxy-path.ts · rate-limit.ts · errors.ts
│   │   ├── api/                # Schema-typed endpoint wrappers
│   │   ├── query/              # TanStack Query keys & hooks for all server data
│   │   ├── validation/         # Zod schemas for React Hook Form
│   │   ├── routes.ts           # PUBLIC_PATHS / PRIVATE_PATHS, locale + return-path helpers
│   │   ├── site-meta.ts        # Shared page titles/descriptions
│   │   └── use-document-title.ts
│   ├── test/                   # Shared test helpers (mock-http.ts)
│   ├── styles/globals.css      # Tailwind v4 theme tokens & Markdown typography
│   └── types/                  # GENERATED schema.d.ts + enums.generated.ts — regenerate, never hand-edit
├── messages/                   # en.json / zh.json i18n catalogs
├── e2e/                        # Playwright specs (production server, BFF-boundary stubs)
└── scripts/                    # verify.mjs · change-tier.mjs · check-bundle-size.mjs
```

## Golden path: add a page

1. Create `apps/web/src/pages/<Name>Page.tsx` with a default export.
2. Register it lazily in `apps/web/src/router.tsx`.
3. Add the route to `PUBLIC_PATHS` or `PRIVATE_PATHS` in `apps/web/src/lib/routes.ts`.
4. Build every link with `localePath(...)` (the lint rule rejects literal `/...` links).
5. Add copy to both `apps/web/messages/en.json` and `apps/web/messages/zh.json`.
6. If it is a public page, add its `<head>` rule in `apps/web/src/server/head.ts` and its tab
   title via `useDocumentTitle`.
7. Run `pnpm verify --e2e --contract --audit`.

## Golden path: use a backend endpoint

1. Confirm the endpoint exists in `../ArchForge/spec/openapi.yaml`; raise contract changes in
   ArchForge first.
2. Regenerate the typed client schema: `pnpm --filter @archforge/web gen:api`.
3. Add a wrapper in `apps/web/src/lib/api/` and a TanStack Query hook in
   `apps/web/src/lib/query/hooks.ts`.
4. Do not call `fetch` directly from pages: the browser client goes through the same-origin
   `/api/proxy` BFF with HttpOnly cookie auth. Run `pnpm verify --contract`.

## Security invariants

| Invariant | Enforced by |
|-----------|-------------|
| Credentials live only in HttpOnly cookies; no token in browser storage | `apps/web/eslint.config.mjs`, `apps/web/src/server/bff.test.ts` |
| Browser code never imports `apps/web/src/server/`; the server imports no npm packages | `apps/web/eslint.config.mjs` |
| Mutations are same-origin; the proxy forwards only normalized `web/*` paths | `apps/web/src/server/bff.test.ts` |
| The proxy forwards one client header besides `Content-Type` and the credentials: a UUID-shaped `X-Idempotent-Token` | `apps/web/src/server/bff.test.ts` |
| Rate limits trust only the socket address unless `TRUSTED_PROXY_HOPS` declares a proxy | `apps/web/src/server/bff.test.ts` |
| Every upstream call has a timeout and sends `X-Forwarded-For` | `apps/web/src/server/bff.test.ts` |
| Every inline script carries the per-request CSP nonce | `apps/web/src/server/app.test.ts`, `apps/web/e2e/csp.spec.ts` |
| Public pages emit real statuses and per-page `<head>` metadata | `apps/web/src/server/head.test.ts` |
| AI training crawlers are blocked at the edge with 403 | `apps/web/src/server/bff.test.ts` |
| Rule files, routes, CODEOWNERS and sibling-repo descriptions match the code | `apps/web/src/repo-context.test.ts` |

## Configuration

Runtime variables (documented in `apps/web/.env.example`): `API_BASE_URL`, `TRUSTED_PROXY_HOPS`,
`UPSTREAM_TIMEOUT_MS`, `SITE_URL`, `HOSTNAME`, `PORT`. Build-time browser variables:
`VITE_API_BASE_URL`, `VITE_ALLOWED_IMAGE_DOMAINS`. Playwright variables: `E2E_PORT`,
`E2E_USERNAME`, `E2E_PASSWORD`. Node loads `.env.local` then `.env`; real environment variables
win. `TRUSTED_PROXY_HOPS=0` (default) trusts no forwarding headers — set it to `1` behind nginx.

## Project Context

This repository is the **C-end web client** in the ArchForge multi-repository project.
- Backend: `../ArchForge` → `server-web` (port **8081**). Do **not** call `server-admin` :8080 from here.
- Contracts: `../ArchForge/spec/openapi.yaml` and `../ArchForge/spec/enums.yaml`. Sync via `pnpm --filter @archforge/web gen:api`.
- Docs: sibling ArchForgeDocs (English and Chinese pages updated together).
- Never introduce Git submodules.
