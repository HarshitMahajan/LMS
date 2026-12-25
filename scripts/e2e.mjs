/** Starts the built app on demo data in memory and runs the browser tests. Needs `npm run build` and Google Chrome. */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";

const PORT = process.env.E2E_PORT ?? "3217";
const BASE = `http://localhost:${PORT}`;
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["crawl", "journey", "flows", "authoring", "saves", "account"];
mkdirSync("tests/e2e/shots", { recursive: true });
let failed = false;

async function run(tests, email, password) {
  if (!tests.length) return;
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", PORT], {
    env: { ...process.env, DATA_STORE: "memory", DEMO_MODE: "true", DEMO_ACCOUNT_EMAIL: email, DEMO_ACCOUNT_PASSWORD: password }, stdio: ["ignore", "ignore", "inherit"],
  });
  const stopped = new Promise((done) => server.once("exit", done));
  try {
    let up = false;
    for (let i = 0; i < 60 && !up; i++) {
      up = await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false);
      if (!up) await new Promise((done) => setTimeout(done, 500));
    }
    if (!up) throw new Error("The app did not start. Run npm run build first.");
    for (const name of tests) {
      console.log(`\n== ${name}`);
      if (spawnSync(process.execPath, [`tests/e2e/${name}.mjs`], { stdio: "inherit", env: { ...process.env, E2E_BASE: BASE } }).status) failed = true;
    }
  } finally {
    server.kill();
    await stopped;
  }
}

await run(names.filter((name) => name !== "account"), "", "");
// A shared demo account closes the open demo sign-in the other tests use, so it gets a server of its own.
await run(names.filter((name) => name === "account"), "owner@demo.example", "test");
process.exit(failed ? 1 : 0);
