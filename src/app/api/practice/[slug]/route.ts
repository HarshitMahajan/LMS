import { handle } from "@/server/http";
import { practiceSet } from "@/server/services/public";

export const GET = handle<{ slug: string }>(async ({ params }) => practiceSet(params.slug));
