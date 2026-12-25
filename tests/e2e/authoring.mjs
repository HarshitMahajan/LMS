// Curriculum staff: draft, edit, second-person review, publish, and the change reaches the public site.
import { chromium } from "playwright-core";
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const problems = [];
async function as(userId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.setDefaultTimeout(12000);
  page.on("pageerror", (e) => problems.push(`${userId} pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${userId} HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
  if (userId) await context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId } });
  return { context, page };
}
const shot = (p, name) => p.screenshot({ path: `tests/e2e/shots/${name}.png`, fullPage: true });
const SKILL = "/curriculum/draft/skills/unit-rate";
const NEW = "Find a unit rate for one unit";
const marcus = await as("usr-curriculum");
const ines = await as("usr-curriculum-2");
try {
  const p = marcus.page;
  const left = (await (await marcus.context.request.get(`${BASE}/api/curriculum/draft`)).json()).draft;
  if (left) {
    const gone = await marcus.context.request.post(`${BASE}/api/curriculum/draft/discard`, { data: { revision: left.revision } });
    if (!gone.ok()) throw new Error(`could not discard the leftover draft: ${gone.status()} ${await gone.text()}`);
  }
  await p.goto(`${BASE}/curriculum/draft`);
  await p.getByLabel("Title").fill("Spring update");
  await p.getByRole("button", { name: "Start draft" }).click();
  await p.getByRole("button", { name: "Export all skills" }).or(p.getByRole("link", { name: "Export all skills" })).waitFor();
  await p.goto(BASE + SKILL);
  await p.getByLabel("Title").first().fill(NEW);
  await shot(p, "au-edit");
  await p.getByRole("button", { name: "Save draft" }).click();
  await p.getByRole("button", { name: "Save draft" }).waitFor({ state: "hidden" });
  await p.getByRole("tab", { name: "Preview" }).click();
  await p.waitForTimeout(500);
  await shot(p, "au-preview");
  await p.getByRole("tab", { name: /Questions/ }).click();
  await p.waitForTimeout(500);
  await shot(p, "au-questions");
  await p.getByRole("tab", { name: "Changes and review" }).click();
  await p.getByRole("button", { name: /submit|send/i }).first().click();
  await p.waitForTimeout(1500);
  if (await p.getByRole("button", { name: "Approve" }).count()) problems.push("the author is offered Approve");
  await shot(p, "au-submitted");
  console.log("ok   edited and submitted");

  const q = ines.page;
  await q.goto(BASE + SKILL);
  await q.getByRole("tab", { name: "Changes and review" }).click();
  await q.getByRole("button", { name: "Approve" }).click();
  await q.getByRole("button", { name: "Approve" }).waitFor({ state: "hidden" });
  await shot(q, "au-approved");
  console.log("ok   approved by a second person");

  await p.goto(`${BASE}/curriculum/draft`);
  await p.getByRole("button", { name: /^Publish/ }).first().click();
  const d = p.getByRole("dialog");
  await d.getByText("I understand this changes the curriculum for every school").click();
  await shot(p, "au-publish");
  await d.getByRole("button", { name: /publish/i }).last().click();
  await d.waitFor({ state: "hidden" });
  console.log("ok   published");

  await p.goto(`${BASE}/curriculum/history`);
  await p.locator(":not(option)", { hasText: /^Spring update/ }).last().waitFor();
  await shot(p, "au-history");
  const anon = await as(null);
  await anon.page.goto(`${BASE}/practice/unit-rate`);
  await anon.page.getByText(NEW).first().waitFor();
  console.log("ok   change is live on the public site");
} catch (e) {
  problems.push(e.message.split("\n").slice(0, 4).join(" "));
  await shot(marcus.page, "fail-au-marcus");
  await shot(ines.page, "fail-au-ines");
}
console.log(`PROBLEMS (${problems.length}):\n${[...new Set(problems)].join("\n")}`);
await browser.close();
process.exit(problems.length ? 1 : 0);
