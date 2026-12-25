/** Every answer reported as saved must still be there while heartbeats and reads overlap it. Resets the demo school. Most telling against real Postgres. */
const BASE = process.env.E2E_BASE ?? "http://localhost:3217";
const ROUNDS = Number(process.env.E2E_ROUNDS ?? 2);
let cookie = "";
const call = async (path, body, as = cookie) => {
  const r = await fetch(`${BASE}/api${path}`, {
    method: body === undefined ? "GET" : "POST", headers: { "content-type": "application/json", origin: BASE, cookie: as }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: r.status, cookie: r.headers.get("set-cookie")?.split(";")[0], json: await r.json().catch(() => null) };
};
const login = async (userId) => (await call("/auth/demo-login", { userId }, "")).cookie;
const SESSION = "/sessions/ses-keira-1";
const problems = [];
let answers = 0;
const staff = await login("usr-curriculum");
for (let round = 1; round <= ROUNDS; round++) {
  const reset = await call("/demo/reset", {}, staff);
  if (reset.status !== 200) throw new Error(`reset: ${reset.status}`);
  cookie = await login("stu-keira");
  let session = (await call(SESSION)).json;
  for (let i = 0; i < 9 && session.item; i++) {
    const { item, revision } = session;
    const beats = [call(`${SESSION}/heartbeat`, {}), call(`${SESSION}/heartbeat`, { passive: true })];
    const answer = item.responseType === "multiple_choice" ? item.choices[0].id : item.responseType === "fraction" ? "1/2" : "12";
    const saved = await call(`${SESSION}/responses`, { requestId: crypto.randomUUID(), itemId: item.id, answer, revision });
    const others = await Promise.all(beats);
    session = (await call(SESSION)).json;
    answers++;
    if (saved.status !== 200 || session.revision !== saved.json.session.revision) problems.push(`round ${round}, answer ${i + 1}: status ${saved.status}, told revision ${saved.json?.session?.revision}, stored ${session.revision}`);
    if (others.some((o) => o.status >= 400)) problems.push(`round ${round}, answer ${i + 1}: heartbeat ${others.map((o) => o.status)}`);
  }
}
console.log(`${answers} answers`);
console.log(`PROBLEMS (${problems.length}):\n${problems.join("\n")}`);
if (problems.length) process.exitCode = 1;
