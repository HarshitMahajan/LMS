import { buildItems, choice, lcm, wrong, type Draft } from "./build";
import { exampleFor } from "./frac-represent";

type F = [number, number];
const text = ([n, d]: F) => `${n}/${d}`;
const value = ([n, d]: F) => n / d;
const rewrite = (p: F, q: F) => {
  const l = lcm(p[1], q[1]);
  return `${text(p)} = ${(p[0] * l) / p[1]}/${l} and ${text(q)} = ${(q[0] * l) / q[1]}/${l}.`;
};
const hints = (p: F, q: F) => [
  `Find a number that both ${p[1]} and ${q[1]} divide into.`,
  "Rewrite both fractions with that denominator, then compare the numerators.",
];
/* Several examples per template, so the one shown never carries the answer or the question's own fractions. */
const COMPARE = [
  "To compare 5/11 and 4/9, rewrite them as 45/99 and 44/99. Forty-five is more than 44, so 5/11 is greater.",
  "To compare 1/4 and 3/10, rewrite them as 5/20 and 6/20. Six twentieths is more, so 3/10 is greater.",
  "To compare 4/7 and 3/5, rewrite them as 20/35 and 21/35. Twenty-one is more than 20, so 3/5 is greater.",
  "To compare 1/6 and 2/11, rewrite them as 11/66 and 12/66. Twelve is more than 11, so 2/11 is greater.",
];
const RENAME = [
  "Rewriting 5/9 with the denominator 90 multiplies both parts by 10, giving 50/90.",
  "Rewriting 2/11 with the denominator 77 multiplies both parts by 7, giving 14/77.",
  "Rewriting 1/7 with the denominator 56 multiplies both parts by 8, giving 8/56.",
];
const GREATEST = [
  "Among 4/9, 7/10 and 3/11, only 7/10 is more than one half, so it is the greatest.",
  "Among 1/6, 8/13 and 5/11, only 8/13 is more than one half, so it is the greatest.",
];

function greater(p: F, q: F, at: number): Draft {
  const [hi, lo] = value(p) > value(q) ? [p, q] : [q, p];
  const prompt = `Which is greater: ${text(p)} or ${text(q)}?`;
  return {
    family: `gt-${p.join("-")}-${q.join("-")}`,
    ...choice(at, [{ label: text(hi) }, { label: text(lo), code: "compared-parts" }, { label: "They are equal", code: "compared-gap" }]),
    prompt,
    explanation: `${rewrite(p, q)} ${text(hi)} is greater.`,
    hints: hints(p, q), alternateExample: exampleFor(prompt, text(hi), COMPARE),
  };
}
function symbol(p: F, q: F): Draft {
  const right = value(p) < value(q) ? "<" : value(p) > value(q) ? ">" : "=";
  const order = ["<", ">", "="];
  const prompt = `Choose the symbol that makes this true: ${text(p)} __ ${text(q)}`;
  return {
    family: `sym-${p.join("-")}-${q.join("-")}`, responseType: "multiple_choice",
    choices: [{ id: "a", label: "<" }, { id: "b", label: ">" }, { id: "c", label: "=" }],
    answer: ["a", "b", "c"][order.indexOf(right)],
    misconceptions: Object.fromEntries(["a", "b", "c"].filter((_, i) => order[i] !== right).map((id) => [id, "compared-parts"])),
    prompt,
    explanation: `${rewrite(p, q)} So ${text(p)} ${right} ${text(q)}.`,
    hints: hints(p, q), alternateExample: exampleFor(prompt, right, COMPARE),
  };
}
function common(p: F, q: F): Draft {
  const l = lcm(p[1], q[1]);
  const n = (p[0] * l) / p[1];
  const prompt = `You are comparing ${text(p)} and ${text(q)} using the denominator ${l}. What is the new numerator for ${text(p)}?`;
  return {
    family: `lcd-${p.join("-")}-${q.join("-")}`, responseType: "whole_number", answer: String(n),
    prompt,
    explanation: `${p[1]} × ${l / p[1]} = ${l}, so the numerator is ${p[0]} × ${l / p[1]} = ${n}.`,
    misconceptions: wrong(n, [[p[0], "kept-numerator"], [p[0] + (l - p[1]), "added-same-amount"]]),
    hints: [`What number multiplies ${p[1]} to make ${l}?`, `Multiply ${p[0]} by that same number.`],
    alternateExample: exampleFor(prompt, String(n), RENAME),
  };
}
function greatest(fractions: [F, F, F], at: number): Draft {
  const sorted = [...fractions].sort((a, b) => value(b) - value(a));
  const prompt = `Which of these fractions is the greatest: ${fractions.map(text).join(", ")}?`;
  const [first, second, third] = sorted;
  const why = value(second) <= 0.5 && value(first) > 0.5
    ? `Only ${text(first)} is more than one half.`
    : `${rewrite(first, second)} ${rewrite(first, third)}`;
  return {
    family: `max-${fractions.map((f) => f.join("-")).join("-")}`,
    ...choice(at, sorted.map((f, i) => ({ label: text(f), ...(i ? { code: "compared-parts" } : {}) }))),
    prompt,
    explanation: `${why} So ${text(first)} is the greatest.`,
    hints: ["Compare each fraction with one half first.", "If more than one is still possible, rewrite those fractions with the same denominator."],
    alternateExample: exampleFor(prompt, text(first), GREATEST),
  };
}
function writeGreater(p: F, q: F): Draft {
  const [hi, lo] = value(p) > value(q) ? [p, q] : [q, p];
  const prompt = `Write the greater of these two fractions: ${text(p)} and ${text(q)}`;
  return {
    family: `write-${p.join("-")}-${q.join("-")}`, responseType: "fraction", answer: text(hi),
    prompt,
    explanation: `${rewrite(p, q)} ${text(hi)} is greater.`,
    misconceptions: wrong(value(hi), [[text(lo), "compared-parts"]]),
    hints: hints(p, q), alternateExample: exampleFor(prompt, text(hi), COMPARE),
  };
}

export const fractionCompareItems = buildItems("frac-compare", 2, {
  practice: [
    greater([2, 3], [3, 5], 0), common([3, 4], [5, 6]), symbol([1, 2], [3, 7]), greatest([[1, 3], [3, 4], [2, 5]], 1),
    writeGreater([5, 8], [7, 12]), greater([4, 9], [1, 2], 2), symbol([2, 6], [3, 9]), common([2, 5], [3, 10]),
  ],
  forms: {
    A: [greater([3, 4], [7, 10], 1), common([5, 8], [2, 3]), symbol([3, 8], [2, 5]), greatest([[5, 6], [3, 8], [4, 9]], 2), writeGreater([4, 5], [7, 9])],
    B: [greater([5, 9], [4, 7], 2), common([2, 7], [1, 3]), symbol([4, 10], [6, 15]), greatest([[2, 9], [3, 5], [1, 4]], 0), writeGreater([3, 11], [1, 3])],
    C: [greater([7, 8], [5, 6], 0), common([3, 5], [2, 3]), symbol([7, 12], [5, 9]), greatest([[3, 7], [5, 12], [2, 3]], 1), writeGreater([9, 10], [8, 9])],
  },
  retention: [greater([5, 7], [2, 3], 1), common([5, 6], [3, 8]), symbol([8, 12], [3, 4])],
  placement: [
    [2, greater([1, 3], [2, 5], 0)], [2, symbol([3, 4], [2, 3])], [2, common([1, 4], [1, 6])],
    [3, greatest([[7, 9], [5, 8], [3, 4]], 1)], [3, writeGreater([11, 15], [7, 10])], [3, symbol([9, 14], [11, 18])],
  ],
  public: [greater([1, 4], [2, 7], 1), common([2, 3], [1, 4]), symbol([5, 10], [4, 8]), greatest([[1, 6], [4, 9], [1, 5]], 2), writeGreater([3, 5], [5, 9])],
});
