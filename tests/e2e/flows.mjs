import { chromium } from "playwright-core";
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const problems = [];
let failures = 0;

async function as(userId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${userId}: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e) => problems.push(`${userId} pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${userId} HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
  if (userId) await context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId } });
  return { context, page };
}
async function step(name, fn) {
  try { await fn(); console.log("ok  ", name); }
  catch (e) { failures++; for (const c of browser.contexts()) for (const pg of c.pages()) await pg.screenshot({ path: `tests/e2e/shots/fail-${name.split(" ")[0]}-${browser.contexts().indexOf(c)}.png` }).catch(()=>{});
    console.log("FAIL", name, "\n     ", e.message.split("\n").slice(0, 6).join("\n      ")); }
}
const anon = await as(null);
await anon.context.request.post(`${BASE}/api/demo/reset`, { data: {} });

await step("contact form validates then submits", async () => {
  const p = anon.page;
  await p.goto(`${BASE}/contact`);
  await p.locator("form button[type=submit]").click();
  await p.waitForTimeout(500);
  await p.screenshot({ path: "tests/e2e/shots/f-contact-errors.png", fullPage: true });
  await p.getByLabel(/your name/i).fill("Pat Example");
  await p.getByLabel(/work email/i).fill("pat@example.edu");
  const selects = p.locator("form select");
  for (let i = 0; i < (await selects.count()); i++) await selects.nth(i).selectOption({ index: 1 });
  await p.getByLabel(/school or district|^school/i).first().fill("Example Middle School");
  const state = p.getByRole("textbox", { name: /^state/i });
  if (await state.count()) await state.fill("Ohio");
  await p.getByLabel(/grades/i).fill("6-7");
  await p.getByLabel(/students/i).first().fill("120");
  await p.locator("form button[type=submit]").click();
  await p.getByText(/reference/i).first().waitFor({ timeout: 8000 });
});

await step("anonymous practice gives feedback", async () => {
  const p = anon.page;
  await p.goto(`${BASE}/practice/frac-equivalent`);
  await p.getByText(/question/i).first().waitFor();
  const radios = p.locator("main [role=radiogroup] label");
  if (await radios.count()) await radios.first().click();
  else await p.locator("main input[type=text], main input:not([type])").first().fill("15");
  await p.getByRole("button", { name: /check/i }).first().click();
  await p.waitForTimeout(2000);
  await p.screenshot({ path: "tests/e2e/shots/f-practice.png", fullPage: true });
  await p.getByText(/correct|not quite/i).first().waitFor({ timeout: 3000 });
});

const t = await as("usr-teacher");
await step("acknowledge and resolve a flag", async () => {
  const p = t.page;
  await p.goto(`${BASE}/teacher/classes/cls-math6`);
  await p.getByRole("button", { name: "Acknowledge" }).first().click();
  const dialog = p.getByRole("dialog");
  if (await dialog.isVisible().catch(() => false)) await dialog.getByRole("button", { name: /acknowledge/i }).click();
  await p.getByText("Acknowledged", { exact: true }).first().waitFor({ timeout: 8000 });
  await p.getByRole("button", { name: "Review" }).first().click();
  await p.getByRole("dialog").waitFor();
  await p.screenshot({ path: "tests/e2e/shots/f-flag.png" });
});

await step("group suggestion leads to a saved assignment", async () => {
  const p = t.page;
  await p.goto(`${BASE}/teacher/classes/cls-math6/groups`);
  await p.getByRole("button", { name: /^Assign to \d+ students?$/ }).first().click();
  await p.getByText(/^Assigned to \d+ of \d+ students?/).waitFor({ timeout: 8000 });
});

await step("report CSV downloads", async () => {
  const p = t.page;
  await p.goto(`${BASE}/teacher/classes/cls-math6/reports`);
  const link = p.getByRole("link", { name: "Student CSV" });
  await link.waitFor();
  const [download] = await Promise.all([p.waitForEvent("download"), link.click()]);
  const stream = await download.createReadStream();
  let text = ""; for await (const c of stream) text += c;
  if (!text.includes("Sam")) throw new Error("CSV missing rows: " + text.slice(0, 200));
});

await step("teacher cannot read the other class", async () => {
  const r = await t.context.request.get(`${BASE}/api/classes/cls-math7`);
  const list = await (await t.context.request.get(`${BASE}/api/classes`)).json();
  if (list.length !== 1 || ![403, 404].includes(r.status())) throw new Error(`status ${r.status()} classes ${list.length}`);
});

await step("student cannot reach teacher or answer keys", async () => {
  const s = await as("stu-sam");
  for (const path of ["/api/classes/cls-math6", "/api/curriculum/skills/unit-rate", "/api/admin/people", "/api/safety/cases"]) {
    const r = await s.context.request.get(BASE + path);
    if (r.status() !== 403) throw new Error(`${path} -> ${r.status()}`);
  }
});

await step("Sam corrective goes to practice", async () => {
  const s = await as("stu-sam");
  await s.page.goto(`${BASE}/learn`);
  await s.page.locator("main a[href^='/learn/sessions/']").click();
  await s.page.getByRole("button", { name: /corrective practice|start practice/i }).click();
  await s.page.getByText(/practice questions done/).waitFor({ timeout: 8000 });
});

const a = await as("usr-admin");
await step("roster import: errors, preview, commit", async () => {
  const p = a.page;
  await p.goto(`${BASE}/admin/rosters`);
  const box = p.getByRole("textbox", { name: "CSV text" });
  await box.fill("external_id,name,grade,status\nNEW-1,Noor Test,6,active\nNEW-1,Dup Test,6,active\n");
  await p.getByRole("button", { name: /preview/i }).click();
  await p.getByText(/more than once/i).first().waitFor({ timeout: 8000 });
  await p.screenshot({ path: "tests/e2e/shots/f-roster-errors.png", fullPage: true });
  await box.fill("external_id,name,grade,status\nNEW-1,Noor Test,6,active\n");
  await p.getByRole("button", { name: /preview/i }).click();
  await p.getByRole("button", { name: /apply|confirm|import/i }).last().click();
  const d = p.getByRole("dialog");
  if (await d.isVisible().catch(() => false)) await d.getByRole("button", { name: /apply|confirm|import/i }).last().click();
  await p.getByText(/1 created|created 1|import complete/i).first().waitFor({ timeout: 8000 });
});

await step("deactivation removes access at once", async () => {
  const s = await as("stu-hugo");
  const p = a.page;
  await p.goto(`${BASE}/admin/people`);
  const row = p.getByRole("row", { name: /Hugo Marsh/ });
  await row.getByRole("button").first().click();
  await p.getByRole("dialog").getByRole("button", { name: "Deactivate account" }).click();
  await p.getByRole("dialog").getByRole("button", { name: "Deactivate now" }).click();
  await p.getByText("Hugo Marsh was deactivated.").first().waitFor();
  const r = await s.context.request.get(`${BASE}/api/students/me/today`);
  if (r.status() !== 401) throw new Error(`still ${r.status()}`);
});

await step("data deletion completes with a receipt", async () => {
  const req = await (await a.context.request.post(`${BASE}/api/admin/data-requests`, { data: { type: "deletion", studentId: "stu-ben", requestedBy: "Guardian of Ben" } })).json();
  const p = a.page;
  await p.goto(`${BASE}/admin/data-requests`);
  await p.getByRole("button", { name: "Verify deletion request for Ben Kowalski" }).click();
  const d = p.getByRole("dialog");
  await d.getByLabel("How did you check?").selectOption({ index: 1 });
  await d.getByRole("button", { name: /verif/i }).last().click();
  await p.getByRole("button", { name: "Delete data for Ben Kowalski" }).click();
  await d.getByRole("textbox").fill(req.studentName);
  await d.getByRole("button", { name: /delete/i }).last().click();
  await p.getByRole("button", { name: "Done" }).waitFor({ timeout: 8000 });
  await p.screenshot({ path: "tests/e2e/shots/f-delete.png" });
  const after = await (await a.context.request.get(`${BASE}/api/admin/data-requests`)).json();
  const done = after.find((x) => x.id === req.id);
  if (done.status !== "completed" || !done.receipt) throw new Error(JSON.stringify(done));
  const cls = await (await t.context.request.get(`${BASE}/api/classes/cls-math6`)).json();
  if (cls.roster.some((r) => r.studentId === "stu-ben")) throw new Error("Ben still on roster");
});

await step("safety case acknowledged", async () => {
  const s = await as("usr-safety");
  const p = s.page;
  await p.goto(`${BASE}/safety`);
  await p.getByRole("button", { name: /acknowledge/i }).first().click();
  const d = p.getByRole("dialog");
  if (await d.isVisible().catch(() => false)) {
    await d.getByRole("textbox").fill("Spoke with the counselor; follow-up booked.");
    await d.getByRole("button", { name: /acknowledge|save/i }).click();
  } else {
    await p.getByRole("textbox").first().fill("Spoke with the counselor; follow-up booked.");
    await p.getByRole("button", { name: /acknowledge/i }).first().click();
  }
  await p.getByRole("dialog").waitFor({ state: "hidden" });
  await p.getByRole("radio", { name: "Acknowledged" }).click();
  await p.getByText(/Spoke with the counselor/).waitFor({ timeout: 8000 });
});

await step("invited teacher sets a password and signs in", async () => {
  const email = "nadia.test@example.edu";
  const made = await (await a.context.request.post(`${BASE}/api/admin/staff`, { data: { name: "Nadia Test", email, role: "teacher" } })).json();
  const url = JSON.stringify(made).match(/\/invite#[^"\\]+/)?.[0];
  if (!url) throw new Error("no invite link: " + Object.keys(made));
  const s = await as(null);
  await s.page.goto(BASE + url);
  const boxes = s.page.locator("main input[type=password]");
  await boxes.nth(0).waitFor();
  for (let i = 0; i < (await boxes.count()); i++) await boxes.nth(i).fill("violet kettle maps 47 rivers");
  await s.page.locator("main form button[type=submit]").click();
  await s.page.waitForURL("**/teacher**", { timeout: 15000 });
  const again = await as(null);
  await again.page.goto(`${BASE}/sign-in`);
  await again.page.getByText("Staff", { exact: true }).first().click();
  await again.page.getByLabel(/email/i).first().fill(email);
  await again.page.locator("input[name=password]").fill("violet kettle maps 47 rivers");
  await again.page.getByRole("button", { name: "Sign in", exact: true }).click();
  await again.page.waitForURL("**/teacher**", { timeout: 15000 });
});

await step("student signs in with class code, ID and PIN", async () => {
  const p = a.page;
  await p.goto(`${BASE}/admin/people`);
  await p.getByRole("row", { name: /Sam Delgado/ }).getByRole("button").first().click();
  await p.getByRole("dialog").getByRole("button", { name: "Issue a new PIN" }).click();
  const confirm = p.getByRole("dialog").getByRole("button", { name: /issue.*(pin|now)|yes/i });
  const pin = async () => (await p.getByRole("dialog").last().innerText()).match(/\b\d{3} ?\d{3}\b/)?.[0].replace(" ", "");
  await p.waitForTimeout(1500);
  if (!(await pin()) && (await confirm.count())) { await confirm.last().click(); await p.waitForTimeout(1500); }
  const code = await pin();
  if (!code) throw new Error("no PIN shown");
  const s = await as(null);
  const login = async (value) => {
    await s.page.getByLabel(/class code/i).fill("CEDAR6");
    await s.page.getByLabel(/student id/i).fill("S1002");
    await s.page.locator("input[name=pin]").fill(value);
    await s.page.getByRole("button", { name: "Sign in", exact: true }).click();
  };
  await s.page.goto(`${BASE}/sign-in`);
  await login(code);
  await s.page.waitForURL("**/learn", { timeout: 15000 });
});

console.log(`PROBLEMS (${problems.length}):\n${[...new Set(problems)].join("\n")}`);
await browser.close();
process.exit(problems.length || failures ? 1 : 0);
