import { chromium } from "playwright-core";
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const problems = [];

async function persona(label) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  page.on("console", (m) => { if (m.type() === "error") problems.push(`${label}: ${m.text().slice(0, 200)}`); });
  page.on("pageerror", (e) => problems.push(`${label} pageerror: ${e.message}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${label} HTTP ${r.status()} ${r.request().method()} ${r.url().replace(BASE, "")}`); });
  return { context, page };
}
const staff = await persona("curriculum");
await staff.context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId: "usr-curriculum" } });
await staff.context.request.post(`${BASE}/api/demo/reset`, { data: {} });
await staff.context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId: "usr-curriculum" } });
const items = new Map();
for (const s of (await (await staff.context.request.get(`${BASE}/api/curriculum`)).json()).skills) {
  const d = await (await staff.context.request.get(`${BASE}/api/curriculum/skills/${s.id}`)).json();
  d.items.forEach((i) => items.set(i.id, { ...i, skillId: s.id }));
}

// Sign in through the real sign-in screen.
const { context, page } = await persona("keira");
await page.goto(`${BASE}/sign-in`);
await page.getByLabel("Demo student account").selectOption("stu-keira");
await page.getByRole("button", { name: "Sign in as student" }).click();
await page.waitForURL("**/learn");
await page.getByRole("heading", { name: "Find your starting point" }).waitFor();
await page.screenshot({ path: "tests/e2e/shots/j-today.png", fullPage: true });
await page.locator("main a[href^='/learn/sessions/']").click();
await page.waitForURL("**/learn/sessions/**");

const sessionId = () => page.url().split("/sessions/")[1];
const session = async () => (await context.request.get(`${BASE}/api/sessions/${sessionId()}`)).json();

async function answer(item, correct) {
  const key = items.get(item.id);
  if (!key) throw new Error(`no key for ${item.id}`);
  await page.getByText(/Question \d+/).first().waitFor();
  if (item.responseType === "multiple_choice") {
    const index = item.choices.findIndex((c) => (c.id === key.answer) === correct);
    await page.getByRole("radiogroup").first().locator("label").nth(index).click();
  } else {
    await page.getByLabel("Your answer").fill(correct ? key.answer : item.responseType === "fraction" ? "99/100" : "999");
  }
}
// Raise E2E_SETTLE_MS when the server uses a distant database.
const settle = () => page.waitForTimeout(Number(process.env.E2E_SETTLE_MS ?? 350));

// Placement: knows ratio description and fractions, not scaling or anything after it. Reload half way to prove resume.
let n = 0;
for (let s = await session(); s.phase === "placement" && s.item; s = await session()) {
  const skill = items.get(s.item.id).skillId;
  await answer(s.item, (skill.startsWith("frac-") || skill === "mixed-improper" || skill === "ratio-describe"));
  await page.getByRole("button", { name: "Save and continue" }).click();
  await settle();
  if (++n === 4) { await page.reload(); await page.getByText("Welcome back").waitFor(); }
  if (n > 30) throw new Error("placement never ended");
}
await page.getByText("Starting point found").waitFor();
console.log(`placement: ${n} questions`);
await page.screenshot({ path: "tests/e2e/shots/j-placed.png", fullPage: true });
await page.getByRole("button", { name: "Continue to next step" }).click();

await page.getByRole("button", { name: "Start practice" }).waitFor();
let s = await session();
console.log(`lesson skill: ${s.skill.title}`);
await page.screenshot({ path: "tests/e2e/shots/j-lesson.png", fullPage: true });
await page.getByRole("button", { name: "Start practice" }).click();
await page.getByText(/practice questions done/).waitFor();

// Three misses raise one flag for the teacher; try the tutor too.
for (let i = 0; i < 3; i++) {
  s = await session();
  await answer(s.item, false);
  await page.getByRole("button", { name: /Check answer|Try again/ }).click();
  await settle();
  if (i === 0) {
    await page.getByRole("button", { name: /hint/i }).first().click();
    await settle();
    await page.screenshot({ path: "tests/e2e/shots/j-practice.png", fullPage: true });
  }
}
const teacher = await persona("teacher");
await teacher.context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId: "usr-teacher" } });
await teacher.page.goto(`${BASE}/teacher/classes/cls-math6`);
await teacher.page.getByText("Keira Sims").first().waitFor();
let cls = await (await teacher.context.request.get(`${BASE}/api/classes/cls-math6`)).json();
console.log("keira flags:", cls.flags.filter((f) => f.studentId === "stu-keira").map((f) => `${f.type}: ${f.reason}`));

for (let guard = 0; guard < 20; guard++) {
  const next = page.getByRole("button", { name: /^(Next question|Continue)$/ });
  if (await next.count()) { await next.click(); await settle(); }
  if (await page.getByRole("button", { name: "Start independent check" }).count()) break;
  s = await session();
  await answer(s.item, true);
  await page.getByRole("button", { name: /Check answer|Try again/ }).click();
  await settle();
}
await page.getByRole("button", { name: "Start independent check" }).click();
await page.getByText("Independent check: no hints").waitFor();
s = await session();
if (s.tutorAllowed) problems.push("tutor allowed during check");
const closed = await context.request.post(`${BASE}/api/sessions/${sessionId()}/tutor`, { data: { requestId: "probe-12345678", intent: "hint" } });
console.log("tutor during check:", closed.status());
for (const item of s.items) {
  await answer(item, true);
  await page.getByRole("button", { name: "Save answer" }).click();
  await settle();
}
await page.screenshot({ path: "tests/e2e/shots/j-review.png", fullPage: true });
await page.getByRole("button", { name: "Submit check" }).click();
await page.getByRole("dialog").getByRole("button", { name: "Submit" }).click();
await page.getByText("Skill shown on your own").waitFor();
console.log("result:", (await session()).result.score);
await page.screenshot({ path: "tests/e2e/shots/j-result.png", fullPage: true });
await page.getByRole("button", { name: "Continue to next step" }).click();
await page.getByRole("button", { name: "Start practice" }).waitFor();
console.log("next skill:", (await session()).skill.title);

await page.goto(`${BASE}/learn/progress`);
await page.getByText("Validated").first().waitFor();
await teacher.page.goto(`${BASE}/teacher/classes/cls-math6/students/stu-keira`);
await teacher.page.getByRole("heading", { name: "Keira Sims" }).waitFor();
await teacher.page.waitForTimeout(800);
await teacher.page.screenshot({ path: "tests/e2e/shots/j-teacher-learner.png", fullPage: true });

console.log(`PROBLEMS (${problems.length}):\n${[...new Set(problems)].join("\n")}`);
await browser.close();
process.exit(problems.length ? 1 : 0);
