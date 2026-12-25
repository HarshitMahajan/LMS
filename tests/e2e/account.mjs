/** The shared demo account signs in on the staff form and reaches every role through "View as". */
import { chromium } from "playwright-core";
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const browser = await chromium.launch({ channel: "chrome" });
const page = await (await browser.newContext()).newPage();
const problems = [];
page.on("console", (m) => { if (m.type() === "error") problems.push(m.text().slice(0, 200)); });
page.on("pageerror", (e) => problems.push(e.message));
try {
  await page.goto(`${BASE}/sign-in`);
  await page.getByRole("tab", { name: "Staff" }).click();
  await page.getByLabel("Work email").fill(process.env.E2E_EMAIL ?? "Owner@demo.example");
  await page.getByRole("textbox", { name: "Password" }).fill(process.env.E2E_PASSWORD ?? "test");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.waitForURL("**/admin");
  console.log("ok   signed in as admin");
  for (const [role, path] of [["student", "/learn"], ["teacher", "/teacher"], ["curriculum", "/curriculum"], ["safety", "/safety"], ["school_admin", "/admin"]]) {
    await page.getByLabel("View as").selectOption(role);
    await page.waitForURL(`**${path}`);
    await page.getByRole("heading", { level: 1 }).waitFor();
    console.log(`ok   ${role}`);
  }
  await page.screenshot({ path: "tests/e2e/shots/account.png" });
} catch (e) {
  problems.push(e.message);
  await page.screenshot({ path: "tests/e2e/shots/fail-account.png" });
}
console.log(`PROBLEMS (${problems.length}):\n${problems.join("\n")}`);
await browser.close();
if (problems.length) process.exitCode = 1;
