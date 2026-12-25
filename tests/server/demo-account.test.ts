import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as loginRoute from "@/app/api/auth/login/route";
import type { Me } from "@/domain/contracts";
import { setDemoClear } from "@/server/auth";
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
