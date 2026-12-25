import { handle } from "@/server/http";
import { classStream } from "@/server/services/stream";

/** Serverless hosts stop a request at this many seconds. The stream closes itself earlier and the browser reconnects. */
export const maxDuration = 300;

export const GET = handle<{ id: string }>(({ req, token, params }) => classStream(token, params.id, req.signal, undefined, req.headers.has("last-event-id")));
