/** Shared by the db-* scripts: which database to use, and errors that never reveal how to reach it. */
import { existsSync } from "node:fs";
import { connect } from "@/db/client";

/** `--test` picks TEST_DATABASE_URL. Migrations need a direct connection; a transaction pooler breaks them. */
export function open(max = 1) {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const test = process.argv.includes("--test");
  const url = test ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL;
  if (!url) throw new Error(`${test ? "TEST_DATABASE_URL" : "DATABASE_URL_DIRECT or DATABASE_URL"} is not set. See .env.example.`);
  return { ...connect(url, max), url, target: test ? "test database" : "main database" };
}

export function fail(error: unknown) {
  let text = "";
  for (let e = error as (Error & { cause?: unknown }) | undefined, depth = 0; e && depth < 3; e = e.cause as typeof e, depth++) text += `${depth ? "\n  " : ""}${e.message}`;
  const secrets = [process.env.DATABASE_URL, process.env.DATABASE_URL_DIRECT, process.env.TEST_DATABASE_URL].flatMap((url) => {
    if (!url || !URL.canParse(url)) return url ? [url] : [];
    const { hostname, username, password } = new URL(url);
    return [url, hostname, password, decodeURIComponent(password), username];
  });
  for (const secret of secrets) if (secret) text = text.replaceAll(secret, "[hidden]");
  console.error(text || "Failed.");
  process.exitCode = 1;
}
