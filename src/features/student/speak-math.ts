/** Spoken forms for math notation, so a screen reader says "three fourths" and not "3 slash 4". */
const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const ORDINAL: Record<string, string> = { one: "first", two: "second", three: "third", five: "fifth", eight: "eighth", nine: "ninth", twelve: "twelfth" };

const cardinal = (n: number): string => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? `-${ONES[n % 10]}` : ""}`);

function ordinal(n: number): string {
  if (n === 100) return "hundredth";
  const word = cardinal(n);
  const last = word.split("-").at(-1)!;
  const changed = ORDINAL[last] ?? (last.endsWith("y") ? `${last.slice(0, -1)}ieth` : `${last}th`);
  return word.slice(0, word.length - last.length) + changed;
}

/** Fractions with a denominator from 2 to 100 use words; anything else is read as "a over b". */
export function speakFraction(top: string, bottom: string): string {
  const n = Number(top);
  const d = Number(bottom);
  if (!Number.isInteger(n) || !Number.isInteger(d) || n < 1 || d < 2 || d > 100) return `${top} over ${bottom}`;
  const part = d === 2 ? (n === 1 ? "half" : "halves") : `${ordinal(d)}${n === 1 ? "" : "s"}`;
  return `${n < 100 ? cardinal(n) : top} ${part}`;
}

export type MathPart = { kind: "text"; text: string } | { kind: "fraction"; top: string; bottom: string; spoken: string } | { kind: "ratio"; text: string; spoken: string };

const NOTATION = /(?<![\d/.:])(\d+\/\d+|\d+(?: ?: ?\d+)+)(?![\d/:]|\.\d)/;

/** Splits a sentence into plain text, fractions and ratios such as 3:5. */
export function mathParts(text: string): MathPart[] {
  const parts = text.split(NOTATION);
  return parts.flatMap((part, i): MathPart[] => {
    if (i % 2 === 0) return part ? [{ kind: "text", text: part }] : [];
    if (part.includes(":")) return [{ kind: "ratio", text: part, spoken: part.split(":").map((p) => p.trim()).join(" to ") }];
    const [top, bottom] = part.split("/");
    // "2 3/4" is a mixed number: "2 and three fourths".
    const mixed = /(^|[^\d/:.])\d+\s$/.test(parts[i - 1]);
    return [{ kind: "fraction", top, bottom, spoken: `${mixed ? "and " : ""}${speakFraction(top, bottom)}` }];
  });
}

/** Plain-text version for labels and announcements. */
export const speakMath = (text: string) => mathParts(text).map((p) => (p.kind === "text" ? p.text : p.spoken)).join("");

/** Scores are stored as "4/5" and read as "4 of 5", never as a fraction. */
export const scoreText = (score: string) => score.replace("/", " of ");
