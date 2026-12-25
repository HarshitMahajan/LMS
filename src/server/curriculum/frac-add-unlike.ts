import { buildItems, choice, lcm, wrong, type Draft, type SkillPack } from "./build";

type F = [n: number, d: number];
type M = [whole: number, n: number, d: number];
const show = ([n, d]: F) => `${n}/${d}`;
const mixedText = ([w, n, d]: M) => `${w} ${n}/${d}`;
const ANY = "Any equivalent fraction counts.";

/** Both numerators once the fractions share their least common denominator. */
function rename([a, b]: F, [c, d]: F) {
  const L = lcm(b, d);
  return { L, p: (a * L) / b, q: (c * L) / d };
}
const renameHints = (x: F, y: F) => [
  `The parts are different sizes. Find a number that both ${x[1]} and ${y[1]} divide into evenly.`,
  `Rewrite ${show(x)} and ${show(y)} so both have the denominator ${lcm(x[1], y[1])}.`,
];
const addHints = (x: F, y: F) => [...renameHints(x, y), "Add the new numerators. The denominator names the size of the parts, so it stays the same."];
const subtractHints = (x: F, y: F) => [...renameHints(x, y), "Subtract the new numerators. The denominator names the size of the parts, so it stays the same."];

function sumRules(x: F, y: F) {
  const { L, p, q } = rename(x, y);
  return wrong((p + q) / L, [
    [`${x[0] + y[0]}/${x[1] + y[1]}`, "combined-tops-and-bottoms"], [`${x[0] + y[0]}/${L}`, "kept-numerator"],
    [`${p + y[0]}/${L}`, "renamed-one-fraction"], [`${x[0] + q}/${L}`, "renamed-one-fraction"],
  ]);
}
function differenceRules(x: F, y: F) {
  const { L, p, q } = rename(x, y);
  return wrong((p - q) / L, [
    [`${Math.abs(x[0] - y[0])}/${Math.abs(x[1] - y[1])}`, "combined-tops-and-bottoms"], [`${Math.abs(x[0] - y[0])}/${L}`, "kept-numerator"],
    [`${p - y[0]}/${L}`, "renamed-one-fraction"], [`${p + q}/${L}`, "used-other-operation"],
  ]);
}
const sumWork = (x: F, y: F) => {
  const { L, p, q } = rename(x, y);
  return `${show(x)} = ${p}/${L} and ${show(y)} = ${q}/${L}. Then ${p}/${L} + ${q}/${L} = ${p + q}/${L}.`;
};
const differenceWork = (x: F, y: F) => {
  const { L, p, q } = rename(x, y);
  return `${show(x)} = ${p}/${L} and ${show(y)} = ${q}/${L}. Then ${p}/${L} − ${q}/${L} = ${p - q}/${L}.`;
};

function add(x: F, y: F): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `add-${x.join("-")}-${y.join("-")}`, responseType: "fraction", answer: `${p + q}/${L}`,
    prompt: `Add: ${show(x)} + ${show(y)}. ${ANY}`,
    explanation: sumWork(x, y), misconceptions: sumRules(x, y), hints: addHints(x, y),
    alternateExample: "For 1/6 + 3/8, use the denominator 24: 4/24 + 9/24 = 13/24.",
  };
}
function subtract(x: F, y: F): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `subtract-${x.join("-")}-${y.join("-")}`, responseType: "fraction", answer: `${p - q}/${L}`,
    prompt: `Subtract: ${show(x)} − ${show(y)}. ${ANY}`,
    explanation: differenceWork(x, y), misconceptions: differenceRules(x, y), hints: subtractHints(x, y),
    alternateExample: "For 3/5 − 1/4, use the denominator 20: 12/20 − 5/20 = 7/20.",
  };
}
function countParts(x: F, y: F): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `count-${x.join("-")}-${y.join("-")}`, responseType: "whole_number", answer: String(p + q),
    prompt: `Find the missing numerator: ${show(x)} + ${show(y)} = ?/${L}`,
    explanation: sumWork(x, y),
    misconceptions: wrong(p + q, [[x[0] + y[0], "kept-numerator"], [p + y[0], "renamed-one-fraction"], [x[0] + q, "renamed-one-fraction"]]),
    hints: [`Rewrite ${show(x)} with the denominator ${L}.`, `Rewrite ${show(y)} with the denominator ${L} too.`, "Now both fractions count parts of the same size, so add the two new numerators."],
    alternateExample: "For 3/4 + 1/7 = ?/28, rewrite as 21/28 + 4/28. The missing numerator is 25.",
  };
}
function rewritePair(x: F, y: F, at: number): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `rewrite-${x.join("-")}-${y.join("-")}`,
    ...choice(at, [
      { label: `${p}/${L} and ${q}/${L}` },
      { label: `${x[0]}/${L} and ${y[0]}/${L}`, code: "kept-numerator" },
      { label: `${p}/${L} and ${y[0]}/${L}`, code: "renamed-one-fraction" },
      { label: `${x[0] + L - x[1]}/${L} and ${y[0] + L - y[1]}/${L}`, code: "added-same-amount" },
    ]),
    prompt: `Before you add ${show(x)} and ${show(y)}, you rewrite them with the same denominator. Which pair names the same two amounts?`,
    explanation: `${x[1]} × ${L / x[1]} = ${L}, so ${show(x)} = ${p}/${L}. ${y[1]} × ${L / y[1]} = ${L}, so ${show(y)} = ${q}/${L}.`,
    hints: [`Start with ${show(x)}. What do you multiply ${x[1]} by to get ${L}?`, `Multiply the numerator ${x[0]} by that same number. Then do the same steps for ${show(y)}.`],
    alternateExample: "To add 1/2 and 2/5, use the denominator 10. The pair is 5/10 and 4/10.",
  };
}
function storyLeft(slug: string, x: F, y: F, story: (x: string, y: string) => string): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `left-${slug}`, responseType: "fraction", answer: `${p - q}/${L}`,
    prompt: `${story(show(x), show(y))} ${ANY}`,
    explanation: `Subtract to find what is left. ${differenceWork(x, y)}`,
    misconceptions: differenceRules(x, y),
    hints: ["Part of the starting amount is gone. Which operation tells how much is left?", ...renameHints(x, y)],
    alternateExample: "A board is 3/5 meter long and 1/4 meter is cut off. 12/20 − 5/20 = 7/20 meter is left.",
  };
}
function storyTotal(slug: string, x: F, y: F, story: (x: string, y: string) => string): Draft {
  const { L, p, q } = rename(x, y);
  return {
    family: `total-${slug}`, responseType: "fraction", answer: `${p + q}/${L}`,
    prompt: `${story(show(x), show(y))} ${ANY}`,
    explanation: `Add to find the total. ${sumWork(x, y)}`,
    misconceptions: sumRules(x, y),
    hints: ["Two amounts are put together. Which operation finds the total?", ...renameHints(x, y)],
    alternateExample: "A cook mixes 1/6 cup of oil with 3/8 cup of vinegar. 4/24 + 9/24 = 13/24 cup in all.",
  };
}
function missing(x: F, total: F): Draft {
  const { L, p, q } = rename(total, x);
  return {
    family: `missing-${x.join("-")}-${total.join("-")}`, responseType: "fraction", answer: `${p - q}/${L}`,
    prompt: `What fraction makes this true? ${show(x)} + ? = ${show(total)}. ${ANY}`,
    explanation: `The missing number is ${show(total)} − ${show(x)}. ${differenceWork(total, x)}`,
    misconceptions: differenceRules(total, x),
    hints: [`${show(total)} is the total and ${show(x)} is one of its two parts. How can you find the other part?`, `Subtract ${show(x)} from ${show(total)}.`, `Use the denominator ${L} for both fractions first.`],
    alternateExample: "In 1/6 + ? = 3/8, the missing number is 3/8 − 1/6 = 9/24 − 4/24 = 5/24.",
  };
}
function mixed(x: M, y: M, at: number): Draft {
  const fx: F = [x[1], x[2]];
  const fy: F = [y[1], y[2]];
  const { L, p, q } = rename(fx, fy);
  const wholes = x[0] + y[0];
  const over = p + q > L;
  const left = over ? p + q - L : p + q;
  return {
    family: `mixed-${x.join("-")}-${y.join("-")}`,
    ...choice(at, [
      { label: mixedText([wholes + (over ? 1 : 0), left, L]) },
      { label: mixedText([wholes, x[1] + y[1], x[2] + y[2]]), code: "combined-tops-and-bottoms" },
      { label: mixedText([wholes, x[1] + y[1], L]), code: "kept-numerator" },
      over ? { label: mixedText([wholes, left, L]), code: "lost-extra-whole" } : { label: `${left}/${L}`, code: "left-out-wholes" },
    ]),
    prompt: `What is ${mixedText(x)} + ${mixedText(y)}?`,
    explanation: `The wholes make ${x[0]} + ${y[0]} = ${wholes}. For the fractions, ${sumWork(fx, fy)} `
      + (over ? `${p + q}/${L} is the same as 1 ${left}/${L}, so the total is ${wholes + 1} ${left}/${L}.` : `The total is ${wholes} ${left}/${L}.`),
    hints: [
      "Add the whole numbers and the fraction parts separately.",
      `For the fraction parts, rewrite ${show(fx)} and ${show(fy)} with the denominator ${L}.`,
      over ? "If the fraction parts add to more than 1, trade a full set of parts for one more whole." : "Put the whole-number total and the fraction total back together.",
    ],
    alternateExample: over ? "1 2/3 + 1 1/2 = 2 + 4/6 + 3/6 = 2 + 7/6 = 3 1/6." : "2 1/6 + 4 3/8 = 6 + 4/24 + 9/24 = 6 13/24.",
  };
}
/** Judge a claim: numerators and denominators were combined, or with `fair` a sum that is right. One half is the greater addend, so the size check is easy to see. */
function tooSmall(name: string, y: F, at: number, fair = false): Draft {
  const x: F = [1, 2];
  const { L, p, q } = rename(x, y);
  const joined: F = [x[0] + y[0], x[1] + y[1]];
  const claim: F = fair ? [p + q, L] : joined;
  return {
    family: `size-check-${y.join("-")}`,
    ...choice(at, [
      { label: fair ? `Yes. ${show(x)} is ${p}/${L} and ${show(y)} is ${q}/${L}, and that makes ${show(claim)}.` : `No. ${show(claim)} is less than ${show(x)}, but the sum must be greater than ${show(x)}.` },
      { label: fair ? `No. You add the numerators and add the denominators, which gives ${show(joined)}.` : "Yes. You add the numerators, and then you add the denominators.", code: "combined-tops-and-bottoms" },
      { label: fair ? `No. The numerators add up to ${joined[0]}, so the sum should be ${joined[0]}/${L}.` : `No. The numerator is right, but the sum should be ${joined[0]}/${L}.`, code: "kept-numerator" },
      { label: "No. Fractions with different denominators cannot be added.", code: "thinks-unlike-cannot-combine" },
    ]),
    prompt: `${name} says ${show(x)} + ${show(y)} = ${show(claim)}. Is ${name} correct?`,
    explanation: fair
      ? `${sumWork(x, y)} The size makes sense too, because ${show(claim)} is greater than ${show(x)}.`
      : `${show(x)} is already more than ${show(claim)}, and adding ${show(y)} makes the total even greater. So ${show(claim)} is too small. ${sumWork(x, y)}`,
    hints: [
      "Before you add, look at the sizes. Which of the two starting fractions is greater?", `Compare ${show(claim)} with that fraction.`, "When you add more to an amount, what should happen to its size?",
      ...(fair ? [`Now check the exact sum by rewriting both fractions with the denominator ${L}.`] : []),
    ],
    alternateExample: "Someone says 3/4 + 1/6 = 4/10. That cannot be right, because 4/10 is less than the 3/4 you started with.",
  };
}
/** Judge written work: numerators left unchanged, or with `fair` work that is right. */
function keptNumerators(name: string, x: F, y: F, at: number, fair = false): Draft {
  const { L, p, q } = rename(x, y);
  const [a, b] = fair ? [p, q] : [x[0], y[0]];
  return {
    family: `error-${x.join("-")}-${y.join("-")}`,
    ...choice(at, [
      { label: fair ? "There is no mistake. Both fractions were rewritten as equal amounts." : "The denominators changed, but the numerators did not change to match." },
      { label: `The denominators should be added, which gives ${x[0] + y[0]}/${x[1] + y[1]}.`, code: "combined-tops-and-bottoms" },
      { label: `${L} does not work as a denominator for both fractions.`, code: "common-denominator-mixup" },
      fair
        ? { label: `The numerators should stay ${x[0]} and ${y[0]}, which gives ${x[0] + y[0]}/${L}.`, code: "kept-numerator" }
        : { label: `The last step should multiply the numerators, which gives ${x[0] * y[0]}/${L}.`, code: "used-other-operation" },
    ]),
    prompt: `${name} adds ${show(x)} + ${show(y)} and writes ${a}/${L} + ${b}/${L} = ${a + b}/${L}. What is the mistake, if there is one?`,
    explanation: fair
      ? `${show(x)} is equal to ${p}/${L} and ${show(y)} is equal to ${q}/${L}. Then ${p} + ${q} = ${p + q}, so ${p + q}/${L} is correct.`
      : `${show(x)} is equal to ${p}/${L}, not ${x[0]}/${L}. ${show(y)} is equal to ${q}/${L}, not ${y[0]}/${L}. The correct sum is ${p + q}/${L}.`,
    hints: [`Check the first step. Is ${a}/${L} the same amount as ${show(x)}?`, `To change ${x[1]} into ${L}, you multiply by ${L / x[1]}. What else has to be multiplied by ${L / x[1]}?`],
    alternateExample: "Writing 1/2 as 1/10 is a mistake, because 1/2 = 5/10. Both parts of the fraction are multiplied by 5.",
  };
}

const items = buildItems("frac-add-unlike", 3, {
  practice: [
    rewritePair([3, 4], [1, 6], 0), add([1, 2], [2, 5]), countParts([2, 3], [1, 8]), keptNumerators("Sam", [1, 3], [2, 7], 1, true),
    subtract([5, 8], [1, 6]),
    storyLeft("trail", [7, 8], [2, 3], (x, y) => `A trail is ${x} mile long. Priya has walked ${y} mile of it. How many miles does she have left to walk?`),
    tooSmall("Theo", [1, 3], 2), mixed([1, 3, 4], [1, 2, 5], 3),
  ],
  forms: {
    A: [
      add([1, 3], [2, 5]), subtract([5, 6], [1, 4]),
      storyLeft("juice", [3, 4], [1, 3], (x, y) => `A jug has ${x} liter of juice in it. Nia pours out ${y} liter. How many liters of juice are left in the jug?`),
      mixed([1, 1, 2], [2, 1, 5], 0), tooSmall("Ana", [1, 5], 1),
    ],
    B: [
      add([1, 2], [3, 7]), subtract([8, 9], [1, 6]),
      storyLeft("ribbon", [4, 5], [1, 2], (x, y) => `A ribbon is ${x} yard long. Marcus cuts off ${y} yard. How many yards of ribbon are left?`),
      mixed([2, 1, 4], [1, 1, 3], 2), tooSmall("Leo", [1, 7], 3),
    ],
    C: [
      add([1, 4], [3, 5]), subtract([7, 10], [1, 4]),
      storyLeft("rice", [2, 3], [1, 5], (x, y) => `A bag has ${x} pound of rice in it. Jada uses ${y} pound. How many pounds of rice are left in the bag?`),
      mixed([3, 1, 2], [1, 1, 3], 3), tooSmall("Mina", [1, 9], 2, true),
    ],
  },
  retention: [
    subtract([7, 8], [5, 12]),
    storyLeft("clay", [5, 6], [2, 5], (x, y) => `An art room has ${x} pound of clay. A student uses ${y} pound to make a bowl. How many pounds of clay are left?`),
    mixed([1, 3, 8], [2, 1, 3], 1),
  ],
  placement: [
    [3, add([1, 6], [1, 4])], [3, rewritePair([2, 3], [1, 7], 1)], [3, subtract([2, 3], [1, 2])],
    [3, storyTotal("walk", [3, 10], [1, 4], (x, y) => `Omar walks ${x} mile to the library. Then he walks ${y} mile to the park. How many miles does he walk in all?`)],
    [4, mixed([1, 2, 3], [2, 4, 5], 0)], [4, missing([1, 3], [7, 8])],
  ],
  public: [
    countParts([1, 2], [4, 9]), subtract([5, 7], [1, 2]),
    storyTotal("snack-mix", [3, 8], [1, 3], (x, y) => `Kim pours ${x} pound of raisins and ${y} pound of nuts into an empty bowl. How many pounds of food are in the bowl?`),
    keptNumerators("Iris", [3, 8], [1, 5], 2), missing([2, 5], [3, 4]),
  ],
});

export const fracAddUnlikePack: SkillPack = {
  skill: {
    id: "frac-add-unlike", order: 7, strand: "fractions", grade: 5, standard: "CCSS 5.NF.A.1", prerequisites: ["frac-add-like", "frac-equivalent"],
    title: "Add and subtract fractions with unlike denominators",
    objective: "Add or subtract fractions with unlike denominators by rewriting them with a common denominator.",
    lesson: {
      intro: "You can only count parts together when the parts are the same size. Thirds and fourths are different sizes, so rewrite them first.",
      workedExample: {
        problem: "What is 2/3 + 1/4?",
        steps: [
          "Both 3 and 4 divide into 12 evenly, so use twelfths.",
          "3 × 4 = 12, so 2/3 = 8/12. 4 × 3 = 12, so 1/4 = 3/12.",
          "Add the numerators: 8 twelfths + 3 twelfths = 11 twelfths.",
          "Check the size. 11/12 is greater than 2/3, so the answer makes sense.",
        ],
        answer: "11/12",
      },
      keyIdea: "Rewrite both fractions with the same denominator. Then add or subtract the numerators and keep the denominator.",
    },
  },
  shortName: "adding and subtracting unlike fractions",
  miniLesson: "Give each pair equal paper strips folded into thirds, fourths and twelfths. Lay 1/3 and 1/4 end to end, ask why the total is not 2/7, then cover the same length with twelfths and count.",
  misconceptionLabels: {
    "combined-tops-and-bottoms": "Added or subtracted the numerators and the denominators separately",
    "renamed-one-fraction": "Rewrote only one of the two fractions",
    "used-other-operation": "Used a different operation than the problem needs",
    "lost-extra-whole": "Left out the extra whole made by the fraction parts",
    "left-out-wholes": "Added the fraction parts but left out the whole numbers",
    "common-denominator-mixup": "Did not recognize a common denominator",
    "thinks-unlike-cannot-combine": "Thinks unlike fractions cannot be added",
  },
  items,
};
