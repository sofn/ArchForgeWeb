import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { PRIVATE_PATHS, PUBLIC_PATHS } from "@/lib/routes";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const WEB_ROOT = path.join(REPO_ROOT, "apps/web");
const ARCHFORGE_ROOT = path.resolve(REPO_ROOT, "../ArchForge");

const RULE_FILES = ["AGENTS.md", "CLAUDE.md", "README.md", "README.zh-CN.md", "CONTRIBUTING.md"];

function readRepoFile(relative: string): string {
  return readFileSync(path.join(REPO_ROOT, relative), "utf8");
}

function walkFiles(dir: string, out: string[] = []): string[] {
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walkFiles(full, out);
    else if (entry.isFile()) out.push(full);
  }
  return out;
}

function readEnvExample(): string[] {
  return readRepoFile("apps/web/.env.example")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#"))
    .map((line) => line.split("=", 1)[0]?.trim() ?? "");
}

function codeReadEnvVariables(): Set<string> {
  const files = [
    ...walkFiles(path.join(WEB_ROOT, "src")).filter((file) => !file.endsWith(".test.ts")),
    ...walkFiles(path.join(WEB_ROOT, "e2e")).filter((file) => file.endsWith(".ts")),
    path.join(WEB_ROOT, "vite.config.ts"),
    path.join(WEB_ROOT, "vitest.config.ts"),
    path.join(WEB_ROOT, "playwright.config.ts"),
  ].filter((file) => existsSync(file) && !file.includes(`${path.sep}types${path.sep}`));

  const names = new Set<string>();
  const envAccess = /\b(?:process\.env|procEnv|metaEnv)(?:\?\.|\.)([A-Z][A-Z0-9_]*)/g;
  const viteAccess = /\b(VITE_[A-Z0-9_]+)\b/g;
  for (const file of files) {
    if (statSync(file).isDirectory()) continue;
    const text = readFileSync(file, "utf8");
    for (const match of text.matchAll(envAccess)) names.add(match[1] ?? "");
    for (const match of text.matchAll(viteAccess)) names.add(match[1] ?? "");
  }
  for (const standard of ["NODE_ENV", "CI"]) names.delete(standard);
  names.delete("");
  return names;
}

describe("repository context stays true to the code", () => {
  it("lists exactly the environment variables the code reads in .env.example", () => {
    const documented = readEnvExample().filter(Boolean).sort();
    const read = [...codeReadEnvVariables()].sort();
    expect(read).toEqual(documented);
  });

  it("only references existing paths in the rule files", () => {
    const problems: string[] = [];
    for (const relative of RULE_FILES) {
      const text = readRepoFile(relative);
      for (const match of text.matchAll(/`([^`\n]+)`/g)) {
        const token = (match[1] ?? "").trim();
        if (
          !/^(apps|src|e2e|scripts|\.github|\.husky)\//.test(token) ||
          token.includes("*") ||
          token.includes("<") ||
          token.includes("{") ||
          token.includes("...") ||
          token.includes("…") ||
          token.endsWith(".local")
        ) {
          continue;
        }
        if (!existsSync(path.join(REPO_ROOT, token))) {
          problems.push(`${relative}: ${token}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("only references existing pnpm scripts in the rule files", () => {
    const rootScripts = Object.keys(JSON.parse(readRepoFile("package.json")).scripts ?? {});
    const webScripts = Object.keys(
      JSON.parse(readRepoFile("apps/web/package.json")).scripts ?? {}
    );
    const available = new Set([...rootScripts, ...webScripts]);
    const builtins = new Set([
      "install",
      "audit",
      "exec",
      "dlx",
      "add",
      "remove",
      "config",
      "outdated",
      "why",
      "store",
      "prune",
      "run",
      "list",
      "root",
      "bin",
      "pack",
    ]);
    const problems: string[] = [];
    for (const relative of RULE_FILES) {
      const text = readRepoFile(relative);
      for (const match of text.matchAll(
        /pnpm[ \t]+(?:(?:--filter[ \t]+\S+)[ \t]+)?([A-Za-z][A-Za-z0-9:_-]*)/g
      )) {
        const name = match[1] ?? "";
        if (!builtins.has(name) && !available.has(name)) {
          problems.push(`${relative}: pnpm ${name}`);
        }
      }
    }
    expect(problems).toEqual([]);
  });

  it("gives every CODEOWNERS entry an owner and an existing path", () => {
    const problems: string[] = [];
    const lines = readRepoFile(".github/CODEOWNERS").split(/\r?\n/);
    for (const raw of lines) {
      const line = raw.split("#", 1)[0]?.trim() ?? "";
      if (!line) continue;
      const parts = line.split(/\s+/);
      const pattern = parts[0] ?? "";
      if (parts.length < 2 || !/^@\S+$/.test(parts[1] ?? "")) {
        problems.push(`${pattern}: missing owner`);
      }
      if (!pattern.includes("*") && !existsSync(path.join(REPO_ROOT, pattern.replace(/^\//, "")))) {
        problems.push(`${pattern}: path does not exist`);
      }
    }
    expect(problems).toEqual([]);
  });

  it("has no mentions of the previous framework in rules, config or source", () => {
    const files = new Set<string>([
      ...RULE_FILES.map((file) => path.join(REPO_ROOT, file)),
      path.join(REPO_ROOT, "Dockerfile"),
      path.join(REPO_ROOT, ".dockerignore"),
      path.join(REPO_ROOT, ".gitignore"),
    ]);
    const skippedDirs = new Set([
      "node_modules",
      "dist",
      "dist-server",
      "coverage",
      "playwright-report",
      "test-results",
      ".turbo",
      ".worktrees",
      "types",
    ]);
    const walk = (dir: string): void => {
      if (!existsSync(dir)) return;
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.isDirectory()) {
          if (!skippedDirs.has(entry.name)) walk(path.join(dir, entry.name));
        } else if (
          entry.isFile() &&
          !entry.name.endsWith(".test.ts") &&
          !entry.name.endsWith(".test.tsx") &&
          entry.name !== "pnpm-lock.yaml" &&
          entry.name !== "package.json" &&
          entry.name !== ".env.example"
        ) {
          files.add(path.join(dir, entry.name));
        }
      }
    };
    walk(WEB_ROOT);
    const oldFramework = /\bnext\.js\b|nextjs|NEXT_PUBLIC|\.next\/|_next\/|src\/app\/|App Router/i;
    const problems: string[] = [];
    for (const file of files) {
      if (!/\.(ts|tsx|mjs|js|json|html|md|ya?ml|css)$/.test(file) && !file.endsWith("Dockerfile")) {
        continue;
      }
      if (file.endsWith("repo-context.test.ts")) continue;
      const text = readFileSync(file, "utf8");
      if (oldFramework.test(text)) problems.push(path.relative(REPO_ROOT, file));
    }
    expect(problems).toEqual([]);
  });

  it("keeps router.tsx routes identical to PUBLIC_PATHS and PRIVATE_PATHS", () => {
    const router = readRepoFile("apps/web/src/router.tsx");
    const routes = new Set<string>();
    if (/\bindex:\s*true\b/.test(router)) routes.add("/");
    for (const match of router.matchAll(/\bpath:\s*"([^"]+)"/g)) {
      const route = match[1] ?? "";
      if (route === "/" || route === "*" || route.startsWith("/")) continue;
      routes.add(`/${route}`);
    }
    const expected = new Set<string>([
      ...PUBLIC_PATHS,
      ...PRIVATE_PATHS,
      "/articles/:slug",
    ]);
    expect([...routes].sort()).toEqual([...expected].sort());
  });

  const hasArchForge = existsSync(ARCHFORGE_ROOT);

  it.skipIf(!hasArchForge)("matches the sibling ArchForge project map", () => {
    const repos = readFileSync(path.join(ARCHFORGE_ROOT, "repos.yaml"), "utf8");
    const block = /- name: ArchForgeWeb[\s\S]*?(?=\n {2}- name: |\n#|$)/.exec(repos)?.[0] ?? "";
    expect(block).toContain("React Router");
    expect(block).toContain("api_base_env: API_BASE_URL");
    expect(block).not.toMatch(/next\.js|NEXT_PUBLIC/i);
  });

  it.skipIf(!hasArchForge)("matches the sibling frontend-page-dev skill", () => {
    const skill = readFileSync(
      path.join(ARCHFORGE_ROOT, ".agents/skills/frontend-page-dev/SKILL.md"),
      "utf8"
    );
    expect(skill).toContain("apps/web/src/pages/");
    expect(skill).toContain("src/lib/api/");
    expect(skill).toContain("pnpm verify");
    expect(skill).toContain("API_BASE_URL");
    expect(skill).not.toContain("apps/web/src/app/");
    expect(skill).not.toContain("NEXT_PUBLIC");
  });

  it.skipIf(!hasArchForge)("matches the sibling all-in-one staging inputs", () => {
    const buildCommand = readFileSync(
      path.join(
        ARCHFORGE_ROOT,
        "archforge-cli/src/main/java/com/lesofn/archforge/cli/command/BuildCommand.java"
      ),
      "utf8"
    );
    expect(buildCommand).toContain("apps/web");
    expect(buildCommand).toContain('"dist-server"');
    expect(buildCommand).toContain('"web/dist"');
    expect(buildCommand).toContain('"web/package.json"');
    expect(buildCommand).not.toContain(".next/standalone");
  });
});
