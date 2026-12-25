import { getDb } from "@/db/client";
import { demoEnabled } from "../auth";
import { createMemoryRepository } from "./memory";
import { createPostgresRepository } from "./postgres";
import type { Repository } from "./repository";
import { buildSeed } from "./seed";

/** Kept on globalThis so data survives development hot reloads. */
const holder = globalThis as typeof globalThis & { keystoneRepository?: Repository };

const demoSeed = () => buildSeed(new Date());

/** Postgres when DATABASE_URL is set, unless DATA_STORE is "memory". Tests use memory unless they install a repository themselves. */
const usesPostgres = () => Boolean(process.env.DATABASE_URL) && process.env.DATA_STORE !== "memory" && !process.env.VITEST;

export function getRepository(): Repository {
  return (holder.keystoneRepository ??= usesPostgres()
    ? createPostgresRepository(getDb(), { demo: { allowed: demoEnabled, seed: demoSeed } })
    : createMemoryRepository(demoSeed));
}
