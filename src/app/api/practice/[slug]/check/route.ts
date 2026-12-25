import { practiceCheckBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { checkPractice } from "@/server/services/public";

export const POST = handle<{ slug: string }>(async ({ req, params }) => {
  const { itemId, answer } = await readBody(req, practiceCheckBody);
  return checkPractice(params.slug, itemId, answer);
});
