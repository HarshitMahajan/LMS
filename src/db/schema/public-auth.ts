/** Public adult intake, sign-in secrets and system state. None of it is reachable by keystone_app except inserting an inquiry. */
import { sql } from "drizzle-orm";
import { boolean, check, index, integer, jsonb, pgTable, text, unique } from "drizzle-orm/pg-core";
import { inquiryBody } from "../../domain/contracts";
import { createdAt, id, oneOf, seq, ts, updatedAt } from "./_shared";
import { schools, users } from "./identity";

export const SIGN_IN_METHODS = ["demo", "password", "student_pin", "google"] as const;
export const TOKEN_PURPOSES = ["invite", "reset"] as const;
export const INQUIRY_ROLES = inquiryBody.shape.role.options;

export const inquiries = pgTable("inquiry", {
  id: id(),
  reference: text("reference").notNull(),
  name: text("name").notNull(),
  workEmail: text("work_email").notNull(),
  role: text("role", { enum: INQUIRY_ROLES as [(typeof INQUIRY_ROLES)[number], ...(typeof INQUIRY_ROLES)[number][]] }).notNull(),
  school: text("school").notNull(),
  state: text("state").notNull(),
  grades: text("grades").notNull(),
  students: integer("students").notNull(),
  needs: text("needs"),
  crmReference: text("crm_reference"),
  handedOffAt: ts("handed_off_at"),
  /** Form fields without a column of their own. */
  extra: jsonb("extra").$type<Record<string, unknown>>().notNull().default({}),
  seq: seq(),
  createdAt: createdAt(),
}, (t) => [
  unique("inquiry_reference_uq").on(t.reference),
  index("inquiry_pending_idx").on(t.createdAt).where(sql`${t.handedOffAt} is null`),
  oneOf("inquiry_role_valid", t.role, INQUIRY_ROLES),
  check("inquiry_students_range", sql`${t.students} between 1 and 100000`),
]);

/** Only a hash of the cookie token is stored. */
export const authSessions = pgTable("auth_session", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  schoolId: text("school_id").references(() => schools.id, { onDelete: "cascade" }),
  tokenHash: text("token_hash").notNull(),
  method: text("method", { enum: SIGN_IN_METHODS }).notNull().default("demo"),
  createdAt: createdAt(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
  revokedAt: ts("revoked_at"),
  seq: seq(),
}, (t) => [
  unique("auth_session_token_uq").on(t.tokenHash),
  index("auth_session_user_idx").on(t.userId),
  index("auth_session_expiry_idx").on(t.expiresAt),
  oneOf("auth_session_method_valid", t.method, SIGN_IN_METHODS),
  check("auth_session_expiry_after_creation", sql`${t.expiresAt} > ${t.createdAt}`),
]);

/** Salted scrypt hash of a staff password or student PIN. */
export const credentials = pgTable("credential", {
  userId: text("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  secretHash: text("secret_hash").notNull(),
  mustChange: boolean("must_change").notNull().default(false),
  failedAttempts: integer("failed_attempts").notNull().default(0),
  lockedUntil: ts("locked_until"),
  updatedAt: updatedAt(),
  seq: seq(),
}, (t) => [check("credential_failed_attempts", sql`${t.failedAttempts} >= 0`)]);

/** Single-use invite and reset links. The id is the SHA-256 of the token in the link. */
export const accountTokens = pgTable("account_token", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  purpose: text("purpose", { enum: TOKEN_PURPOSES }).notNull(),
  createdBy: text("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  expiresAt: ts("expires_at").notNull(),
  usedAt: ts("used_at"),
  seq: seq(),
}, (t) => [
  index("account_token_user_idx").on(t.userId),
  index("account_token_expiry_idx").on(t.expiresAt),
  oneOf("account_token_purpose_valid", t.purpose, TOKEN_PURPOSES),
]);

/** Heartbeat of the background worker. */
export const workerStates = pgTable("worker_state", {
  id: id(),
  lastTickAt: ts("last_tick_at").notNull(),
  seq: seq(),
});

/** Facts about this database, such as which school is demo data and may be reset. */
export const systemSettings = pgTable("system_setting", {
  key: text("key").primaryKey(),
  value: jsonb("value").$type<Record<string, unknown>>().notNull(),
  updatedAt: updatedAt(),
});
