/** How often a request waits for the database. Next to it a round trip is nothing; from another region each one is felt. */
import { afterAll, beforeAll, expect, it } from "vitest";
import type { Trace } from "@/server/store/postgres";
import type { Repository } from "@/server/store/repository";
import { buildSeed } from "@/server/store/seed";
import { openRepository } from "./support/database";
import { measureRequests } from "./support/requests";

const holder = globalThis as { keystoneRepository?: Repository };
const traces: Trace[] = [];
let opened: Awaited<ReturnType<typeof openRepository>>;
beforeAll(async () => {
  opened = await openRepository({ demo: () => buildSeed(new Date()), onTrace: (trace) => traces.push(trace) });
  holder.keystoneRepository = opened.repository;
  // A server some distance away: without it, answers arrive between two statements that would really travel together.
  const { client } = opened;
  const query = client.query.bind(client) as (...args: unknown[]) => Promise<unknown>;
  client.query = (async (...args: unknown[]) => {
    const settled = await query(...args).then((value) => () => value, (error) => () => { throw error; });
    await new Promise((resolve) => { setTimeout(resolve, 25); });
    return settled();
  }) as typeof client.query;
});
afterAll(async () => {
  holder.keystoneRepository = undefined;
  await opened.client.close();
});

it("keeps the requests people wait for within their round trips", async () => {
  const measured = await measureRequests(opened.repository, traces);
  expect(measured).toHaveLength(14);
  expect(measured.filter((m) => m.roundTrips > m.limit)).toEqual([]);
});
