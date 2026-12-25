/** Exact answer parsing and scoring. No floating point: fractions are compared by cross multiplication. */
import type { ResponseType } from "../enums";

export interface Rational { n: bigint; d: bigint }

const INTEGER = /^-?\d{1,18}$/;
const FRACTION = /^(-?\d{1,18})\s*\/\s*(\d{1,18})$/;

/** Accepts "7" and "3/4". Returns null for anything else, including a zero denominator. */
export function parseRational(input: string): Rational | null {
  const text = input.trim();
  if (INTEGER.test(text)) return { n: BigInt(text), d: BigInt(1) };
  const match = FRACTION.exec(text);
  if (!match) return null;
  const d = BigInt(match[2]);
  if (d === BigInt(0)) return null;
  return { n: BigInt(match[1]), d };
}

export const equalRationals = (a: Rational, b: Rational) => a.n * b.d === b.n * a.d;

export function isWellFormed(responseType: ResponseType, answer: string, choiceIds: string[] = []): boolean {
  if (responseType === "multiple_choice") return choiceIds.includes(answer);
  if (responseType === "whole_number") return /^\d{1,18}$/.test(answer.trim());
  return parseRational(answer) !== null;
}

export function isCorrect(item: { responseType: ResponseType; answer: string }, answer: string): boolean {
  if (item.responseType === "multiple_choice") return item.answer === answer;
  if (item.responseType === "whole_number" && !/^\d{1,18}$/.test(answer.trim())) return false;
  const given = parseRational(answer);
  const expected = parseRational(item.answer);
  return given !== null && expected !== null && equalRationals(given, expected);
}

/** Looks up a misconception rule. Equivalent fractions share one rule. */
export function misconceptionFor(item: { responseType: ResponseType; answer: string; misconceptions?: Record<string, string> }, answer: string): string | null {
  const rules = item.misconceptions;
  if (!rules || isCorrect(item, answer)) return null;
  if (rules[answer.trim()]) return rules[answer.trim()];
  if (item.responseType === "multiple_choice") return null;
  const given = parseRational(answer);
  if (!given) return null;
  for (const [wrong, code] of Object.entries(rules)) {
    const candidate = parseRational(wrong);
    if (candidate && equalRationals(given, candidate)) return code;
  }
  return null;
}
