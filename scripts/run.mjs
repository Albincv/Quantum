import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mode = process.argv[2] === "start" ? "start" : "dev";

const apiPort = process.env.PORT && process.env.PORT !== "0" ? process.env.PORT : "4000";
const webPort = process.env.WEB_PORT && process.env.WEB_PORT !== "0" ? process.env.WEB_PORT : "3000";

const backendArgs =
  mode === "dev" ? ["--watch", "backend/server.js"] : ["backend/server.js"];
const nextBin = path.join(root, "web", "node_modules", "next", "dist", "bin", "next");
const nextArgs =
  mode === "dev"
    ? [nextBin, "dev", "--port", webPort]
    : [nextBin, "start", "--port", webPort];

const backend = spawn(process.execPath, backendArgs, {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, PORT: apiPort },
});

const web = spawn(process.execPath, nextArgs, {
  cwd: path.join(root, "web"),
  stdio: "inherit",
  env: {
    ...process.env,
    BACKEND_URL: process.env.BACKEND_URL || "http://127.0.0.1:4000",
  },
});

function shutdown(signal) {
  backend.kill(signal);
  web.kill(signal);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

backend.on("exit", (code) => {
  if (code && code !== 0) {
    web.kill();
    process.exit(code);
  }
});

web.on("exit", (code) => {
  backend.kill();
  process.exit(code ?? 0);
});
