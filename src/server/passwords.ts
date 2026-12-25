/** Hashing and rules for staff passwords and student PINs. */
import { randomBytes, randomInt, scrypt, timingSafeEqual } from "node:crypto";
import { HttpError } from "./errors";

interface Cost { N: number; r: number; p: number }
/** Costs are stored in each hash, so they can be raised later without breaking old ones. */
const COST = {
  password: { N: 2 ** 15, r: 8, p: 3 },
  /** A 6-digit PIN is protected by lockout, not by hash cost, and a whole class is hashed at once. */
  pin: { N: 2 ** 14, r: 8, p: 1 },
} satisfies Record<string, Cost>;
export type SecretKind = keyof typeof COST;

const derive = (secret: string, salt: Buffer, { N, r, p }: Cost) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(secret.normalize("NFKC"), salt, 32, { N, r, p, maxmem: 256 * N * r }, (error, key) => (error ? reject(error) : resolve(key))));

const encode = ({ N, r, p }: Cost, salt: Buffer, key: Buffer) => ["scrypt", N, r, p, salt.toString("base64url"), key.toString("base64url")].join("$");

export async function hashSecret(secret: string, kind: SecretKind): Promise<string> {
  const salt = randomBytes(16);
  return encode(COST[kind], salt, await derive(secret, salt, COST[kind]));
}

/** Matches no secret, but takes as long to check as a real hash. Used when the account does not exist. */
export const dummyHash = (kind: SecretKind) => encode(COST[kind], Buffer.alloc(16), Buffer.alloc(32));

export async function verifySecret(secret: string, stored: string): Promise<boolean> {
  const [scheme, N, r, p, salt, key] = stored.split("$");
  if (scheme !== "scrypt" || !key) return false;
  const expected = Buffer.from(key, "base64url");
  const actual = await derive(secret, Buffer.from(salt, "base64url"), { N: Number(N), r: Number(r), p: Number(p) });
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export const MIN_PASSWORD = 12;
const COMMON = [
  "password", "passw0rd", "p@ssword", "p@ssw0rd", "letmein", "welcome", "iloveyou", "changeme", "administrator", "admin", "teacher", "school",
  "keystone", "sunshine", "princess", "football", "baseball", "dragon", "monkey", "superman", "trustno1", "secret", "login", "master", "qwerty",
  "1q2w3e4r5t6y", "1qaz2wsx3edc", "correcthorsebatterystaple",
];
const RUNS = ["01234567890123456789", "98765432109876543210", "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm"];

/** Throws with a plain reason when a new password is too short or easy to guess. */
export function checkPassword(password: string, person: { name: string; email: string | null }) {
  if (password.length < MIN_PASSWORD) throw new HttpError(400, `Use at least ${MIN_PASSWORD} characters.`);
  if (password.length > 200) throw new HttpError(400, "Use 200 characters or fewer.");
  const own = [person.email?.split("@")[0], ...person.name.split(/\s+/)].map((word) => word?.toLowerCase() ?? "").filter((word) => word.length > 2);
  // What is left after removing well-known words, the person's own name, years and simple runs must still be hard to guess.
  let rest = password.toLowerCase().replace(/\s/g, "");
  for (const word of [...COMMON, ...own].sort((a, b) => b.length - a.length)) rest = rest.replaceAll(word, "");
  for (const run of RUNS) {
    for (let size = run.length; size >= 4; size--) for (let at = 0; at + size <= run.length; at++) rest = rest.replaceAll(run.slice(at, at + size), "");
  }
  rest = rest.replace(/(19|20)\d\d/g, "");
  if (new Set(rest).size < 5) throw new HttpError(400, "That password is too easy to guess. Try three or four unrelated words.");
}

export function newPin(): string {
  for (;;) {
    const pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
    if (new Set(pin).size > 2 && !RUNS.some((run) => run.includes(pin))) return pin;
  }
}
