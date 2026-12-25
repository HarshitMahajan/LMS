import { buildItems, choice, gcd, lcm, wrong, type Draft, type SkillPack } from "./build";

const WRITE = "Write your answer as a fraction.";
const PART: Record<number, string> = { 3: "third", 4: "fourth", 5: "fifth" };

/** a/b ÷ c/d in lowest terms (`simple`), and as shown in explanations (`shown`): unsimplified first when that differs. */
function quotient(a: number, b: number, c: number, d: number) {
  const [n, m] = [a * d, b * c];
  const g = gcd(n, m);
  const simple = m === g ? `${n / g}` : `${n / g}/${m / g}`;
  return { simple, shown: g === 1 ? simple : `${n}/${m} = ${simple}` };
}
const mistakes = (a: number, b: number, c: number, d: number) =>
  wrong((a * d) / (b * c), [
    [`${a * c}/${b * d}`, "multiplied-instead"], [`${b * c}/${a * d}`, "inverted-rate"],
    [`${Math.abs(a * d - b * c)}/${b * d}`, "subtracted-instead"], [`${b * d}/${a * c}`, "flipped-both"],
  ]);

/** How many groups, with a whole-number answer. `d` is a multiple of `b`. */
function groups(a: number, b: number, c: number, d: number, prompt: (total: string, each: string) => string): Draft {
  const { simple } = quotient(a, b, c, d);
  const k = d / b;
  return {
    family: `groups-${a}-${b}-${c}-${d}`, responseType: "whole_number", answer: simple,
    prompt: prompt(`${a}/${b}`, `${c}/${d}`),
    explanation: `${a}/${b} = ${a * k}/${d}. ${c === 1 ? `That is ${simple} parts of size 1/${d}` : `${a * k} parts in groups of ${c} parts is ${a * k} ÷ ${c} = ${simple}`}, so ${a}/${b} ÷ ${c}/${d} = ${simple}.`,
    misconceptions: wrong(Number(simple), [[a / c, "numerators-only"], [k, "denominators-only"], [a * k, "counted-parts-not-groups"], [a * k - c, "subtracted-instead"]]),
    hints: [
      `The question asks how many groups of ${c}/${d} are in ${a}/${b}. That is a division.`,
      `Rewrite ${a}/${b} as a fraction with the denominator ${d}, so all the parts are the same size.`,
      c === 1 ? "Now the parts match. How many of them do you have?" : `Now the parts match. How many groups of ${c} parts can you make?`,
    ],
    alternateExample: "How many 5/27-yard pieces are in 5/9 yard? 5/9 = 15/27, and 15 parts make 3 groups of 5 parts. So 5/9 ÷ 5/27 = 3.",
  };
}
/** How much of one group: the amount present is less than one full group. */
function partOfGroup(a: number, b: number, c: number, d: number, whole: string, prompt: (part: string, full: string) => string): Draft {
  const { shown, simple } = quotient(a, b, c, d);
  return {
    family: `part-${a}-${b}-${c}-${d}`, responseType: "fraction", answer: simple,
    prompt: `${prompt(`${a}/${b}`, `${c}/${d}`)} ${WRITE}`,
    explanation: `Divide ${a}/${b} by the whole ${whole}, ${c}/${d}: ${a}/${b} ÷ ${c}/${d} = ${a}/${b} × ${d}/${c} = ${shown}.`,
    misconceptions: mistakes(a, b, c, d),
    hints: [
      `Compare ${a}/${b} with the whole ${whole}, ${c}/${d}. Will your answer be more than 1 or less than 1?`,
      `Write a division. The number that stands for the whole ${whole} is what you divide by.`,
      `Rewrite both fractions with the denominator ${lcm(b, d)}, then compare how many parts each one has.`,
    ],
    alternateExample: "A jar holds 5/7 cup and has 1/2 cup of honey in it. 1/2 ÷ 5/7 = 1/2 × 7/5 = 7/10, so 7/10 of the jar is full.",
  };
}
/** How much in one group: a/b is only c/d of a group. */
function oneGroup(a: number, b: number, c: number, d: number, unit: string, whole: string, prompt: (amount: string, share: string) => string): Draft {
  const { shown, simple } = quotient(a, b, c, d);
  return {
    family: `one-${a}-${b}-${c}-${d}`, responseType: "fraction", answer: simple,
    prompt: `${prompt(`${a}/${b}`, `${c}/${d}`)} ${WRITE}`,
    explanation: `${a}/${b} ${unit} is only ${c}/${d} of the ${whole}. Divide by ${c} to get one ${PART[d]}, then multiply by ${d} to get the whole ${whole}: ${a}/${b} ÷ ${c}/${d} = ${a}/${b} × ${d}/${c} = ${shown} ${unit}.`,
    misconceptions: mistakes(a, b, c, d),
    hints: [
      `Should the amount for the whole ${whole} be more or less than ${a}/${b} ${unit}?`,
      `${c}/${d} of the ${whole} is ${c} equal parts. How much is in just one of those parts?`,
      `The whole ${whole} has ${d} of those parts.`,
    ],
    alternateExample: "1/7 gallon of paint covers 4/9 of a door. One ninth of the door takes 1/28 gallon, so the whole door takes 9/28 gallon. That is 1/7 ÷ 4/9.",
  };
}
function area(a: number, b: number, c: number, d: number, thing: string, unit: string): Draft {
  const { shown, simple } = quotient(a, b, c, d);
  return {
    family: `area-${a}-${b}-${c}-${d}`, responseType: "fraction", answer: simple,
    prompt: `A rectangular ${thing} has an area of ${a}/${b} square ${unit}. One side is ${c}/${d} ${unit} long. How long is the side next to it, in ${unit}s? ${WRITE}`,
    explanation: `Area is one side times the other, so divide the area by the side you know: ${a}/${b} ÷ ${c}/${d} = ${a}/${b} × ${d}/${c} = ${shown} ${unit}.`,
    misconceptions: mistakes(a, b, c, d),
    hints: [
      "The area of a rectangle is one side times the side next to it. Which of those three numbers is missing?",
      "To find a missing number in a multiplication, divide the product by the number you know.",
      `Dividing by ${c}/${d} is the same as multiplying by ${d}/${c}.`,
    ],
    alternateExample: "A rectangle has an area of 1/7 square meter and one side of 2/9 meter. The other side is 1/7 ÷ 2/9 = 1/7 × 9/2 = 9/14 meter.",
  };
}
function expression(a: number, b: number, c: number, d: number, at: number): Draft {
  return {
    family: `expression-${a}-${b}-${c}-${d}`,
    ...choice(at, [
      { label: `${a}/${b} × ${d}/${c}` }, { label: `${b}/${a} × ${c}/${d}`, code: "flipped-first" },
      { label: `${a}/${b} × ${c}/${d}`, code: "multiplied-instead" }, { label: `${b}/${a} × ${d}/${c}`, code: "flipped-both" },
    ]),
    prompt: `Which expression has the same value as ${a}/${b} ÷ ${c}/${d}?`,
    explanation: `Dividing by ${c}/${d} is the same as dividing by ${c} and multiplying by ${d}, which is multiplying by ${d}/${c}. The first fraction stays the same.`,
    hints: [
      "You can rewrite a division as a multiplication. One of the two fractions stays exactly as it is.",
      "Think about which fraction is the amount you start with. That one does not change.",
    ],
    alternateExample: "1/7 ÷ 3/8 has the same value as 1/7 × 8/3. The 1/7 stays, and the 3/8 is flipped.",
  };
}
function story(a: number, b: number, c: number, d: number, unit: string, stuff: string, bag: string, bags: string, at: number): Draft {
  return {
    family: `story-${a}-${b}-${c}-${d}`,
    ...choice(at, [
      { label: `${a}/${b} ${unit} of ${stuff} is put into ${bags} that hold ${c}/${d} ${unit} each. How many ${bags} are filled?` },
      { label: `${c}/${d} ${unit} of ${stuff} is put into a ${bag} that holds ${a}/${b} ${unit}. What fraction of the ${bag} is filled?`, code: "inverted-rate" },
      { label: `A ${bag} has ${a}/${b} ${unit} of ${stuff}. Then ${c}/${d} of the ${stuff} is used. What fraction of a ${unit} is used?`, code: "multiplied-instead" },
      { label: `A ${bag} has ${a}/${b} ${unit} of ${stuff}. Then ${c}/${d} ${unit} is used. What fraction of a ${unit} is left?`, code: "subtracted-instead" },
    ]),
    prompt: `Which question can you answer with ${a}/${b} ÷ ${c}/${d}?`,
    explanation: `${a}/${b} ÷ ${c}/${d} asks how many groups of ${c}/${d} are in ${a}/${b}. That matches using ${a}/${b} ${unit} to fill ${bags} that hold ${c}/${d} ${unit} each.`,
    hints: ['Say the division as a question that starts with "How many groups of".', `Look for ${a}/${b} as the total amount and ${c}/${d} as the size of one group.`],
    alternateExample: "7/10 ÷ 1/20 fits this story: a 7/10-meter strip is cut into pieces that are 1/20 meter long. How many pieces are there?",
  };
}
/** Judge written work: the wrong fraction was flipped, or with `fair` work that is right. */
function fixFlip(name: string, a: number, b: number, c: number, d: number, at: number, fair = false): Draft {
  const work = fair ? `${a}/${b} × ${d}/${c}` : `${b}/${a} × ${c}/${d}`;
  return {
    family: `error-${a}-${b}-${c}-${d}`,
    ...choice(at, [
      { label: fair ? `Nothing. ${a}/${b} should stay and ${c}/${d} should be flipped.` : `Keep ${a}/${b} and flip ${c}/${d}, to get ${a}/${b} × ${d}/${c}.` },
      { label: fair ? `Flip only the first fraction, to get ${b}/${a} × ${c}/${d}.` : "Nothing. It does not matter which fraction you flip.", code: "flipped-first" },
      { label: `Flip both fractions, to get ${b}/${a} × ${d}/${c}.`, code: "flipped-both" },
      { label: `Flip neither fraction, to get ${a}/${b} × ${c}/${d}.`, code: "multiplied-instead" },
    ]),
    prompt: `${name} wants to find ${a}/${b} ÷ ${c}/${d} and writes ${work}. What should ${name} change, if anything?`,
    explanation: `${a}/${b} is the amount being divided, so it stays the same. Dividing by ${c}/${d} means multiplying by ${d}/${c}. ${fair ? `${name} is right.` : `${name} flipped the wrong fraction.`}`,
    hints: ["Which fraction is being divided, and which one are you dividing by?", "Try an easier problem: 6 ÷ 2 has the same value as 6 × 1/2. Which number was flipped?"],
    alternateExample: "To find 1/9 ÷ 7/8, keep 1/9 and flip 7/8. That gives 1/9 × 8/7 = 8/63.",
  };
}
function commonParts(a: number, b: number, c: number, d: number, m: number, name: string): Draft {
  const [p, q] = [(a * m) / b, (c * m) / d];
  return {
    family: `common-${a}-${b}-${c}-${d}`, responseType: "fraction", answer: `${p}/${q}`,
    prompt: `${a}/${b} = ${p}/${m} and ${c}/${d} = ${q}/${m}. Use this to find ${a}/${b} ÷ ${c}/${d}. ${WRITE}`,
    explanation: `Both fractions are now in ${name}. ${p} ${name} divided into groups of ${q} ${name} is ${p} ÷ ${q} = ${p}/${q}.`,
    misconceptions: wrong(p / q, [
      [`${q}/${p}`, "inverted-rate"], [`${p * q}/${m * m}`, "multiplied-instead"], [`${p * q}/${m}`, "multiplied-instead"],
      [`${p - q}/${m}`, "subtracted-instead"], [`${p}/${q * m}`, "kept-common-denominator"],
    ]),
    hints: [`Both amounts are now counted in ${name}, so the parts are the same size.`, `You have ${p} parts, and one group is ${q} parts. Write that as a division of whole numbers.`],
    alternateExample: "1/2 = 7/14 and 3/7 = 6/14. So 1/2 ÷ 3/7 is 7 fourteenths divided into groups of 6 fourteenths, which is 7 ÷ 6 = 7/6.",
  };
}
function aboutOne(a: number, b: number, c: number, d: number, at: number): Draft {
  const less = a * d < b * c;
  const [first, second] = [`${a}/${b}`, `${c}/${d}`];
  const options = less
    ? [
        { label: `Less than 1, because ${second} is greater than ${first}` },
        { label: "Greater than 1, because dividing by a fraction always gives more than 1", code: "always-more-than-one" },
        { label: `Equal to 1, because ${first} and ${second} are both less than 1`, code: "compared-with-one" },
        { label: `There is no answer, because you cannot divide ${first} by a greater number`, code: "cannot-divide-smaller" },
      ]
    : [
        { label: `Greater than 1, because ${first} is greater than ${second}` },
        { label: "Less than 1, because dividing always makes a number smaller", code: "dividing-makes-smaller" },
        { label: `Equal to 1, because ${first} and ${second} are both parts of a whole`, code: "compared-with-one" },
        { label: `Less than 1, because ${first} and ${second} are both less than 1`, code: "compared-with-one" },
      ];
  return {
    family: `one-check-${a}-${b}-${c}-${d}`, ...choice(at, options),
    prompt: `Is ${first} ÷ ${second} less than 1, equal to 1 or greater than 1?`,
    explanation: less
      ? `${second} is greater than ${first}, so not even one full group of ${second} fits in ${first}. The answer is less than 1.`
      : `${first} is greater than ${second}, so more than one group of ${second} fits in ${first}. The answer is greater than 1.`,
    hints: [`${first} ÷ ${second} asks how many groups of ${second} fit in ${first}.`, "Which of the two fractions is greater? Does one full group fit?"],
    alternateExample: "For 1/9 ÷ 1/9, exactly one group of 1/9 fits, so the answer is 1. The answer changes if one of the fractions is greater.",
  };
}

const items = buildItems("frac-divide-frac", 4, {
  practice: [
    groups(9, 10, 3, 20, (t, e) => `A bottle has ${t} liter of water. Each small glass holds ${e} liter. How many glasses can be filled?`), aboutOne(3, 5, 3, 4, 2),
    commonParts(3, 4, 2, 3, 12, "twelfths"), story(5, 6, 5, 12, "pound", "granola", "bag", "bags", 1), expression(3, 4, 2, 5, 0),
    partOfGroup(1, 4, 2, 3, "bucket", (p, f) => `A bucket holds ${f} gallon when it is full. It has ${p} gallon of water in it now. What fraction of the bucket is full?`),
    oneGroup(3, 5, 2, 3, "liter", "pitcher", (p, s) => `${p} liter of juice fills ${s} of a pitcher. How much juice, in liters, fills the whole pitcher?`), fixFlip("Dana", 2, 3, 4, 5, 3),
  ],
  forms: {
    A: [
      groups(9, 10, 3, 40, (t, e) => `Lia walks ${t} kilometer around a track. Each lap is ${e} kilometer. How many laps does Lia walk?`),
      oneGroup(3, 8, 2, 3, "pound", "flower bed", (p, s) => `${p} pound of seed covers ${s} of a flower bed. How much seed, in pounds, covers the whole flower bed?`),
      story(3, 4, 3, 8, "pound", "flour", "jar", "jars", 0), fixFlip("Marco", 3, 5, 2, 7, 2), area(5, 12, 2, 3, "sign", "yard"),
    ],
    B: [
      groups(4, 5, 2, 25, (t, e) => `A strip of felt is ${t} meter long. It is cut into pieces that are ${e} meter long. How many pieces are there?`),
      oneGroup(2, 5, 3, 4, "gallon", "wall", (p, s) => `${p} gallon of paint covers ${s} of a wall. How much paint, in gallons, covers the whole wall?`),
      story(2, 3, 2, 9, "pound", "rice", "box", "boxes", 3), fixFlip("Ivy", 3, 8, 5, 6, 1, true), area(4, 15, 3, 5, "poster", "meter"),
    ],
    C: [
      groups(15, 16, 5, 32, (t, e) => `A stack of tiles is ${t} inch tall. Each tile is ${e} inch thick. How many tiles are in the stack?`),
      oneGroup(2, 3, 3, 4, "quart", "pot", (p, s) => `${p} quart of soup fills ${s} of a pot. How much soup, in quarts, fills the whole pot?`),
      story(4, 5, 2, 15, "liter", "syrup", "bottle", "bottles", 2), fixFlip("Theo", 4, 7, 3, 5, 0), area(5, 16, 3, 4, "mirror", "yard"),
    ],
  },
  retention: [
    partOfGroup(5, 8, 3, 4, "trail", (p, f) => `A trail is ${f} mile long. Ravi has walked ${p} mile of it. What fraction of the trail has Ravi walked?`),
    oneGroup(3, 10, 2, 5, "ton", "driveway", (p, s) => `${p} ton of gravel covers ${s} of a driveway. How much gravel, in tons, covers the whole driveway?`), expression(5, 7, 2, 3, 1),
  ],
  placement: [
    [3, groups(3, 4, 1, 8, (t, e) => `A block of cheese weighs ${t} pound. It is cut into ${e}-pound servings. How many servings are there?`)], [3, expression(4, 9, 3, 5, 3)],
    [3, story(3, 5, 3, 10, "gallon", "lemonade", "jug", "jugs", 1)],
    [4, oneGroup(1, 2, 3, 5, "cup", "bowl", (p, s) => `${p} cup of batter fills ${s} of a bowl. How much batter, in cups, fills the whole bowl?`)],
    [4, partOfGroup(1, 3, 4, 5, "amount", (p, f) => `A recipe needs ${f} cup of milk. Zoe has only ${p} cup of milk. What fraction of the milk for the recipe does Zoe have?`)],
    [4, area(7, 18, 2, 3, "field", "kilometer")],
  ],
  public: [
    groups(7, 8, 1, 16, (t, e) => `A shop has ${t} pound of tea. It fills tins that hold ${e} pound each. How many tins can be filled?`), commonParts(5, 6, 3, 4, 12, "twelfths"),
    aboutOne(5, 6, 2, 5, 2), area(7, 20, 4, 5, "tabletop", "meter"),
    oneGroup(3, 8, 3, 5, "mile", "race", (p, s) => `Eli has run ${p} mile, which is ${s} of a race. How long is the whole race, in miles?`),
  ],
});

export const fracDivideFracPack: SkillPack = {
  skill: {
    id: "frac-divide-frac", order: 12, strand: "fractions", grade: 6, standard: "CCSS 6.NS.A.1", prerequisites: ["frac-times-frac", "frac-divide-unit"],
    title: "Divide a fraction by a fraction",
    objective: "Divide a fraction by a fraction to find how many groups there are or how much is in one group.",
    lesson: {
      intro: "Dividing by a fraction can answer two questions: how many groups fit, and how much is in one whole group.",
      workedExample: {
        problem: "1/2 cup of yogurt fills 2/3 of a bowl. How much yogurt fills the whole bowl?",
        steps: [
          "1/2 cup is the amount for 2/3 of a bowl, so the problem is 1/2 ÷ 2/3.",
          "2/3 of the bowl is 2 thirds. One third of the bowl holds 1/2 ÷ 2 = 1/4 cup.",
          "The whole bowl is 3 thirds, so it holds 3 × 1/4 = 3/4 cup.",
          "We divided by 2 and multiplied by 3. That is the same as 1/2 × 3/2 = 3/4.",
        ],
        answer: "3/4 cup",
      },
      keyIdea: "Dividing by a fraction is the same as multiplying by that fraction flipped over. Keep the first fraction as it is.",
    },
  },
  shortName: "dividing fractions by fractions",
  miniLesson: "Draw a bar for one whole bowl and shade 2/3 of it. Label the shaded part 1/2 cup and find one third, then the whole. Next, cut a 3/4 strip into 3/8 pieces. Ask which picture shows how many groups and which shows how much in one group.",
  misconceptionLabels: {
    "flipped-first": "Flipped the first number instead of the second",
    "flipped-both": "Flipped both numbers",
    "numerators-only": "Divided the numerators and ignored the denominators",
    "denominators-only": "Compared the denominators and ignored the numerators",
    "counted-parts-not-groups": "Counted single parts instead of groups",
    "kept-common-denominator": "Kept the common denominator after dividing",
    "always-more-than-one": "Thought dividing by a fraction always gives more than 1",
    "dividing-makes-smaller": "Thought dividing always makes a number smaller",
    "compared-with-one": "Compared each fraction with 1 instead of with each other",
    "cannot-divide-smaller": "Thought a smaller number cannot be divided by a greater one",
  },
  items,
};
