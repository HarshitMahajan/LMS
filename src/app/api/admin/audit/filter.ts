import { z } from "zod";
import { HttpError } from "@/server/errors";

const schema = z.object({
  action: z.string().max(80).optional(), person: z.string().max(80).optional(), from: z.iso.date().optional(), to: z.iso.date().optional(),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
});

/** Filters shared by the audit search and its CSV export. Empty values mean "not filtered". */
export function auditFilter(req: Request) {
  const given = [...new URL(req.url).searchParams].filter(([, value]) => value !== "");
  const parsed = schema.safeParse(Object.fromEntries(given));
  if (!parsed.success) throw new HttpError(400, "Check the filters: dates look like 2026-09-01 and page is a number.");
  return parsed.data;
}
