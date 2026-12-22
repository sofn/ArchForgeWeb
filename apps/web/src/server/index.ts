import "./load-env.js";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, "../../dist");
const PORT = Number.parseInt(process.env.PORT ?? "3000", 10);
const HOST = process.env.HOSTNAME ?? "0.0.0.0";
const IS_PROD = process.env.NODE_ENV !== "development";
const SHUTDOWN_GRACE_MS = 10_000;

const app = createApp({ distDir: DIST_DIR, isProd: IS_PROD });
const server = createServer((req, res) => {
  void app(req, res);
});

for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.once(signal, () => {
    console.warn(`[archforge-web] ${signal} received, finishing open requests`);
    server.close(() => process.exit(0));
    server.closeIdleConnections();
    setTimeout(() => process.exit(1), SHUTDOWN_GRACE_MS).unref();
  });
}

server.listen(PORT, HOST, () => {
  console.warn(`[archforge-web] listening on http://${HOST}:${PORT}`);
});
