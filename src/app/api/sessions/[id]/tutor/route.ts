import { tutorBody } from "@/domain/contracts";
import { handle, readBody } from "@/server/http";
import { tutor } from "@/server/services/tutor";

export const POST = handle<{ id: string }>(async ({ req, token, params }) => tutor(token, params.id, await readBody(req, tutorBody)));
