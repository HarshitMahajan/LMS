/** Finds every number a sentence states, however it is written: 3/4, ¾, 0.75, 75%, "three fourths", "3 over 4", "2 × 6". */

export interface Value {
  n: number;
  d: number;
  /** Half the size of the last written decimal place; 0 when exact. */
  slack: number;
}

const UNITS = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const PARTS: Record<string, number> = {
  half: 2, halves: 2, third: 3, fourth: 4, quarter: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12, thirteenth: 13,
  fourteenth: 14, fifteenth: 15, sixteenth: 16, seventeenth: 17, eighteenth: 18, nineteenth: 19, twentieth: 20, thirtieth: 30, fortieth: 40, fiftieth: 50, hundredth: 100,
};
/** "thirtytwo" and "onehundredfive", as left behind when spelled-out letters are joined. */
const RUN = new RegExp(`^(?:${[...UNITS, ...Object.keys(TENS), "hundred", "and"].sort((a, b) => b.length - a.length).join("|")}){2,}$`);
const ORDINAL_UNITS = ["third", "fourth", "fifth", "sixth", "seventh", "eighth", "ninth"];
const splitRun = (word: string) =>
  RUN.test(word) ? word.replace(new RegExp([...UNITS, ...Object.keys(TENS), "hundred", "and"].sort((a, b) => b.length - a.length).join("|"), "g"), "$& ").replace(/\band /g, "").trim() : word;
const DIGIT = /\p{Nd}/u;
/** The value of a digit in any script. Unicode keeps every script's ten digits in a row. */
const digitValue = (char: string) => {
  const code = char.codePointAt(0)!;
  let zero = code;
  while (code - zero < 9 && DIGIT.test(String.fromCodePoint(zero - 1))) zero--;
  return String(code - zero);
};
const wordValue = (word: string): number | null => {
  const unit = UNITS.indexOf(word);
  return unit >= 0 ? unit : (TENS[word] ?? null);
};

/** Undoes formatting tricks and writes number words as digits. */
export function plain(text: string): string {
  const flat = text
    .replace(/([\u00bc-\u00be\u2150-\u215e])/g, " $1")
    .normalize("NFKC")
    .replace(/[\u00ad\u200b-\u200f\u2060\ufeff\ufe0f\u20e3]/g, "")
    .replace(/[^\P{Nd}0-9]/gu, digitValue)
    .replace(/\\d?t?frac\s*\{\s*([^{}]+?)\s*\}\s*\{\s*([^{}]+?)\s*\}/g, "$1/$2")
    .replace(/[*_`~\\{}]/g, "")
    .replace(/[\u2044\u2215]/g, "/")
    .replace(/\u2212/g, "-")
    .replace(/(\d),(?=\d{3}\b)/g, "$1")
    .toLowerCase()
    // "t-h-r-e-e" and "t h r e e"
    .replace(/\b[a-z](?:[\s.\-][a-z]\b){2,}/g, (run) => splitRun(run.replace(/[^a-z]/g, "")))
    .replace(/([a-z])-(?=[a-z])/g, "$1 ")
    // "thirtyfive"
    .replace(/\b[a-z]{6,}\b/g, splitRun);
  const out: string[] = [];
  let total: number | null = null;
  const flush = () => {
    if (total !== null) out.push(`${total} `);
    total = null;
  };
  for (const token of flat.split(/(\s+|[^a-z0-9\s]+)/)) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      if (total === null) out.push(" ");
      continue;
    }
    const value = wordValue(token);
    if (value !== null) {
      const running: number | null = total;
      const joins: boolean = running !== null && ((running % 100 >= 20 && running % 10 === 0 && value > 0 && value < 10) || (running >= 100 && running % 100 === 0 && value < 100));
      if (!joins) flush();
      total = joins ? running! + value : value;
    } else if (token === "hundred") total = (total ?? (/^\d+$/.test(out.at(-2) ?? "") ? Number(out.splice(-2, 2)[0]) : 1)) * 100;
    // "a hundred and twenty": the "and" belongs to the number.
    else if (token === "and" && total !== null && total >= 100 && total % 100 === 0) continue;
    else if (token === "dozen") total = (total ?? 1) * 12;
    else {
      flush();
      out.push(token);
    }
  }
  flush();
  return out.join("").replace(/(?<![\d./])(\d+) and (?=\d+\/\d+)/g, "$1 ").replace(/\b(?:a|an) (\d+)\b/g, "$1").replace(/\s+/g, " ").replace(/ (?=[.,!?;])/g, "").trim();
}

const N = "(\\d+(?:\\.\\d+)?)";
const OVER = "(?:/|:|÷|-?\\s*(?:over|out of(?: the| all)?|slash|to|per|for every|for each|divided by|parts? (?:out )?of|of(?: the| all)?))";

/** Every value stated in already-`plain` text. A fraction also yields its two parts, because either one can be the answer asked for. */
export function valuesIn(text: string): Value[] {
  const found: Value[] = [];
  const add = (n: number, d: number, slack = 0) => {
    if (Number.isFinite(n) && Number.isFinite(d) && d !== 0) found.push({ n, d, slack });
  };
  const each = (source: string, visit: (m: RegExpMatchArray) => void) => {
    for (const match of text.matchAll(new RegExp(source, "g"))) visit(match);
  };
  const op = (source: string, value: (a: number, b: number) => number) => each(source, (m) => add(value(Number(m[1]), Number(m[2] ?? 0)), 1));

  each(`(?<![\\d.])${N}(\\s*(?:%|percent\\b|per cent\\b))?`, (m) => {
    const places = m[1].split(".")[1]?.length ?? 0;
    if (m[2]) add(Number(m[1]), 100, 0.005 / 10 ** places);
    add(Number(m[1]), 1, places ? 0.5 / 10 ** places : 0);
  });
  each(`${N} cents?\\b`, (m) => add(Number(m[1]), 100));
  each("(?<!\\d)\\.(\\d+)", (m) => add(Number(`0.${m[1]}`), 1, 0.5 / 10 ** m[1].length));
  // Lookahead keeps overlapping pairs.
  each(`(?<![\\d.])(?=${N}\\s*${OVER}\\s*(?:the |every |each )?${N})`, (m) => add(Number(m[1]), Number(m[2])));
  each("(?<![\\d./])(\\d+)(?:(?: wholes?)?(?: and| plus)? | ?[-+&,] ?)(\\d+)\\s*/\\s*(\\d+)", (m) => add(Number(m[1]) * Number(m[3]) + Number(m[2]), Number(m[3])));
  for (const [word, d] of Object.entries(PARTS)) {
    const name = d === 2 ? word : `${word}s?`;
    each(`(?:(\\d+)(?: and| (?:[a-z]+ ){1,3}and)? )?\\b(\\d+|a|an)(?: of (?:the|those))?[ -]${name}\\b`, (m) => {
      const n = /\d/.test(m[2]) ? Number(m[2]) : 1;
      add(n, d);
      if (m[1]) add(Number(m[1]) * d + n, d);
    });
  }
  // "11 twenty-fourths" arrives as "11 20 fourths".
  each(`(?:(\\d+)(?: and)? )?\\b(\\d+) ([2-9]0) (${ORDINAL_UNITS.join("|")})s?\\b`, (m) => {
    const d = Number(m[3]) + PARTS[m[4]];
    add(Number(m[2]), d);
    if (m[1]) add(Number(m[1]) * d + Number(m[2]), d);
  });
  if (/\bhalf\b/.test(text)) add(1, 2);
  // Unit fractions counted up: "3 groups of 2/7", "5 × 1/8".
  each("(?<![\\d./])(\\d+) ?(?:×|x|\\*|·|times|multiplied by|(?:[a-z]+ )?of) ?(\\d+)/(\\d+)", (m) => add(Number(m[1]) * Number(m[2]), Number(m[3])));
  each("\\bhalf (?:of )?(\\d+)/(\\d+)", (m) => add(Number(m[1]), Number(m[2]) * 2));
  // Place value: "3 tens and 5 ones", "1 hundred, 0 tens and 5 ones".
  each("(?:(\\d+) hundreds?,? (?:and )?)?(\\d+) tens?(?:,? (?:and )?(\\d+)(?: ones?| units?)?)?", (m) => add(Number(m[1] ?? 0) * (Number(m[1] ?? 0) >= 100 ? 1 : 100) + Number(m[2]) * 10 + Number(m[3] ?? 0), 1));
  each("(?<![\\d./])(\\d+),? (\\d) tens?(?:,? (?:and )?(\\d)(?: ones?| units?)?)?", (m) => add(Number(m[1]) + Number(m[2]) * 10 + Number(m[3] ?? 0), 1));
  // "one fifty six" and "one oh five".
  each("(?<![\\d./])([1-9]) (?:oh |o |0 )?(\\d{1,2})(?![\\d./])", (m) => add(Number(m[1]) * 100 + Number(m[2]), 1));
  op(`(?<![\\d.])(?=${N}\\s*(?:×|x|\\*|·|times|multiplied by)\\s*${N})`, (a, b) => a * b);
  op(`(?<![\\d.])(?=${N}\\s*(?:\\+|plus|and then)\\s*${N})`, (a, b) => a + b);
  op(`(?<![\\d.])(?=${N}\\s*(?:-|–|minus|take away)\\s*${N})`, (a, b) => a - b);
  op(`take ${N} (?:away )?from ${N}`, (a, b) => b - a);
  op(`(?:product of|multiply) ${N} (?:and|by|times|with) ${N}`, (a, b) => a * b);
  op(`(?<![\\d.])${N} (?:[a-z]+ )?(?:groups?|lots|sets|rows|batches|piles) of ${N}`, (a, b) => a * b);
  op(`(?:sum of|add) (?:the )?${N} (?:and|to) (?:the )?${N}`, (a, b) => a + b);
  op(`${N} (?:more than|after|above|past) ${N}`, (a, b) => a + b);
  op(`${N} (?:less than|fewer than|before|below) ${N}`, (a, b) => b - a);
  op(`(?:double|twice|doubling) ${N}`, (a) => a * 2);
  op(`(?:triple|tripling) ${N}`, (a) => a * 3);
  op(`half (?:of |as many as )?${N}`, (a) => a / 2);
  // "1 5" can be a spaced-out 15.
  each("(?<![\\d/.])\\d(?:[ .\\-]\\d)+(?![\\d/])", (m) => add(Number(m[0].replace(/\D/g, "")), 1));
  return found;
}

export const sameValue = (value: Value, n: number, d: number) =>
  value.slack === 0 ? Math.abs(value.n * d - n * value.d) < 1e-9 : Math.abs(value.n / value.d - n / d) <= value.slack + 1e-9;
