# CLAUDE.md

Guidance for agents working in **ArchForgeWeb**, the C-end React Router + Vite + shadcn/ui client.
See `AGENTS.md` for full conventions, security invariants, and quality gates.

## Scripts

Root `package.json` (pnpm + Turborepo):

| Command | What |
|---------|------|
| `pnpm dev` | Vite 8 dev server + HttpOnly BFF middleware — `http://localhost:3000` |
| `pnpm build` | Client Vite build (`dist/`) + Node BFF server compile (`dist-server/`) |
| `pnpm typecheck` | TypeScript check (client + server) |
| `pnpm test` | Vitest unit tests |
| `pnpm lint` | ESLint (`--max-warnings=0`) |

App-level (`apps/web`):

| Command | What |
|---------|------|
| `pnpm start` | Start production Node BFF + static SPA server (`node dist-server/server/index.js`) |
| `pnpm gen:api` | Regenerate `src/types/schema.d.ts` from `../../../ArchForge/spec/openapi.yaml` |
| `pnpm size:check` | Enforce gzip JS/CSS bundle budgets |
| `pnpm test:e2e` | Playwright E2E suite |

Requires Node.js >= 22 and pnpm >= 9.
