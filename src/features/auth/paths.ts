/** Where people go before and after signing in. Shared by the server and the sign-in screens. */
import type { Role } from "@/domain/enums";

const HOME: Record<Role, string> = { student: "/learn", teacher: "/teacher", school_admin: "/admin", curriculum: "/curriculum", safety: "/safety" };

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);
export const isAppPath = (path: string) => under(path, "/account") || Object.values(HOME).some((home) => under(path, home));

/** Accepts only a path to one of our own app pages, so a crafted link cannot send people to another site after sign-in. */
export function safeNext(value: unknown): string | null {
  if (typeof value !== "string" || !value.startsWith("/") || value.length > 500) return null;
  try {
    const url = new URL(value, "http://keystone.invalid");
    return url.origin === "http://keystone.invalid" && isAppPath(url.pathname) ? `${url.pathname}${url.search}` : null;
  } catch {
    return null;
  }
}

/** The page someone asked for if their role can open it, otherwise their home page. */
export function destination(role: Role, next: unknown): string {
  const path = safeNext(next);
  const pathname = path?.split("?")[0] ?? "";
  return path && (under(pathname, HOME[role]) || under(pathname, "/account")) ? path : HOME[role];
}
