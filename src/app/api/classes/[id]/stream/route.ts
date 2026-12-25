import { handle } from "@/server/http";
import { classStream } from "@/server/services/stream";

export const GET = handle<{ id: string }>(({ req, token, params }) => classStream(token, params.id, req.signal, undefined, req.headers.has("last-event-id")));
