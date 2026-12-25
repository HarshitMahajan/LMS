/** Stands in for the memory store under `npm run test:pg`, so tests that build their own repository also run on Postgres. */
import type { Seed } from "@/server/store/memory";
import type { Repository } from "@/server/store/repository";
import { arranged, openRepository } from "./database";

export function createMemoryRepository(seed: () => Seed): Repository {
  const opened = openRepository({ seed });
  const waiting: Repository = {
    transaction: async (fn, hint) => (await opened).repository.transaction(fn, hint),
    reset: () => Promise.reject(new Error("Not available in this test repository.")),
  };
  return { ...waiting, transaction: arranged(waiting, seed().schools![0].id) };
}
