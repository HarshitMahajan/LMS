/** Starts the built app on demo data in memory and runs the browser tests. Needs `npm run build` and Google Chrome. */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const PORT = process.env.E2E_PORT ?? "3217";
const BASE = `http://localhost:${PORT}`;
mkdirSync("tests/e2e/shots", { recursive: true });
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", PORT], {
  env: { ...process.env, DATA_STORE: "memory", DEMO_MODE: "true", DEMO_ACCOUNT_EMAIL: "owner@demo.example", DEMO_ACCOUNT_PASSWORD: "test" }, stdio: ["ignore", "ignore", "inherit"],
});
let failed = false;
try {
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
    if (!up) await new Promise((done) => setTimeout(done, 500));
  }
  if (!up) throw new Error("The app did not start. Run npm run build first.");
  for (const name of process.argv.slice(2).length ? process.argv.slice(2) : ["crawl", "journey", "flows", "authoring", "account", "saves"]) {
    console.log(`\n== ${name}`);
    if (spawnSync(process.execPath, [`tests/e2e/${name}.mjs`], { stdio: "inherit", env: { ...process.env, E2E_BASE: BASE } }).status) failed = true;
  }
} finally {
  server.kill();
}
process.exit(failed ? 1 : 0);
