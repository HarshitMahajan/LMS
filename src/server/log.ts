/**
 * Structured logs: one JSON object per line. Only the fields below are ever written, and only as ids, codes and
 * numbers, so student text, names, emails and tokens cannot reach the log even when a caller passes them by mistake.
 */
export interface LogFields {
  requestId?: string; method?: string; route?: string;
  schoolId?: string; caseId?: string; deliveryId?: string; eventId?: string; inquiryId?: string;
  type?: string; step?: string; code?: string;
  count?: number; attempt?: number; durationMs?: number;
  published?: number; sent?: number; failed?: number; abandoned?: number; escalated?: number; inquiries?: number;
  retention?: number; expired?: number; errors?: number;
  emailConfigured?: boolean;
}
type Level = "info" | "warn" | "error";

const TEXT = new Set(["requestId", "method", "route", "schoolId", "caseId", "deliveryId", "eventId", "inquiryId", "type", "step", "code"]);
const NUMBERS = new Set([
  "count", "attempt", "durationMs", "published", "sent", "failed", "abandoned", "escalated", "inquiries", "retention", "expired", "errors", "emailConfigured",
]);

const safeText = (value: unknown) => (typeof value === "string" && /^[A-Za-z0-9_.:/-]{1,120}$/.test(value) ? value : "[redacted]");

function clean(fields: LogFields) {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    if (TEXT.has(key)) out[key] = safeText(value);
    else if (NUMBERS.has(key)) out[key] = typeof value === "number" || typeof value === "boolean" ? value : "[redacted]";
  }
  return out;
}

function write(level: Level, event: string, extra: Record<string, unknown>) {
  const line = JSON.stringify({ at: new Date().toISOString(), level, event: safeText(event), ...extra });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = (level: Level, event: string, fields: LogFields = {}) => write(level, event, clean(fields));

/**
 * Error messages can quote user input or query parameters, so the message is left out. The error's class, its code and
 * the source locations are enough to find the failing line.
 */
export function logError(event: string, error: unknown, fields: LogFields = {}) {
  const source = error instanceof Error ? error : null;
  const cause = source?.cause instanceof Error ? source.cause : null;
  const code = (e: unknown) => (e as { code?: unknown } | null)?.code;
  const frames = (source?.stack ?? "").split("\n").flatMap((line) => /^\s+at .*?([\w.@-]+:\d+:\d+)\)?$/.exec(line)?.[1] ?? []).slice(0, 8);
  write("error", event, {
    ...clean(fields), error: source ? safeText(source.name) : "unknown",
    ...(code(source) ?? code(cause) ? { errorCode: safeText(code(source) ?? code(cause)) } : {}),
    ...(cause ? { cause: safeText(cause.name) } : {}), frames,
  });
}

/** Path with ids and tokens removed. */
export function routeOf(url: string): string {
  try {
    return new URL(url).pathname.split("/").map((part) => (/^[a-z.-]{0,20}$/.test(part) ? part : ":id")).join("/");
  } catch {
    return "unknown";
  }
}
