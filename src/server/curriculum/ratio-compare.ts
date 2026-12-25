import { buildItems, choice, lcm, wrong, type Draft, type SkillPack } from "./build";

/** Each ratio is written [first quantity, second quantity]; prices are [dollars, items]. */
type Pair = [first: number, second: number];

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Both ratios rewritten for the same second number. */
function level(one: Pair, two: Pair) {
  const common = lcm(one[1], two[1]);
  return { common, first: (one[0] * common) / one[1], second: (two[0] * common) / two[1] };
}

interface Contest {
  names: [string, string];
  best: "higher" | "lower";
  same: string;
  unsure: string;
  codeFor?: (loser: Pair, winner: Pair) => string;
}
/** Two ratios, four answers: one, the other, the same, or cannot tell. */
function versus(at: number, one: Pair, two: Pair, { names, best, same, unsure, codeFor = () => "compared-one-quantity" }: Contest) {
  const { first, second } = level(one, two);
  const cannot = { label: unsure, code: "batch-size-matters" };
  if (first === second) {
    return choice(at, [{ label: same }, cannot, { label: names[0], code: codeFor(one, two) }, { label: names[1], code: codeFor(two, one) }]);
  }
  const firstWins = first > second === (best === "higher");
  const [win, lose] = firstWins ? [one, two] : [two, one];
  const tie = { label: same, ...(one[1] - one[0] === two[1] - two[0] ? { code: "compared-differences" } : {}) };
  return choice(at, [{ label: names[firstWins ? 0 : 1] }, { label: names[firstWins ? 1 : 0], code: codeFor(lose, win) }, tie, cannot]);
}

/** Which mixture is stronger? */
function stronger(at: number, kind: string, x: string, y: string, quality: string, one: Pair, two: Pair): Draft {
  const { common, first, second } = level(one, two);
  const [A, B] = [`${kind} A`, `${kind} B`];
  return {
    family: `stronger-${slug(kind)}`,
    ...versus(at, one, two, { names: [A, B], best: "higher", same: "They are the same", unsure: "You cannot tell, because the batches are different sizes" }),
    prompt: `${A} has ${one[0]} ${x} for ${one[1]} ${y}. ${B} has ${two[0]} ${x} for ${two[1]} ${y}. Which one ${quality}?`,
    explanation: `For ${common} ${y}, ${A} would have ${first} ${x} and ${B} would have ${second}. ${first === second ? "They are the same." : `${first > second ? A : B} has more for the same amount.`}`,
    hints: [`Imagine making both with the same number of ${y}.`, `Find a number that both ${one[1]} and ${two[1]} divide into. Scale each recipe to it and compare the ${x}.`],
    alternateExample: "Dye A has 9 drops for 20 cups and Dye B has 5 drops for 10 cups. For 20 cups, Dye B would have 10 drops. Dye B is stronger because 10 is more than 9.",
  };
}
/** Which offer costs less for each item? */
function cheaper(at: number, item: string, one: Pair, two: Pair): Draft {
  const { common, first, second } = level(one, two);
  const offer = ([cost, n]: Pair) => `${n} for $${cost}`;
  return {
    family: `cheaper-${slug(item)}`,
    ...versus(at, one, two, {
      names: [offer(one), offer(two)], best: "lower", same: "Both cost the same for each one", unsure: "You cannot tell, because the packs are different sizes",
      codeFor: (loser, winner) => (loser[0] < winner[0] ? "compared-totals" : "compared-one-quantity"),
    }),
    prompt: `A shop sells ${item} in two packs: ${offer(one)} or ${offer(two)}. Which pack costs less for each one?`,
    explanation: `At the first price, ${common} ${item} would cost $${first}. At the second price, ${common} would cost $${second}. ${first === second ? "Both cost the same for each one." : `So ${offer(first < second ? one : two)} costs less for each one.`}`,
    hints: [`Compare the cost of the same number of ${item}.`, `Find a number that both ${one[1]} and ${two[1]} divide into. Work out what that many would cost each way.`],
    alternateExample: "Suppose 2 lanterns cost $11 and 3 lanterns cost $15. Then 6 lanterns would cost $33 or $30, so the pack of 3 is cheaper for each one.",
  };
}
/** Who covers more in the same time? */
function faster(at: number, names: [string, string], action: string, x: string, y: string, one: Pair, two: Pair): Draft {
  const { common, first, second } = level(one, two);
  const mid = (name: string) => name.replace(/^The /, "the ");
  return {
    family: `faster-${slug(action)}-${slug(x)}`,
    ...versus(at, one, two, { names, best: "higher", same: "They go at the same speed", unsure: "You cannot tell, because the times are different" }),
    prompt: `${names[0]} ${action} ${one[0]} ${x} in ${one[1]} ${y}. ${names[1]} ${action} ${two[0]} ${x} in ${two[1]} ${y}. Both keep a steady speed. Who is faster?`.replace(/Who(?= is faster\?$)/, names[0].startsWith("The") ? "Which" : "Who"),
    explanation: `In ${common} ${y}, ${mid(names[0])} would cover ${first} ${x} and ${mid(names[1])} would cover ${second}. ${first === second ? "They go at the same speed." : `${names[first > second ? 0 : 1]} is faster.`}`,
    hints: ["The faster one covers more in the same amount of time.", `Pick a time that both ${one[1]} and ${two[1]} divide into. How far would each one get?`],
    alternateExample: "A toy car rolls 11 meters in 2 seconds and a ball rolls 17 meters in 3 seconds. In 6 seconds they would roll 33 and 34 meters, so the ball is faster.",
  };
}
/** Find the match among near misses. */
function sameAs(at: number, kind: string, x: string, y: string, quality: string, [a, b]: Pair, p: number, q: number): Draft {
  const mix = (m: number, n: number) => `${m} ${x} and ${n} ${y}`;
  return {
    family: `same-as-${slug(kind)}`,
    ...choice(at, [
      { label: mix(a * q, b * q) }, { label: mix(a * q, b * p + a * (q - p)), code: "added-same-amount" },
      { label: mix(a * p, b * q), code: "scaled-one-quantity" }, { label: mix(b * q, a * q), code: "reversed-order" },
    ]),
    prompt: `A ${kind} is made with ${mix(a * p, b * p)}. Which of these ${quality}?`,
    explanation: `Both ${a * p} to ${b * p} and ${a * q} to ${b * q} simplify to ${a} to ${b}, so they are the same ratio.`,
    hints: [`Make a smaller batch first by dividing both ${a * p} and ${b * p} by ${p}.`, "Check each choice. Is it a whole number of those small batches, for both ingredients?"],
    alternateExample: "A mix of 8 red and 22 blue shrinks to 4 red and 11 blue. Five small batches make 20 red and 55 blue, which is the same shade.",
  };
}
/** Level both ratios, then say how far apart they are. */
function gap(kind: string, x: string, y: string, one: Pair, two: Pair): Draft {
  const { common, first, second } = level(one, two);
  const answer = Math.abs(first - second);
  return {
    family: `gap-${slug(kind)}`, responseType: "whole_number", answer: String(answer),
    prompt: `${kind} A uses ${one[0]} ${x} for every ${one[1]} ${y}. ${kind} B uses ${two[0]} ${x} for every ${two[1]} ${y}. Suppose each one is made with ${common} ${y}. How many more ${x} does the stronger one use?`,
    explanation: `With ${common} ${y}, ${kind} A uses ${first} ${x} and ${kind} B uses ${second}. The difference is ${Math.max(first, second)} − ${Math.min(first, second)} = ${answer}.`,
    misconceptions: wrong(answer, [[Math.abs(one[0] - two[0]), "compared-one-quantity"], [Math.max(first, second), "stopped-before-comparing"], [Math.min(first, second), "stopped-before-comparing"]]),
    hints: [`Scale each recipe so that it has ${common} ${y}.`, `Now both have the same number of ${y}. Compare how many ${x} each one uses.`],
    alternateExample: "Paint A uses 1 scoop for 10 liters and Paint B uses 9 scoops for 15 liters. For 30 liters they use 3 and 18 scoops, so Paint B uses 15 more.",
  };
}
/** Make the second mixture equal to the first. */
function match(kind: string, x: string, y: string, quality: string, [a, b]: Pair, p: number, q: number): Draft {
  const answer = a * q;
  return {
    family: `match-${slug(kind)}`, responseType: "whole_number", answer: String(answer),
    prompt: `${kind} A has ${a * p} ${x} and ${b * p} ${y}. ${kind} B has ${b * q} ${y}. How many ${x} does ${kind} B need to be just as ${quality} as ${kind} A?`,
    explanation: `${a * p} to ${b * p} simplifies to ${a} to ${b}. ${b} × ${q} = ${b * q}, so ${kind} B needs ${a} × ${q} = ${answer} ${x}.`,
    misconceptions: wrong(answer, [[a * p + b * (q - p), "added-same-amount"], [a * p, "scaled-one-quantity"], [a, "stopped-before-comparing"]]),
    hints: [`Two batches match when their ratios of ${x} to ${y} are equal.`, `Divide both numbers for ${kind} A by ${p} to get a small batch. How many small batches give ${b * q} ${y}?`],
    alternateExample: "Slime A has 10 drops of dye and 26 cups of glue. That is 5 drops for every 13 cups. Slime B has 52 cups of glue, so it needs 20 drops to match.",
  };
}
/** Which step makes the comparison fair? */
function method(at: number, item: string, one: Pair, two: Pair): Draft {
  const { common } = level(one, two);
  return {
    family: `method-${slug(item)}`,
    ...choice(at, [
      { label: `Find the cost of ${common} ${item} at each stall` }, { label: `Compare only the costs, $${one[0]} and $${two[0]}`, code: "compared-totals" },
      { label: `Compare only the numbers of ${item}, ${one[1]} and ${two[1]}`, code: "compared-one-quantity" }, { label: `Compare the differences, ${one[0]} − ${one[1]} and ${two[0]} − ${two[1]}`, code: "compared-differences" },
    ]),
    prompt: `One stall sells ${one[1]} ${item} for $${one[0]}. Another stall sells ${two[1]} ${item} for $${two[0]}. Which step helps you decide which stall charges less for each one?`,
    explanation: `The number of ${item} must be equal before the costs can be compared. Both ${one[1]} and ${two[1]} divide into ${common}, so find the cost of ${common} at each stall.`,
    hints: ["A price comparison is fair only when you would get the same number of things.", "Which step uses both the number of items and the cost, and makes the number of items equal?"],
    alternateExample: "To compare 2 mugs for $9 with 5 mugs for $20, find the cost of 10 mugs each way: $45 and $40.",
  };
}
/** Equal differences are not equal ratios. Both mixtures have more y than x. The student either sees this or is misled by the difference. */
function equalGapError(at: number, isRight: boolean, name: string, kind: string, unit: string, x: string, y: string, one: Pair, two: Pair): Draft {
  const { common, first, second } = level(one, two);
  const [win, lose] = first > second ? ["A", "B"] : ["B", "A"];
  return {
    family: `equal-gap-${slug(kind)}`,
    ...choice(at, [
      { label: `${isRight ? `${name} is right.` : "They are different."} ${kind} ${win} has more ${x} for the same ${y}.` },
      { label: isRight ? `${name} is wrong. Equal differences mean equal strength.` : `${name} is right. Equal differences mean equal strength.`, code: "compared-differences" },
      { label: `${isRight ? `${name} is wrong.` : "They are different."} ${kind} ${lose} is stronger because it has less ${y} in it.`, code: "compared-one-quantity" },
      { label: "Nobody can tell, because the batches are different sizes.", code: "batch-size-matters" },
    ]),
    prompt: `${kind} A has ${one[0]} ${unit} of ${x} and ${one[1]} ${unit} of ${y}. ${kind} B has ${two[0]} ${unit} of ${x} and ${two[1]} ${unit} of ${y}. ${name} says, “${isRight
      ? `Each has ${one[1] - one[0]} more ${unit} of ${y} than ${x}, but ${kind} ${win} tastes stronger.`
      : `They taste equally strong, because each has ${one[1] - one[0]} more ${unit} of ${y} than ${x}.`}” Which reply is correct?`,
    explanation: `Strength depends on the ratio, not the difference. For ${common} ${unit} of ${y}, the amounts of ${x} are ${first} and ${second}, so ${kind} ${win} is stronger.`,
    hints: ["Does the same difference always mean the same ratio? Think about 1 to 2 and 100 to 101.", `Scale both batches to the same amount of ${y}, then compare the ${x}.`],
    alternateExample: "Dye A is 1 cup blue to 10 cups water and Dye B is 11 cups blue to 20 cups water. Both differ by 9, but for 20 cups of water they need 2 and 11 cups of blue. Dye B is stronger.",
  };
}
/** Three ratios at once. */
function strongest(at: number, kind: string, x: string, y: string, pairs: [Pair, Pair, Pair]): Draft {
  const common = pairs.reduce((m, p) => lcm(m, p[1]), 1);
  const levels = pairs.map((p) => (p[0] * common) / p[1]);
  const top = levels.indexOf(Math.max(...levels));
  const names = ["A", "B", "C"].map((l) => `${kind} ${l}`);
  return {
    family: `strongest-${slug(kind)}`,
    ...choice(at, [{ label: names[top] }, ...names.filter((_, i) => i !== top).map((label) => ({ label, code: "compared-one-quantity" })), { label: "All three are the same" }]),
    prompt: `${pairs.map((p, i) => `${names[i]} has ${p[0]} ${x} for ${p[1]} ${y}.`).join(" ")} Which one has the strongest flavor?`,
    explanation: `For ${common} ${y}, the amounts are ${levels.join(", ")} ${x}. ${names[top]} has the most.`,
    hints: [`Use one shared number of ${y} for all three.`, `The numbers ${pairs.map((p) => p[1]).join(", ")} all divide into ${common}. Scale each recipe to that amount.`],
    alternateExample: "Mixes of 1 spoon for 2 cups, 3 spoons for 4 cups and 5 spoons for 8 cups become 4, 6 and 5 spoons for 8 cups. The second mix is strongest.",
  };
}

export const ratioCompareItems = buildItems("ratio-compare", 3, {
  practice: [
    sameAs(1, "pink paint", "cups of red", "cups of white", "makes the same shade of pink", [2, 5], 2, 3),
    stronger(0, "Cocoa", "spoons of cocoa powder", "cups of milk", "tastes more chocolatey", [2, 5], [3, 8]),
    method(2, "pears", [7, 4], [10, 6]), cheaper(3, "tennis balls", [9, 6], [14, 10]),
    match("Broth", "pinches of salt", "cups of water", "salty", [3, 5], 2, 3),
    faster(1, ["Ana", "Ben"], "walks", "laps", "minutes", [5, 8], [7, 12]),
    gap("Lemonade", "spoons of lemon juice", "cups of water", [2, 3], [7, 4]), equalGapError(3, false, "Leo", "Punch", "cups", "syrup", "water", [4, 6], [7, 9]),
  ],
  forms: {
    A: [
      stronger(2, "Iced tea", "tea bags", "cups of water", "has the stronger tea flavor", [4, 6], [6, 9]), cheaper(0, "gel pens", [10, 4], [14, 6]),
      faster(3, ["Rosa", "Theo"], "cycles", "kilometers", "minutes", [3, 10], [5, 15]), gap("Salsa", "spoons of chili", "cups of tomato", [2, 5], [3, 4]),
      equalGapError(1, false, "Nia", "Drink", "cups", "mango juice", "water", [2, 5], [4, 7]),
    ],
    B: [
      stronger(3, "Orange paint", "drops of red", "drops of yellow", "looks more red", [3, 5], [4, 7]), cheaper(1, "bagels", [9, 6], [12, 8]),
      faster(0, ["Sam", "Lily"], "swims", "lengths", "minutes", [5, 6], [7, 9]), gap("Dressing", "spoons of vinegar", "spoons of oil", [3, 7], [4, 5]),
      equalGapError(2, false, "Omar", "Soup", "cups", "tomato", "water", [5, 7], [3, 5]),
    ],
    C: [
      stronger(1, "Bubble mix", "spoons of soap", "cups of water", "is more soapy", [3, 4], [5, 6]), cheaper(2, "plant pots", [12, 5], [20, 8]),
      faster(0, ["Kofi", "Maya"], "skates", "blocks", "minutes", [8, 12], [10, 15]), gap("Plant food", "scoops of powder", "liters of water", [5, 12], [9, 8]),
      equalGapError(3, true, "Ella", "Smoothie", "cups", "berries", "yogurt", [3, 8], [7, 12]),
    ],
  },
  retention: [
    cheaper(2, "notebooks", [22, 8], [35, 12]), gap("Garlic sauce", "cloves of garlic", "spoons of butter", [3, 8], [7, 6]),
    equalGapError(0, true, "Marcus", "Cider", "cups", "apple juice", "water", [6, 10], [3, 7]),
  ],
  placement: [
    [2, sameAs(3, "green dye", "drops of blue", "drops of yellow", "makes the same shade of green", [3, 4], 2, 3)],
    [3, stronger(2, "Hot sauce", "peppers", "cups of tomato", "is spicier", [5, 6], [7, 8])],
    [3, cheaper(0, "stickers", [6, 8], [10, 12])],
    [3, faster(1, ["The red robot", "The blue robot"], "moves", "meters", "seconds", [9, 4], [13, 6])],
    [3, match("Vinegar mix", "spoons of vinegar", "cups of water", "strong", [2, 7], 2, 3)],
    [4, gap("Ginger tea", "slices of ginger", "cups of water", [5, 6], [2, 9])],
  ],
  public: [
    stronger(1, "Honey milk", "spoons of honey", "cups of milk", "is sweeter", [3, 4], [7, 10]),
    faster(2, ["Ivy", "Jon"], "jogs", "laps", "minutes", [4, 10], [6, 15]),
    match("Gray paint", "cups of black", "cups of white", "dark", [5, 8], 2, 3), method(0, "candles", [16, 6], [25, 10]),
    strongest(3, "Punch", "scoops of mix", "cups of water", [[3, 4], [7, 10], [4, 5]]),
  ],
});

export const ratioComparePack: SkillPack = {
  skill: {
    id: "ratio-compare", order: 16, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.3a", prerequisites: ["ratio-table", "frac-compare"],
    title: "Compare two ratios",
    objective: "Decide which of two ratios is stronger, cheaper or faster, or whether they are the same.",
    lesson: {
      intro: "Two ratios are easy to compare once one of the quantities is equal in both.",
      workedExample: {
        problem: "Syrup water A has 3 spoons of syrup for 4 cups of water. Syrup water B has 4 spoons of syrup for 6 cups of water. Which is sweeter?",
        steps: [
          "Both 4 and 6 divide into 12, so make each one with 12 cups of water.",
          "For A, multiply both numbers by 3: 9 spoons for 12 cups.",
          "For B, multiply both numbers by 2: 8 spoons for 12 cups.",
          "The water is now equal, and 9 spoons is more than 8 spoons.",
        ],
        answer: "Syrup water A",
      },
      keyIdea: "Make one quantity equal in both ratios, then compare the other. Looking at only one number, or at the difference, can mislead you.",
    },
  },
  shortName: "ratio comparisons",
  miniLesson: "Give pairs two recipe cards, 3 spoons for 4 cups and 4 spoons for 6 cups. Have each partner extend one recipe in a table until both have 12 cups, then agree which is sweeter. Ask what would happen if they compared only the spoons.",
  misconceptionLabels: {
    "compared-one-quantity": "Compared only one quantity in each ratio",
    "compared-differences": "Compared differences instead of ratios",
    "batch-size-matters": "Thought ratios with different-sized amounts cannot be compared",
    "stopped-before-comparing": "Scaled a ratio but did not finish the comparison",
  },
  items: ratioCompareItems,
};
