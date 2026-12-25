import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** Compares `Authorization: Bearer <CRON_SECRET>` in constant time. "unset" means the deployment has no secret. */
export function checkCronSecret(req: Request): "ok" | "wrong" | "unset" {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return "unset";
  const given = /^Bearer (.+)$/i.exec(req.headers.get("authorization") ?? "")?.[1] ?? "";
  return timingSafeEqual(digest(given), digest(secret)) ? "ok" : "wrong";
}
