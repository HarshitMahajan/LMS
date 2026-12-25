import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

/*
 * Groups of a fraction (4 × 3/5) is grade 4, 4.NF.B.4. A fraction of an amount (3/8 of 32) is grade 5, 5.NF.B.4a.
 * The skill teaches both, so it cites the later standard, which builds on the earlier one.
 */

type F = [n: number, d: number];
const show = ([n, d]: F) => `${n}/${d}`;
const ANY = "Write one fraction, not a mixed number. Any equivalent fraction counts.";

const productRules = (n: number, [a, b]: F) => wrong((n * a) / b, [
  [`${n * a}/${n * b}`, "multiplied-both-parts"], [`${a}/${n * b}`, "multiplied-denominator"], [`${n + a}/${b}`, "added-not-multiplied"],
]);

function product(n: number, f: F): Draft {
  const [a, b] = f;
  return {
    family: `product-${n}-${a}-${b}`, responseType: "fraction", answer: `${n * a}/${b}`,
    prompt: `Multiply: ${n} × ${show(f)}. ${ANY}`,
    explanation: `${n} × ${show(f)} means ${n} groups of ${show(f)}. The parts are all the same size, so multiply to count them: ${n} × ${a} = ${n * a}. The product is ${n * a}/${b}.`,
    misconceptions: productRules(n, f),
    hints: [`Think of ${n} × ${show(f)} as ${n} equal groups with ${show(f)} in each group.`, `Each group has ${a} parts. Count the parts in all ${n} groups. The size of the parts does not change.`],
    alternateExample: "2 × 4/11 means 2 groups of 4 elevenths. That is 8 elevenths, or 8/11.",
  };
}
function eachStory(slug: string, n: number, f: F, story: (n: number, f: string) => string): Draft {
  const [a, b] = f;
  return {
    family: `each-${slug}`, responseType: "fraction", answer: `${n * a}/${b}`,
    prompt: `${story(n, show(f))} ${ANY}`,
    explanation: `There are ${n} equal amounts of ${show(f)}, so multiply. ${n} × ${show(f)} = ${n * a}/${b}.`,
    misconceptions: productRules(n, f),
    hints: [`The same amount, ${show(f)}, repeats. How many times?`, `Write it as ${n} × ${show(f)}. Which number in the fraction counts the parts?`],
    alternateExample: "One bird feeder holds 4/11 pound of seed. Two feeders hold 2 × 4/11 = 8/11 pound.",
  };
}
function unitForm(n: number, f: F, at: number): Draft {
  const [a, b] = f;
  return {
    family: `unit-${n}-${a}-${b}`,
    ...choice(at, [
      { label: `${n * a} × 1/${b}` }, { label: `${n + a} × 1/${b}`, code: "added-not-multiplied" },
      { label: `${n * a} × 1/${n * b}`, code: "multiplied-both-parts" }, { label: `${n} × 1/${b}`, code: "dropped-numerator" },
    ]),
    prompt: `Which expression has the same value as ${n} × ${show(f)}?`,
    explanation: `${show(f)} is ${a} parts, and each part is 1/${b}. ${n} groups of ${a} parts make ${n * a} parts, so the value is ${n * a} × 1/${b}.`,
    hints: [`How many parts of size 1/${b} are in ${show(f)}?`, `Now picture ${n} groups like that. Find how many parts of size 1/${b} there are altogether.`],
    alternateExample: "2 × 4/11 is 2 groups of 4 elevenths, so it has the same value as 8 × 1/11.",
  };
}

const partRules = ([a, b]: F, total: number) => wrong((total / b) * a, [
  [total / b, "stopped-at-one-part"], [total - (total / b) * a, "found-the-other-part"], [total / a, "divided-by-numerator"],
]);
const partHints = ([a, b]: F, total: number) => [
  `The denominator ${b} tells you to split ${total} into ${b} equal groups. How many are in one group?`,
  `The numerator ${a} tells you to take ${a} of those groups. How many is that altogether?`,
];
const partWork = ([a, b]: F, total: number) => `${total} ÷ ${b} = ${total / b}, so 1/${b} of ${total} is ${total / b}. Then ${a} × ${total / b} = ${a * (total / b)}.`;

function partOf(f: F, total: number): Draft {
  return {
    family: `part-${f.join("-")}-${total}`, responseType: "whole_number", answer: String((total / f[1]) * f[0]),
    prompt: `What is ${show(f)} of ${total}?`,
    explanation: partWork(f, total), misconceptions: partRules(f, total), hints: partHints(f, total),
    alternateExample: "To find 2/7 of 14, split 14 into 7 groups of 2. Two groups make 4.",
  };
}
function partStory(slug: string, f: F, total: number, story: (f: string, total: number) => string): Draft {
  return {
    family: `share-${slug}`, responseType: "whole_number", answer: String((total / f[1]) * f[0]),
    prompt: story(show(f), total),
    explanation: `Find ${show(f)} of ${total}. ${partWork(f, total)}`, misconceptions: partRules(f, total), hints: partHints(f, total),
    alternateExample: "If 2/7 of 14 marbles are green, split 14 into 7 groups of 2. Two groups make 4 green marbles.",
  };
}
function leftover(slug: string, f: F, total: number, story: (f: string, total: number) => string): Draft {
  const used = (total / f[1]) * f[0];
  return {
    family: `left-${slug}`, responseType: "whole_number", answer: String(total - used),
    prompt: story(show(f), total),
    explanation: `${partWork(f, total)} So ${used} are used, and ${total} − ${used} = ${total - used} are left.`,
    misconceptions: wrong(total - used, [[used, "found-the-other-part"], [total / f[1], "stopped-at-one-part"]]),
    hints: ["This takes two steps. First find how many are used. Then find how many are left.", `To find how many are used, split ${total} into ${f[1]} equal groups and take ${f[0]} of them.`],
    alternateExample: "If 2/7 of 28 stickers are used, that is 8 stickers. 28 − 8 = 20 stickers are left.",
  };
}
function between(n: number, f: F, at: number): Draft {
  const [a, b] = f;
  const low = Math.floor((n * a) / b);
  const label = (k: number) => `Between ${k} and ${k + 1}`;
  return {
    family: `between-${n}-${a}-${b}`,
    ...choice(at, [
      { label: label(low) }, { label: label(0), code: "multiplied-both-parts" },
      { label: label(n), code: "added-not-multiplied" }, { label: label(n * a), code: "ignored-denominator" },
    ]),
    prompt: `Where is ${n} × ${show(f)} on a number line?`,
    explanation: `${n} × ${show(f)} = ${n * a}/${b}. ${low} is ${low * b}/${b} and ${low + 1} is ${(low + 1) * b}/${b}, so ${n * a}/${b} is between ${low} and ${low + 1}.`,
    hints: [`Multiply first. How many parts of size 1/${b} are in ${n} × ${show(f)}?`, `It takes ${b} of those parts to make 1 whole. How many wholes can you make, and are any parts left over?`],
    alternateExample: "10 × 6/7 = 60/7. Since 56/7 is 8 and 63/7 is 9, 60/7 is between 8 and 9.",
  };
}
/** Judge written work: both parts multiplied, or with `fair` work that is right. */
function multipliedBoth(name: string, n: number, f: F, at: number, fair = false): Draft {
  const [a, b] = f;
  return {
    family: `error-${n}-${a}-${b}`,
    ...choice(at, [
      { label: fair ? `There is no mistake. Only the number of parts changes.` : `The ${n} should multiply only the ${a}. The size of the parts does not change.` },
      { label: fair ? `The ${n} should multiply the ${b} too, which gives ${n * a}/${n * b}.` : "There is no mistake. The whole number multiplies both parts of the fraction.", code: "multiplied-both-parts" },
      { label: `The ${n} should be added to the ${a}, which gives ${n + a}/${b}.`, code: "added-not-multiplied" },
      { label: `The ${n} should multiply only the ${b}, which gives ${a}/${n * b}.`, code: "multiplied-denominator" },
    ]),
    prompt: `${name} writes ${n} × ${show(f)} = ${n * a}/${fair ? b : n * b}. What is the mistake, if there is one?`,
    explanation: fair
      ? `${n} groups of ${a} parts make ${n * a} parts. Each part is still 1/${b}, so ${n * a}/${b} is correct.`
      : `${n * a}/${n * b} is equal to ${show(f)}, which is only one group. ${n} groups of ${show(f)} make ${n * a}/${b}.`,
    hints: [
      fair ? `How many parts of size 1/${b} are in one group of ${show(f)}?` : `Is ${n * a}/${n * b} bigger than ${show(f)}, or is it the same amount?`,
      `Picture ${n} groups of ${show(f)}. Which changes, the number of parts or the size of each part?`,
    ],
    alternateExample: "2 × 4/11 is not 8/22, because 8/22 is equal to 4/11. Two groups of 4/11 make 8/11.",
  };
}
function nextStep(name: string, f: F, total: number, at: number): Draft {
  const [a, b] = f;
  const one = total / b;
  return {
    family: `next-${a}-${b}-${total}`,
    ...choice(at, [
      { label: `Multiply ${one} by ${a}.` }, { label: `Nothing. ${one} is the answer.`, code: "stopped-at-one-part" },
      { label: `Divide ${one} by ${a}.`, code: "divided-by-numerator" }, { label: `Subtract ${one} from ${total}.`, code: "found-the-other-part" },
    ]),
    prompt: `${name} wants to find ${show(f)} of ${total} and starts with ${total} ÷ ${b} = ${one}. What should ${name} do next?`,
    explanation: `${one} is 1/${b} of ${total}. ${show(f)} is ${a} of those parts, so ${a} × ${one} = ${a * one}.`,
    hints: [`What fraction of ${total} is ${one}?`, `${show(f)} means more than one of those groups. How many groups?`],
    alternateExample: "To find 3/4 of 8, start with 8 ÷ 4 = 2. That is one fourth, so three fourths is 3 × 2 = 6.",
  };
}

const items = buildItems("frac-times-whole", 2, {
  practice: [
    product(3, [2, 7]), unitForm(3, [4, 5], 0),
    eachStory("oats", 3, [5, 8], (n, f) => `One batch of pancakes uses ${f} cup of oats. How many cups of oats do ${n} batches use?`),
    multipliedBoth("Kai", 4, [2, 3], 1), partOf([3, 4], 28),
    partStory("eggs", [5, 6], 30, (f, t) => `A farm stand has ${t} eggs. ${f} of the eggs are brown. How many eggs are brown?`),
    between(3, [5, 7], 2),
    leftover("apples", [3, 8], 24, (f, t) => `A cook has ${t} apples and uses ${f} of them in pies. How many apples are left?`),
  ],
  forms: {
    A: [
      product(4, [3, 5]), eachStory("yogurt", 5, [3, 4], (n, f) => `One smoothie uses ${f} cup of yogurt. How many cups of yogurt do ${n} smoothies use?`),
      partStory("glasses", [3, 8], 32, (f, t) => `There are ${t} students on a bus. ${f} of them wear glasses. How many of the students wear glasses?`),
      unitForm(4, [3, 8], 3), between(6, [3, 5], 0),
    ],
    B: [
      product(5, [3, 7]), eachStory("ribbon", 4, [2, 3], (n, f) => `One bow uses ${f} yard of ribbon. How many yards of ribbon do ${n} bows use?`),
      partStory("tickets", [3, 5], 40, (f, t) => `The drama club has ${t} tickets. It sells ${f} of them on Monday. How many tickets does it sell on Monday?`),
      unitForm(5, [2, 9], 1), between(7, [5, 6], 2),
    ],
    C: [
      product(7, [2, 9]), eachStory("run", 6, [2, 5], (n, f) => `Elena runs ${f} mile each day. How many miles does she run in ${n} days?`),
      partStory("plants", [3, 7], 42, (f, t) => `A garden has ${t} tomato plants. ${f} of them have flowers. How many of the plants have flowers?`),
      unitForm(6, [3, 10], 2), between(7, [2, 3], 3),
    ],
  },
  retention: [
    eachStory("paint", 3, [7, 8], (n, f) => `One bench needs ${f} liter of paint. How many liters of paint do ${n} benches need?`),
    partStory("chairs", [4, 9], 36, (f, t) => `A hall has ${t} chairs. ${f} of them are folded. How many of the chairs are folded?`),
    unitForm(7, [2, 5], 1),
  ],
  placement: [
    [2, product(4, [2, 9])], [2, partOf([2, 3], 15)], [2, unitForm(3, [5, 6], 0)],
    [2, partStory("pages", [3, 10], 40, (f, t) => `A book has ${t} pages. ${f} of the pages have pictures. How many pages have pictures?`)],
    [3, between(6, [2, 5], 3)],
    [3, eachStory("water", 5, [5, 6], (n, f) => `A hiker drinks ${f} liter of water each hour. How many liters does the hiker drink in ${n} hours?`)],
  ],
  public: [
    product(6, [4, 7]), partStory("boats", [5, 9], 27, (f, t) => `There are ${t} boats at a dock. ${f} of them are red. How many of the boats are red?`),
    multipliedBoth("June", 5, [4, 9], 2, true), nextStep("Ravi", [2, 5], 30, 0), between(8, [2, 3], 1),
  ],
});

export const fracTimesWholePack: SkillPack = {
  skill: {
    id: "frac-times-whole", order: 8, strand: "fractions", grade: 5, standard: "CCSS 5.NF.B.4a", prerequisites: ["frac-represent"],
    title: "Multiply a fraction by a whole number",
    objective: "Multiply a fraction by a whole number, and find a fraction of a whole amount.",
    lesson: {
      intro: "5 × 2/3 means 5 groups of 2/3. The parts stay the same size, so you count how many parts there are in all.",
      workedExample: {
        problem: "One bowl of trail mix uses 2/3 cup of nuts. How many cups of nuts do 5 bowls use?",
        steps: [
          "There are 5 equal groups of 2/3, so find 5 × 2/3.",
          "Each group has 2 thirds. 5 groups have 5 × 2 = 10 thirds.",
          "Write 10 thirds as 10/3. That is 3 wholes and 1/3 more.",
        ],
        answer: "10/3 cups, or 3 1/3 cups",
      },
      keyIdea: "Multiply the whole number by the numerator and keep the denominator. To find a fraction of an amount, such as 3/4 of 12, split 12 into 4 equal groups of 3. Then take 3 groups, which is 9.",
    },
  },
  shortName: "multiplying fractions by whole numbers",
  miniLesson: "Draw a number line from 0 to 3 marked in fourths. Make 3 jumps of 3/4 and count the fourths together. Then share 12 counters into 4 equal groups, take 3 groups, and ask what fraction of 12 that is.",
  misconceptionLabels: {
    "multiplied-both-parts": "Multiplied both the numerator and the denominator by the whole number",
    "multiplied-denominator": "Multiplied the denominator instead of the numerator",
    "added-not-multiplied": "Added instead of multiplying",
    "dropped-numerator": "Left the numerator out of the multiplication",
    "ignored-denominator": "Treated the number of parts as a number of wholes",
    "stopped-at-one-part": "Found one equal part and stopped",
    "found-the-other-part": "Found the other part of the amount, not the part asked for",
    "divided-by-numerator": "Divided by the numerator",
  },
  items,
};
