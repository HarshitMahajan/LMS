/** Email transport, cron and health routes, logging and the safety screens' data. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as cronRoute from "@/app/api/cron/tick/route";
import * as healthRoute from "@/app/api/health/route";
import * as inquiryRoute from "@/app/api/inquiries/route";
import * as ackRoute from "@/app/api/safety/cases/[id]/acknowledge/route";
import * as casesRoute from "@/app/api/safety/cases/route";
import * as statusRoute from "@/app/api/safety/status/route";
import { safetyStatusSchema, type SafetyCase } from "@/domain/contracts";
import { EmailError, sendEmail } from "@/server/email";
import { HttpError } from "@/server/errors";
import { handle } from "@/server/http";
import { log, logError, routeOf } from "@/server/log";
import { getRepository } from "@/server/store";
import { call, resetDemo, signIn } from "../server/helpers";

const params = { params: Promise.resolve({}) };
const get = (handler: typeof cronRoute.GET, authorization?: string) =>
  handler(new Request("http://localhost/api/x", { headers: authorization ? { authorization } : {} }), params);
const email = { to: "adult@example.test", subject: "S", text: "T", idempotencyKey: "key-1" };
const lines: string[] = [];

beforeEach(async () => {
  for (const name of ["RESEND_API_KEY", "EMAIL_FROM", "INQUIRY_EMAIL", "CRON_SECRET", "APP_URL"]) vi.stubEnv(name, "");
  vi.stubGlobal("fetch", () => { throw new Error("Tests must not use the network"); });
  lines.length = 0;
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((line) => { lines.push(String(line)); });
  await resetDemo();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("sendEmail", () => {
  const configured = () => { vi.stubEnv("RESEND_API_KEY", "key"); vi.stubEnv("EMAIL_FROM", "from@example.test"); };
  const kindOf = (promise: Promise<unknown>) => promise.then(() => "sent", (e) => (e instanceof EmailError ? e.kind : "untyped"));

  it("refuses without settings and never calls the network", async () => {
    expect(await kindOf(sendEmail(email))).toBe("configuration");
  });

  it("sends one recipient with the idempotency key", async () => {
    configured();
    const fetcher = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(async () => Response.json({ id: "em_1" }));
    vi.stubGlobal("fetch", fetcher);
    expect(await sendEmail(email)).toEqual({ id: "em_1" });
    const [, init] = fetcher.mock.calls[0];
    expect(new Headers(init.headers).get("idempotency-key")).toBe("key-1");
    expect(JSON.parse(String(init.body))).toEqual({ from: "from@example.test", to: ["adult@example.test"], subject: "S", text: "T" });
  });

  it.each([
    [401, "missing_api_key", "configuration"], [403, "validation_error", "configuration"], [422, "invalid_from_address", "configuration"],
    [422, "validation_error", "rejected"], [429, "rate_limit_exceeded", "temporary"], [409, "concurrent_idempotent_requests", "temporary"], [500, "application_error", "temporary"],
  ])("treats %i %s as %s", async (status, name, kind) => {
    configured();
    vi.stubGlobal("fetch", async () => Response.json({ name, message: "adult@example.test" }, { status }));
    expect(await kindOf(sendEmail(email))).toBe(kind);
    await expect(sendEmail(email)).rejects.not.toThrow(/adult@/);
  });

  it("treats a lost connection as temporary", async () => {
    configured();
    vi.stubGlobal("fetch", async () => { throw new TypeError("fetch failed"); });
    expect(await kindOf(sendEmail(email))).toBe("temporary");
  });
});

describe("cron and health", () => {
  it("hides the cron route without a secret and refuses a wrong one", async () => {
    expect((await get(cronRoute.GET, "Bearer x")).status).toBe(404);
    vi.stubEnv("CRON_SECRET", "right-secret");
    expect((await get(cronRoute.GET)).status).toBe(401);
    expect((await get(cronRoute.GET, "Bearer wrong")).status).toBe(401);
    const ok = await get(cronRoute.GET, "Bearer right-secret");
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({ errors: 0, sent: 0 });
  });

  it("gives the public one word and keeps the parts behind the secret", async () => {
    expect(await (await get(healthRoute.GET, "Bearer x")).json()).toEqual({ status: "ok" });
    vi.stubEnv("CRON_SECRET", "right-secret");
    expect(await (await get(healthRoute.GET, "Bearer wrong")).json()).toEqual({ status: "ok" });
    const details = async () => (await get(healthRoute.GET, "Bearer right-secret")).json();
    expect(await details()).toMatchObject({ storage: true, emailConfigured: false, worker: { running: false, lastTickAgeSeconds: null } });
    await get(cronRoute.GET, "Bearer right-secret");
    expect(await details()).toMatchObject({ worker: { running: true } });
  });

  it("reports unreachable storage without saying why", async () => {
    vi.spyOn(getRepository(), "transaction").mockRejectedValue(new Error("password authentication failed"));
    const response = await get(healthRoute.GET);
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
  });
});

describe("logging", () => {
  it("drops unknown fields, free text and error messages", () => {
    log("info", "x", { schoolId: "sch-a", code: "Jonah wrote this", ...({ name: "Jonah", email: "a@b.test" } as object) });
    logError("y", new Error("value 'I want to hurt myself' for jonah@example.test"));
    expect(lines.join()).toContain("sch-a");
    expect(lines.join()).not.toMatch(/Jonah|hurt|@/i);
    expect(JSON.parse(lines[1]).frames.length).toBeGreaterThan(0);
  });

  it("removes ids and tokens from routes", () => {
    expect(routeOf("https://x.test/api/invites/4f9a8b7c6d5e/accept?token=abc")).toBe("/api/invites/:id/accept");
  });

  it("answers unexpected errors with a request id that is also logged, and leaves refusals alone", async () => {
    const broken = await get(handle(async () => { throw new Error("secret detail"); }));
    const body = await broken.json();
    expect(broken.status).toBe(500);
    expect(broken.headers.get("x-request-id")).toBe(body.requestId);
    expect(lines.join()).toContain(body.requestId);
    expect(lines.join() + JSON.stringify(body)).not.toContain("secret detail");
    expect((await get(handle(async () => { throw new HttpError(409, "No."); }))).status).toBe(409);
  });
});

describe("safety queue", () => {
  const cases = async (cookie: string, status: string) => call<SafetyCase[]>(casesRoute.GET, { cookie, query: `?status=${status}` });

  it("shows an unsent case as not delivered and filters by state", async () => {
    const cookie = await signIn("usr-safety");
    const open = (await cases(cookie, "open")).data;
    expect(open).toMatchObject([{ deliveredAt: null, alerts: [{ channel: "in_app", recipient: null }] }]);
    expect((await cases(cookie, "acknowledged")).data).toEqual([]);
    expect((await cases(cookie, "nonsense")).status).toBe(400);
    const done = await call<SafetyCase, { id: string }>(ackRoute.POST, { cookie, params: { id: open[0].id }, body: { disposition: "Counselor met the student." } });
    expect(done.data.acknowledgedAt).not.toBeNull();
    expect((await cases(cookie, "open")).data).toEqual([]);
    expect((await cases(cookie, "acknowledged")).data).toHaveLength(1);
  });

  it("cancels waiting alerts on acknowledgement", async () => {
    const id = "case-seed-jonah";
    const row = { schoolId: "", safetyCaseId: id, contactId: "con-1", channel: "email", template: "t", status: "queued", dedupeKey: "k", attemptCount: 0, nextAttemptAt: null, sentAt: null, lastError: null, createdAt: new Date().toISOString() } as const;
    await getRepository().transaction(async (db) => {
      const { schoolId } = (await db.safetyCases.get(id))!;
      await db.safetyContacts.put({ id: "con-1", schoolId, name: "First Adult", email: "first@example.test", priority: 1, active: true, createdAt: row.createdAt });
      await db.deliveries.put({ ...row, id: "d1", schoolId });
    });
    const cookie = await signIn("usr-safety");
    const { data } = await call<SafetyCase, { id: string }>(ackRoute.POST, { cookie, params: { id }, body: { disposition: "Handled." } });
    expect(data.alerts.find((a) => a.id === "d1")).toMatchObject({ status: "abandoned", nextAttemptAt: null });
  });

  it("says what is missing, to safety staff only", async () => {
    const { data } = await call(statusRoute.GET, { cookie: await signIn("usr-safety") });
    expect(safetyStatusSchema.parse(data)).toMatchObject({ emailConfigured: false, activeContacts: 0, workerRunning: false });
    expect((await call(statusRoute.GET, { cookie: await signIn("usr-teacher") })).status).toBe(403);
    expect((await call(statusRoute.GET)).status).toBe(401);
  });
});

describe("inquiry", () => {
  const body = { name: "Pat Lee", workEmail: "pat@example.test", role: "principal", school: "North", state: "OH", grades: "6", students: 30 };
  it("says whether anyone will be emailed", async () => {
    expect((await call(inquiryRoute.POST, { body })).data).toMatchObject({ forwarding: false });
    vi.stubEnv("RESEND_API_KEY", "k"); vi.stubEnv("EMAIL_FROM", "f@example.test"); vi.stubEnv("INQUIRY_EMAIL", "i@example.test");
    expect((await call(inquiryRoute.POST, { body })).data).toMatchObject({ forwarding: true });
    expect((await call(inquiryRoute.POST, { body: { ...body, workEmail: "no" } })).status).toBe(400);
  });
});
