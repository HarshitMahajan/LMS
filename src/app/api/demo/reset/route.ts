import { requireDemo } from "@/server/demo";
import { refreshCurriculum } from "@/server/curriculum/registry";
import { handle } from "@/server/http";
import { getRepository } from "@/server/store";

/** DEMO ONLY: restores the seeded classroom, with work from the release that is current now. */
export const POST = handle(async () => {
  await requireDemo();
  const repository = getRepository();
  await refreshCurriculum(repository, true);
  await repository.reset();
  return { ok: true };
});
