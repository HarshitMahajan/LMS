import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as demoLoginRoute from "@/app/api/auth/demo-login/route";
import * as loginRoute from "@/app/api/auth/login/route";
import * as resetRoute from "@/app/api/demo/reset/route";
import * as usersRoute from "@/app/api/demo/users/route";
import * as meRoute from "@/app/api/me/route";
import type { Me } from "@/domain/contracts";
import { createAuthSession, setDemoClear } from "@/server/auth";
import { createSchool } from "@/server/services/accounts";
import { resetAddressLimits } from "@/server/services/sign-in";
import { getRepository } from "@/server/store";
import { call, resetDemo } from "./helpers";

const login = (email: string, password: string) => call(loginRoute.POST, { body: { email, password } });

beforeEach(async () => {
  await resetDemo();
  resetAddressLimits();
  vi.stubEnv("DEMO_ACCOUNT_EMAIL", "Owner@demo.example");
  vi.stubEnv("DEMO_ACCOUNT_PASSWORD", "test");
});
afterEach(() => { vi.unstubAllEnvs(); setDemoClear(false); });

it("opens the demo school as admin, whatever the case of the address", async () => {
  const response = await login("owner@DEMO.example", "test");
  expect(response.status).toBe(200);
  expect(response.data as Me).toMatchObject({ user: { role: "school_admin" }, demo: true });
});

it("is then the only way into the demo", async () => {
  const pick = (cookie?: string) => call(demoLoginRoute.POST, { cookie, body: { userId: "usr-teacher" } });
  // Signed in with their own password, not with the demo account.
  const own = await getRepository().transaction(async (db) => `keystone_session=${await createAuthSession(db, (await db.users.get("usr-teacher"))!, "password")}`);
  for (const [cookie, status] of [[undefined, 401], [own, 403]] as const) {
    expect((await pick(cookie)).status).toBe(status);
    expect((await call(usersRoute.GET, { cookie })).status).toBe(status);
    expect((await call(resetRoute.POST, { cookie, body: {} })).status).toBe(status);
  }
  expect(((await call(meRoute.GET, { cookie: own })).data as Me).demo).toBe(false);

  const shared = (await login("owner@demo.example", "test")).response.headers.get("set-cookie")!.split(";")[0];
  expect(((await call(meRoute.GET, { cookie: shared })).data as Me).demo).toBe(true);
  const teacher = await pick(shared);
  expect(teacher.status).toBe(200);
  expect((await call(resetRoute.POST, { cookie: teacher.response.headers.get("set-cookie")!.split(";")[0], body: {} })).status).toBe(200);
});

it("refuses a wrong password, and everything when it is not set up", async () => {
  expect((await login("owner@demo.example", "Test")).status).toBe(401);
  vi.stubEnv("DEMO_ACCOUNT_PASSWORD", "");
  expect((await login("owner@demo.example", "test")).status).toBe(401);
});

it("does not work in production without demo mode, or once a real school exists", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("DEMO_MODE", "");
  expect((await login("owner@demo.example", "test")).status).toBe(401);
  vi.stubEnv("DEMO_MODE", "true");
  expect((await login("owner@demo.example", "test")).status).toBe(200);
  await getRepository().transaction((db) => createSchool(db, { school: "Oak", timeZone: "America/Chicago", adminName: "Ann Oak", adminEmail: "ann@oak.example" }));
  expect((await login("owner@demo.example", "test")).status).toBe(401);
});
