// Visits every route as every persona; reports errors, shadows, mobile overflow, dead links.
import { createRequire } from "node:module";
import { chromium } from "playwright-core";
const AXE = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const browser = await chromium.launch({ channel: "chrome", headless: true });
const problems = [];
const links = new Set();

async function ctx(userId) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, bypassCSP: true });
  const page = await context.newPage();
  let where = "";
  page.on("console", (m) => { if (["error", "warning"].includes(m.type())) problems.push(`${userId} ${where} console.${m.type()}: ${m.text().slice(0, 240)}`); });
  page.on("pageerror", (e) => problems.push(`${userId} ${where} pageerror: ${e.message.slice(0, 240)}`));
  page.on("response", (r) => { if (r.status() >= 400) problems.push(`${userId} ${where} HTTP ${r.status()} ${r.url().replace(BASE, "")}`); });
  if (userId !== "anon") {
    const res = await context.request.post(`${BASE}/api/auth/demo-login`, { data: { userId } });
    if (!res.ok()) problems.push(`${userId} login failed ${res.status()}`);
  }
  return { context, page, set: (w) => (where = w) };
}

async function visit(s, path, name) {
  s.set(path);
  await s.page.setViewportSize({ width: 1280, height: 860 });
  await s.page.goto(BASE + path, { waitUntil: "load" });
  await s.page.waitForTimeout(900);
  await s.page.screenshot({ path: `tests/e2e/shots/${name}.png`, fullPage: true });
  const info = await s.page.evaluate(() => {
    const shadows = [];
    for (const el of document.querySelectorAll("*")) {
      for (const pseudo of [null, "::before", "::after"]) {
        const cs = getComputedStyle(el, pseudo);
        // A drop shadow is a non-inset box-shadow with an offset or blur; rings are 0 0 0 Npx.
        const parts = cs.boxShadow === "none" ? [] : cs.boxShadow.split(/,(?![^(]*\))/);
        for (const p of parts) {
          const px = (p.replace(/(rgba?|oklab|oklch|color|lab|lch)\([^)]*\)/g, "").match(/-?[\d.]+px/g) || []).map(parseFloat);
          if (/(rgba?\([^)]*,\s*0\)|transparent)/.test(p)) continue;
          if (!p.includes("inset") && (px[0] || px[1] || px[2])) shadows.push(`${el.tagName}.${String(el.className).slice(0, 60)} ${p}`);
        }
        if (cs.filter.includes("drop-shadow") && !cs.filter.includes("0px 0px 0px")) shadows.push(`${el.tagName} filter ${cs.filter}`);
      }
    }
    return { shadows: [...new Set(shadows)].slice(0, 4), links: [...document.querySelectorAll("a[href]")].map((a) => a.getAttribute("href")), h1: document.querySelector("h1")?.textContent, text: document.body.innerText.length };
  });
  info.shadows.forEach((x) => problems.push(`${path} SHADOW ${x}`));
  info.links.filter((h) => h.startsWith("/") && !h.startsWith("/api")).forEach((h) => links.add(h));
  info.links.filter((h) => h === "#" || h === "").forEach(() => problems.push(`${path} dead link`));
  await s.page.addScriptTag({ path: AXE });
  const axe = await s.page.evaluate(async () => (await globalThis.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"] })).violations.map((v) => `${v.id} x${v.nodes.length}: ${v.nodes[0].target.join(" ")} ${(v.nodes[0].any[0]?.message ?? v.nodes[0].failureSummary ?? "").slice(0, 140)}`));
  axe.forEach((v) => problems.push(`${path} AXE ${v}`));
  await s.page.setViewportSize({ width: 320, height: 800 });
  await s.page.waitForTimeout(300);
  const over = await s.page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (over > 1) problems.push(`${path} overflows mobile by ${over}px`);
  await s.page.screenshot({ path: `tests/e2e/shots/${name}.m.png`, fullPage: true });
  console.log(`${path}  h1=${JSON.stringify(info.h1)} chars=${info.text}`);
}

const anon = await ctx("anon");
for (const [p, n] of [["/", "home"], ["/sign-in", "signin"], ["/demo", "demo"], ["/practice", "practice"], ["/contact", "contact"], ["/privacy", "privacy"], ["/accessibility", "a11y"], ["/nope", "notfound"], ["/invite", "invite"], ["/reset-password", "reset"]]) await visit(anon, p, n);
const sets = await (await anon.context.request.get(`${BASE}/api/practice`)).json();
await visit(anon, `/practice/${sets[0].slug}`, "practice-set");

const keira = await ctx("stu-keira");
await visit(keira, "/learn", "learn");
await visit(keira, "/learn/progress", "learn-progress");
for (const id of ["stu-sam", "stu-elena", "stu-chloe"]) {
  const s = await ctx(id);
  await visit(s, "/learn", `learn-${id}`);
  const today = await (await s.context.request.get(`${BASE}/api/students/me/today`)).json();
  if (today.sessionId) await visit(s, `/learn/sessions/${today.sessionId}`, `session-${id}`);
}

const t = await ctx("usr-teacher");
const classes = await (await t.context.request.get(`${BASE}/api/classes`)).json();
const c = classes[0].id;
for (const [p, n] of [["/teacher", "t-home"], [`/teacher/classes/${c}`, "t-class"], [`/teacher/classes/${c}/students/stu-chloe`, "t-learner"], [`/teacher/classes/${c}/assign`, "t-assign"], [`/teacher/classes/${c}/groups`, "t-groups"], [`/teacher/classes/${c}/reports`, "t-reports"], [`/teacher/classes/${c}/reports/learner/stu-sam`, "t-print"]]) await visit(t, p, n);

const a = await ctx("usr-admin");
for (const [p, n] of [["/admin", "ad"], ["/admin/rosters", "ad-rosters"], ["/admin/people", "ad-people"], ["/admin/data-requests", "ad-data"], ["/admin/audit", "ad-audit"], ["/admin/classes", "ad-classes"], ["/admin/settings", "ad-settings"], ["/account", "account"]]) await visit(a, p, n);
const cu = await ctx("usr-curriculum");
await visit(cu, "/curriculum", "cur");
const cur = await (await cu.context.request.get(`${BASE}/api/curriculum`)).json();
await visit(cu, `/curriculum/skills/${cur.skills[0].id}`, "cur-skill");
await visit(cu, "/curriculum/history", "cur-history");
await visit(cu, "/curriculum/draft", "cur-draft-none");
const draft = await cu.context.request.post(`${BASE}/api/curriculum/draft`, { data: { title: "Crawl draft", note: "" } });
if (draft.ok()) {
  await visit(cu, "/curriculum/draft", "cur-draft");
  await visit(cu, "/curriculum/draft/skills/unit-rate", "cur-draft-skill");
} else problems.push(`draft not created ${draft.status()} ${await draft.text()}`);
const sf = await ctx("usr-safety");
await visit(sf, "/safety", "safety");

// Every internal link discovered must resolve.
for (const href of links) {
  const r = await t.context.request.get(BASE + href);
  if (r.status() >= 400) problems.push(`broken link ${href} ${r.status()}`);
}
// /nope is visited on purpose to see the not-found page, so its own 404 is expected.
const found = [...new Set(problems)].filter((p) => !(p.startsWith("anon /nope ") && p.includes("404")));
console.log(`\n${links.size} internal links checked\nPROBLEMS (${found.length}):\n` + found.join("\n"));
await browser.close();
process.exit(found.length ? 1 : 0);
