import { buildItems, choice, wrong, type Draft } from "./build";
import { exampleFor } from "./frac-represent";

const hintsScale = (from: number, to: number) => [
  `What number multiplies ${from} to make ${to}?`,
  "Multiply the other part of the fraction by that same number.",
];
/* Several examples per template, so the one shown never carries the answer or the question's own fraction. */
const NUMERATOR = [
  "In 4/9 = ?/90, the denominator 9 is multiplied by 10 to make 90, so the numerator is 4 × 10 = 40.",
  "In 1/9 = ?/27, the denominator 9 is multiplied by 3 to make 27, so the numerator is 1 × 3 = 3.",
  "In 6/11 = ?/22, the denominator 11 is multiplied by 2 to make 22, so the numerator is 6 × 2 = 12.",
];
const DENOMINATOR = [
  "In 2/9 = 20/?, the numerator 2 is multiplied by 10 to make 20, so the denominator is 9 × 10 = 90.",
  "In 4/7 = 8/?, the numerator 4 is multiplied by 2 to make 8, so the denominator is 7 × 2 = 14.",
  "In 2/11 = 14/?, the numerator 2 is multiplied by 7 to make 14, so the denominator is 11 × 7 = 77.",
];
const PAIR = [
  "1/9 and 10/90 are equivalent because both parts of 1/9 were multiplied by 10.",
  "2/11 and 6/33 are equivalent because both parts of 2/11 were multiplied by 3.",
];
const COVER = [
  "1 of 2 equal parts covers the same amount as 5 of 10 equal parts.",
  "3 of 7 equal parts cover the same amount as 30 of 70 equal parts.",
];
const GROUP = [
  "If 3 of 7 pencils are sharpened, then 3/7 of the pencils are sharpened.",
  "If 5 of 11 pencils are sharpened, then 5/11 of the pencils are sharpened.",
];

function numerator(a: number, b: number, k: number): Draft {
  const d = b * k;
  const prompt = `Fill in the missing numerator: ${a}/${b} = ?/${d}`;
  return {
    family: `num-${a}-${b}-${k}`, responseType: "whole_number", answer: String(a * k),
    prompt,
    explanation: `${b} × ${k} = ${d}, so the numerator is ${a} × ${k} = ${a * k}.`,
    misconceptions: wrong(a * k, [[a + (d - b), "added-same-amount"], [a, "copied-part"]]),
    hints: hintsScale(b, d), alternateExample: exampleFor(prompt, String(a * k), NUMERATOR),
  };
}
function denominator(a: number, b: number, k: number): Draft {
  const c = a * k;
  const prompt = `Fill in the missing denominator: ${a}/${b} = ${c}/?`;
  return {
    family: `den-${a}-${b}-${k}`, responseType: "whole_number", answer: String(b * k),
    prompt,
    explanation: `${a} × ${k} = ${c}, so the denominator is ${b} × ${k} = ${b * k}.`,
    misconceptions: wrong(b * k, [[b + (c - a), "added-same-amount"], [b, "copied-part"]]),
    hints: hintsScale(a, c), alternateExample: exampleFor(prompt, String(b * k), DENOMINATOR),
  };
}
function pickEquivalent(a: number, b: number, k: number, at: number): Draft {
  return {
    family: `mc-${a}-${b}-${k}`,
    ...choice(at, [{ label: `${a * k}/${b * k}` }, { label: `${a + k}/${b + k}`, code: "added-same-amount" }, { label: `${a * k}/${b}`, code: "scaled-one-part" }]),
    prompt: `Which fraction is equivalent to ${a}/${b}?`,
    explanation: `Multiplying both ${a} and ${b} by ${k} gives ${a * k}/${b * k}, which names the same amount.`,
    hints: ["An equivalent fraction multiplies the numerator and the denominator by the same number.", `Try multiplying both ${a} and ${b} by one number and compare with the choices.`],
    alternateExample: exampleFor(`${a}/${b}`, `${a}/${b}`, PAIR),
  };
}
function pieces(thing: string, used: string, a: number, b: number, k: number): Draft {
  const d = b * k;
  const prompt = `A ${thing} is cut into ${b} equal parts and ${a} of them ${a === 1 ? "is" : "are"} ${used}. An identical ${thing} is cut into ${d} equal parts. How many of the smaller parts cover the same amount?`;
  return {
    family: `story-${thing.replace(/\s+/g, "-")}-${a}-${b}-${k}`, responseType: "whole_number", answer: String(a * k),
    prompt,
    explanation: `${a}/${b} = ${a * k}/${d}, so ${a * k} parts cover the same amount.`,
    misconceptions: wrong(a * k, [[a, "copied-part"], [a + (d - b), "added-same-amount"]]),
    hints: hintsScale(b, d), alternateExample: exampleFor(prompt, String(a * k), COVER),
  };
}
/** `state` includes its verb, such as "are open" or "have sprouted". */
function partOf(things: string, state: string, n: number, d: number): Draft {
  const prompt = `${n} of the ${d} ${things} ${state}. Write the fraction of the ${things} that ${state}. Any equivalent fraction counts.`;
  return {
    family: `part-${things}-${n}-${d}`, responseType: "fraction", answer: `${n}/${d}`,
    prompt,
    explanation: `The whole group has ${d} and ${n} of them ${state}, so the fraction is ${n}/${d}.`,
    misconceptions: wrong(n / d, [[`${n}/${d - n}`, "part-to-part"], [`${d - n}/${d}`, "wrong-part"]]),
    hints: ["The denominator counts everything in the group.", "The numerator counts only the ones the question asks about."],
    alternateExample: exampleFor(prompt, `${n}/${d}`, GROUP),
  };
}

export const fractionEquivalentItems = buildItems("frac-equivalent", 1, {
  practice: [
    numerator(2, 3, 4), pickEquivalent(3, 4, 2, 1), denominator(1, 5, 3), pieces("granola tray", "eaten", 3, 4, 3),
    numerator(5, 6, 2), partOf("lockers", "are open", 4, 10), denominator(3, 8, 2), pickEquivalent(2, 5, 3, 2),
  ],
  forms: {
    A: [numerator(3, 5, 3), denominator(2, 7, 2), pickEquivalent(1, 6, 4, 0), pieces("poster", "painted", 2, 3, 5), partOf("seeds", "have sprouted", 9, 12)],
    B: [numerator(4, 7, 3), denominator(5, 9, 2), pickEquivalent(3, 7, 2, 1), pieces("garden bed", "planted", 3, 5, 4), partOf("buses", "are early", 6, 14)],
    C: [numerator(5, 8, 3), denominator(3, 10, 3), pickEquivalent(4, 9, 2, 2), pieces("quilt", "stitched", 5, 6, 3), partOf("cups", "are full", 8, 18)],
  },
  retention: [numerator(7, 9, 3), denominator(4, 5, 4), pickEquivalent(5, 7, 3, 1)],
  placement: [
    [1, numerator(1, 2, 3)], [1, pickEquivalent(2, 3, 2, 1)], [1, denominator(1, 3, 4)],
    [2, pieces("mural wall", "tiled", 4, 7, 3)], [2, numerator(5, 12, 3)], [2, denominator(4, 11, 3)],
  ],
  public: [numerator(3, 4, 5), pickEquivalent(1, 3, 3, 2), denominator(2, 9, 4), pieces("sandwich", "eaten", 1, 4, 2), partOf("tiles", "are blue", 5, 15)],
});
