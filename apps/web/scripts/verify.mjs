#!/usr/bin/env node
// Single verification entry for ArchForgeWeb.
// Runs every requested gate, even after one fails, and reports all results.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KNOWN = new Set(["--e2e", "--contract", "--audit", "--json"]);
const args = process.argv.slice(2);

for (const arg of args) {
  if (!KNOWN.has(arg)) {
    console.error(`Unknown option: ${arg}. Options: --e2e --contract --audit --json`);
    process.exit(2);
  }
}

const flags = new Set(args);
const jsonMode = flags.has("--json");

const steps = [
  { name: "format", command: "pnpm format:check" },
  { name: "lint", command: "pnpm lint" },
  { name: "typecheck", command: "pnpm typecheck" },
  { name: "test", command: "pnpm test" },
  { name: "build", command: "pnpm build" },
  { name: "size", command: "pnpm size:check" },
];

if (flags.has("--e2e")) {
  steps.push({ name: "e2e", command: "pnpm exec playwright test" });
}
if (flags.has("--contract")) {
  steps.push({
    name: "contract",
    command: "pnpm gen:api && git diff --exit-code src/types/schema.d.ts",
  });
}
if (flags.has("--audit")) {
  steps.push({
    name: "audit",
    command: "pnpm audit --registry=https://registry.npmjs.org/ --audit-level=high",
  });
}

function lastLines(text, count = 25) {
  const lines = text.replace(/\r\n/g, "\n").trimEnd().split("\n");
  return lines.slice(-count).join("\n");
}

const results = [];
for (const step of steps) {
  const started = Date.now();
  const run = spawnSync(step.command, {
    cwd: WEB_DIR,
    shell: true,
    encoding: "utf8",
    env: process.env,
    maxBuffer: 64 * 1024 * 1024,
  });
  const seconds = Number(((Date.now() - started) / 1000).toFixed(2));
  const output = `${run.stdout ?? ""}${run.stderr ?? ""}`;
  const ok = run.status === 0;
  const result = {
    name: step.name,
    command: step.command,
    ok,
    seconds,
    tail: lastLines(output),
  };
  results.push(result);
}

const allOk = results.every((step) => step.ok);

if (jsonMode) {
  console.log(JSON.stringify({ result: allOk ? "PASS" : "FAIL", steps: results }));
} else {
  console.log("============================================================");
  const banner = " ARCHFORGE-WEB VERIFY";
  console.log(banner);
  for (const step of results) {
    const line = ` [${step.ok ? "PASS" : "FAIL"}] ${step.name.padEnd(10)} ${step.seconds.toFixed(1)}s`;
    console.log(line);
  }
  for (const step of results.filter((item) => !item.ok)) {
    console.log(`\n--- ${step.name} (last 25 lines) ---`);
    console.log(step.tail);
  }
  console.log(` Result: ${allOk ? "PASS" : "FAIL"}`);
  console.log("============================================================");
}

process.exit(allOk ? 0 : 1);
