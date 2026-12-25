/**
 * Prints a one-time link for a staff account, for when nobody at the school may or can make one: safety staff without a
 * colleague, and people named in CURRICULUM_PUBLISHERS. Writes to the database in DATABASE_URL and to the school's audit log.
 * npm run staff:link -- --email "name@school.org"
 * npm run staff:link -- --email "name@school.org" --make-safety
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { closeDb } from "@/db/client";
import { HttpError } from "@/server/errors";
import { operatorLink } from "@/server/services/safety-team";
import { getRepository } from "@/server/store";

const USAGE = 'Usage: npm run staff:link -- --email "name@school.org" [--make-safety]';

async function main() {
  const { values } = parseArgs({ options: { email: { type: "string" }, "make-safety": { type: "boolean" } } });
  const { email } = values;
  if (!email) throw new HttpError(400, USAGE);
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  if (!process.env.DATABASE_URL) throw new HttpError(400, "DATABASE_URL is not set, so there is no account to look up.");

  const link = await getRepository().transaction((db) => operatorLink(db, { email, makeSafety: values["make-safety"] }));
  console.log(`${link.purpose === "invite" ? "Invite" : "Password reset"} link for ${link.name} (${link.email}, ${link.schoolId}).`);
  console.log(`Confirm who is asking, then give it to them directly. It works once, until ${link.expiresAt}:`);
  console.log(new URL(link.url, process.env.APP_URL || "http://localhost:3000").toString());
}

main()
  .catch((error: unknown) => {
    // Database errors can include connection details, so only our own messages are printed in full.
    console.error(error instanceof HttpError ? error.message : `Failed: ${error instanceof Error ? error.name : "unknown error"}. No link was created.`);
    process.exitCode = 1;
  })
  .finally(closeDb);
