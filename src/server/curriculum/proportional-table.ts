import { buildItems, choice, gcd, wrong, type Draft } from "./build";

const rows = (xs: number[], ys: number[]) => xs.map((x, i) => `x = ${x}, y = ${ys[i]}`).join("; ");
const example = "For x = 10, y = 130 and x = 20, y = 260, y ÷ x is 13 both times, so that table is proportional.";

/** y = k·x, broken by adding `offset` to every y when offset is not zero. */
function decide(xs: [number, number, number], k: number, offset: number, at: number): Draft {
  const ys = xs.map((x) => k * x + offset);
  const yes = { label: "Yes, y ÷ x is the same in every row" };
  const no = { label: "No, y ÷ x changes between rows" };
  const pattern = { label: "Yes, because y goes up as x goes up", code: "increasing-means-proportional" };
  return {
    family: `decide-${xs.join("-")}-${k}-${offset}`,
    ...choice(at, offset === 0 ? [yes, { ...no, code: "missed-constant-ratio" }, pattern] : [no, { ...yes, code: "missed-constant-ratio" }, pattern]),
    prompt: `A table lists these rows: ${rows(xs, ys)}. Is y proportional to x?`,
    explanation: offset === 0
      ? `y ÷ x equals ${k} in every row, so the table is proportional.`
      : `y ÷ x is ${ys[0]}/${xs[0]} in the first row but ${ys[1]}/${xs[1]} in the second, so it is not proportional.`,
    hints: ["Divide y by x in each row.", "The table is proportional only if every row gives the same result."], alternateExample: example,
  };
}
/** y = (p/q)·x */
function constant(xs: [number, number, number], p: number, q: number): Draft {
  const g = gcd(p, q);
  const ys = xs.map((x) => (x * p) / q);
  const answer = q / g === 1 ? String(p / g) : `${p / g}/${q / g}`;
  return {
    family: `constant-${xs.join("-")}-${p}-${q}`, responseType: q / g === 1 ? "whole_number" : "fraction", answer,
    prompt: `This table is proportional: ${rows(xs, ys)}. What is the constant of proportionality, y ÷ x?${q / g === 1 ? "" : " Write a fraction."}`,
    explanation: `${ys[0]} ÷ ${xs[0]} = ${answer}, and every row gives the same value.`,
    misconceptions: wrong(p / q, [[`${q}/${p}`, "inverted-rate"], [ys[0] - xs[0], "additive-pattern"]]),
    hints: ["Pick any row and divide its y by its x.", "Check that another row gives the same value."], alternateExample: example,
  };
}
function missing(xs: [number, number], k: number, x: number): Draft {
  const ys = xs.map((v) => v * k);
  return {
    family: `missing-${xs.join("-")}-${k}-${x}`, responseType: "whole_number", answer: String(x * k),
    prompt: `The relationship is proportional: ${rows(xs, ys)}. When x = ${x}, what is y?`,
    explanation: `y ÷ x = ${k}, so y = ${k} × ${x} = ${x * k}.`,
    misconceptions: wrong(x * k, [[ys[1] + (x - xs[1]), "additive-pattern"], [k, "stopped-at-unit-rate"]]),
    hints: ["Find y ÷ x from a complete row.", `Multiply that value by ${x}.`], alternateExample: example,
  };
}
/** `setting` says what the three tables describe, so no two of these items read the same. */
function which(k: number, offset: number, step: number, at: number, setting: string): Draft {
  const xs = [step, step * 2, step * 3];
  const table = (f: (x: number) => number) => rows(xs, xs.map(f));
  return {
    family: `which-${k}-${offset}-${step}`,
    ...choice(at, [
      { label: table((x) => k * x) },
      { label: table((x) => k * x + offset), code: "additive-pattern" },
      { label: table((x) => x * x + 1), code: "increasing-means-proportional" },
    ]),
    prompt: `${setting} Which table shows y proportional to x?`,
    explanation: `Only the table where y ÷ x is always ${k} is proportional.`,
    hints: ["Divide y by x for every row in each table.", "Choose the table where that result never changes."], alternateExample: example,
  };
}

export const proportionalTableItems = buildItems("proportional-table", 3, {
  practice: [
    decide([2, 4, 5], 3, 0, 0), constant([2, 3, 7], 5, 1), decide([1, 3, 6], 2, 4, 1), missing([3, 5], 4, 9),
    constant([4, 8, 12], 3, 4), which(6, 2, 2, 2, "Three shops rent bikes. In each table, x is the number of hours and y is the cost in dollars."), decide([3, 4, 8], 5, 0, 1), missing([2, 7], 8, 11),
  ],
  forms: {
    // Each form has one proportional and one non-proportional table to judge. Form B reverses the order, so the place in the form is no clue.
    A: [
      decide([2, 5, 9], 4, 0, 2), constant([4, 8, 20], 5, 4), missing([4, 6], 6, 11),
      which(3, 5, 1, 0, "Three stores sell ribbon. In each table, x is the number of yards and y is the cost in dollars."), decide([2, 6, 7], 3, 2, 0),
    ],
    B: [
      decide([4, 5, 9], 2, 3, 2), constant([5, 10, 20], 2, 5), missing([5, 8], 9, 12),
      which(7, 1, 3, 1, "Three machines fill jars. In each table, x is the number of minutes and y is the number of jars."), decide([3, 7, 10], 6, 0, 1),
    ],
    C: [
      decide([4, 9, 11], 7, 0, 0), constant([2, 6, 10], 9, 2), missing([3, 9], 12, 7),
      which(4, 6, 4, 2, "Three hoses fill tubs. In each table, x is the number of minutes and y is the number of liters in the tub."), decide([1, 4, 8], 5, 6, 1),
    ],
  },
  retention: [decide([5, 6, 12], 8, 0, 1), constant([6, 12, 18], 5, 6), missing([7, 10], 3, 15)],
  placement: [
    [2, decide([1, 2, 4], 3, 0, 1)], [2, missing([2, 3], 5, 6)], [3, constant([4, 6, 9], 8, 1)],
    [3, decide([2, 3, 6], 4, 1, 2)], [4, constant([3, 6, 15], 4, 3)], [4, which(5, 3, 2, 0, "Three printers make posters. In each table, x is the number of hours and y is the number of posters.")],
  ],
  public: [decide([3, 6, 9], 2, 0, 2), constant([2, 5, 6], 11, 1), missing([6, 8], 7, 13), which(2, 7, 5, 1, "Three students save money. In each table, x is the number of weeks and y is the total saved in dollars."), decide([2, 4, 10], 6, 5, 0)],
});
