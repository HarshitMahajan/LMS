/**
 * Creates a school and its first admin, then prints a one-time invite link. Writes to the database in DATABASE_URL.
 * npm run school:create -- --school "Name" --timezone America/Chicago --admin-name "..." --admin-email "..."
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { closeDb } from "@/db/client";
import { HttpError } from "@/server/errors";
import { createSchool } from "@/server/services/accounts";
import { getRepository } from "@/server/store";

const USAGE = 'Usage: npm run school:create -- --school "Name" --timezone America/Chicago --admin-name "Full Name" --admin-email "name@school.org"';

async function main() {
  const text = { type: "string" } as const;
  const { values } = parseArgs({ options: { school: text, timezone: text, "admin-name": text, "admin-email": text } });
  const { school, timezone, "admin-name": adminName, "admin-email": adminEmail } = values;
  if (!school || !timezone || !adminName || !adminEmail) throw new HttpError(400, USAGE);
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!process.env.DATABASE_URL) throw new HttpError(400, "DATABASE_URL is not set, so there is nowhere to save the school.");

  const result = await getRepository().transaction((db) => createSchool(db, { school, timeZone: timezone, adminName, adminEmail }));
  console.log(`Created ${school} (${result.schoolId}) with ${adminName} as school admin.`);
  console.log(`Send them this link. It works once, until ${result.expiresAt}:`);
  console.log(new URL(result.url, process.env.APP_URL || "http://localhost:3000").toString());
}

main()
  .catch((error: unknown) => {
    // Database errors can include connection details, so only our own messages are printed in full.
    console.error(error instanceof HttpError ? error.message : `Failed: ${error instanceof Error ? error.name : "unknown error"}. Nothing was created.`);
    process.exitCode = 1;
  })
  .finally(closeDb);
