#!/usr/bin/env node
// Prints the autonomy tier of a change for ArchForgeWeb (AGENTS.md → Workflow).
//
//   node apps/web/scripts/change-tier.mjs                    # branch diff plus uncommitted files
//   node apps/web/scripts/change-tier.mjs --base main
//   node apps/web/scripts/change-tier.mjs --paths a.ts README.md
//   node apps/web/scripts/change-tier.mjs --self-test
//
// T2: a path with a code owner (.github/CODEOWNERS) — owner approves the plan and reviews the PR.
// T1: non-test files under apps/web/.   T0: everything else.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const FIXED_GIT_PATHS = ["/usr/bin/git", "/usr/local/bin/git", "/opt/homebrew/bin/git"];

function resolveGitBinary() {
  for (const candidate of FIXED_GIT_PATHS) {
    if (existsSync(candidate)) return candidate;
  }
  throw new Error(`git binary not found in fixed system paths: ${FIXED_GIT_PATHS.join(", ")}`);
}

export function parseCodeowners(text) {
  const rules = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.split("#", 1)[0].trim();
    if (!line) continue;
    const parts = line.split(/\s+/);
    rules.push({ pattern: parts[0], hasOwner: parts.length > 1 });
  }
  return rules;
}

export function matches(pattern, file) {
  if (pattern.startsWith("**/")) {
    return `/${file}`.includes(`/${pattern.slice(3)}`);
  }
  if (pattern.endsWith("/")) {
    return file.startsWith(pattern.replace(/^\//, ""));
  }
  return file === pattern.replace(/^\//, "");
}

export function owningPattern(rules, file) {
  let owner = null;
  for (const rule of rules) {
    if (matches(rule.pattern, file)) owner = rule.hasOwner ? rule.pattern : null;
  }
  return owner;
}

function isTestFile(file) {
  return (
    /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) ||
    file.startsWith("apps/web/e2e/") ||
    file.startsWith("apps/web/src/test/")
  );
}

export function classify(rules, files) {
  const owned = [];
  const production = [];
  for (const file of [...new Set(files)].sort((a, b) => a.localeCompare(b))) {
    const pattern = owningPattern(rules, file);
    if (pattern) {
      owned.push(`T2  ${file}  (CODEOWNERS: ${pattern})`);
    } else if (file.startsWith("apps/web/") && !isTestFile(file)) {
      production.push(`T1  ${file}`);
    }
  }
  if (owned.length > 0) return ["T2", owned];
  if (production.length > 0) return ["T1", production];
  return ["T0", []];
}

function changedPaths(base) {
  const gitBinary = resolveGitBinary();
  const git = (...args) => {
    try {
      return execFileSync(gitBinary, args, { cwd: ROOT, encoding: "utf8" })
        .split(/\r?\n/)
        .filter(Boolean);
    } catch (error) {
      const detail = error.stderr ? String(error.stderr).trim() : String(error);
      throw new Error(`git ${args.join(" ")} failed: ${detail}`, { cause: error });
    }
  };
  return [
    ...git("diff", "--name-only", `${base}...HEAD`),
    ...git("diff", "--name-only", "HEAD"),
    ...git("ls-files", "--others", "--exclude-standard"),
  ];
}

function selfTest() {
  const rules = parseCodeowners(`
    /spec/            @o
    /.agents/         @o
    /plans/
    /build.gradle.kts @o
    **/db/migration/  @o
  `);
  const assert = (condition, message) => {
    if (!condition) throw new Error(`self-test failed: ${message}`);
  };
  assert(classify(rules, ["README.md", "plans/2027-01-01-x/spec.md"])[0] === "T0", "T0");
  assert(classify(rules, ["src/test/java/A.java"])[0] === "T0", "T0 for tests");
  assert(classify(rules, ["apps/web/src/pages/HomePage.tsx"])[0] === "T1", "T1 for app code");
  assert(classify(rules, ["apps/web/package.json"])[0] === "T1", "T1 for app config");
  assert(classify(rules, ["apps/web/e2e/home.spec.ts"])[0] === "T0", "T0 for e2e");
  assert(classify(rules, ["build.gradle.kts"])[0] === "T2", "T2 owned file");
  assert(classify(rules, [".agents/skills/x/SKILL.md"])[0] === "T2", "T2 owned dir");
  assert(
    classify(rules, ["archforge-module-x/src/main/resources/db/migration/x/V1__t.sql"])[0] === "T2",
    "T2 nested pattern"
  );
  const [tier, why] = classify(rules, ["spec/openapi.yaml", "apps/web/src/pages/HomePage.tsx"]);
  assert(tier === "T2" && why.length === 1, "T2 lists only owned paths");
  const repoRules = parseCodeowners(readFileSync(path.join(ROOT, ".github/CODEOWNERS"), "utf8"));
  assert(
    classify(repoRules, ["apps/web/src/server/bff.ts"])[0] === "T2",
    "owned server code is T2"
  );
  assert(classify(repoRules, ["apps/web/src/pages/HomePage.tsx"])[0] === "T1", "page is T1");
  assert(classify(repoRules, ["README.md"])[0] === "T0", "README is not owned");
  assert(classify(repoRules, ["AGENTS.md"])[0] === "T2", "rule files are owned");
  console.log("self-test ok");
}

function main() {
  const args = process.argv.slice(2);
  if (args[0] === "--self-test") {
    selfTest();
    return 0;
  }
  let base = "origin/main";
  let files;
  const baseIndex = args.indexOf("--base");
  if (baseIndex !== -1) {
    base = args[baseIndex + 1];
    if (!base) {
      console.error("--base needs a value");
      return 2;
    }
  }
  const pathsIndex = args.indexOf("--paths");
  if (pathsIndex !== -1) {
    files = args.slice(pathsIndex + 1);
  } else {
    try {
      files = changedPaths(base);
    } catch (error) {
      console.error(String(error.message ?? error));
      return 1;
    }
  }
  const rules = parseCodeowners(readFileSync(path.join(ROOT, ".github/CODEOWNERS"), "utf8"));
  const [tier, why] = classify(rules, files);
  console.log(tier);
  if (why.length > 0) console.log(why.join("\n"));
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
