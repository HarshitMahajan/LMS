import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";

const numbers = (text: string): string[] => text.match(/\d+(?:\.\d+)?(?:\/\d+)?/g) ?? [];

/** Picks the example that shares the fewest numbers with the question and never shows a number that belongs to the answer. */
export function pickExample(prompt: string, answer: string, bank: string[]): string {
  const asked = numbers(prompt);
  const secret = numbers(answer).filter((n) => n === answer || !asked.includes(n));
  const shared = (text: string) => numbers(text).filter((n) => asked.includes(n)).length;
  const safe = bank.filter((text) => !numbers(text).some((n) => secret.includes(n)));
  if (safe.length === 0) throw new Error(`No safe example for: ${prompt}`);
  return safe.reduce((best, text) => (shared(text) < shared(best) ? text : best));
}

const writeExamples = [
  "10 stamps cost $20, so 1 stamp costs $2. With c for the cost and s for the number of stamps, c = 2s.",
  "2 ropes are 22 feet long in all, so 1 rope is 11 feet. With f for feet and r for ropes, f = 11r.",
];
const useExamples = [
  "In y = 7x, put 2 in place of x: y = 7 × 2 = 14.",
  "In y = 3x, put 11 in place of x: y = 3 × 11 = 33.",
];
const undoExamples = [
  "In y = 4x, suppose y = 20. Then 20 = 4x, and 20 ÷ 4 = 5, so x = 5.",
  "In y = 3x, suppose y = 30. Then 30 = 3x, and 30 ÷ 3 = 10, so x = 10.",
];

/** The four labels are: the amount for one, the inverted amount, the number as a count, the number as a fixed total. */
function meaning(at: number, slug: string, k: number, equation: string, gives: string, labels: [string, string, string, string]): Draft {
  const x = equation.slice(-1);
  return {
    family: `meaning-${slug}`,
    prompt: `The equation ${equation} gives ${gives}. What does the ${k} tell you?`,
    ...choice(at, [
      { label: labels[0] }, { label: labels[1], code: "inverted-rate" }, { label: labels[2], code: "misread-constant" }, { label: labels[3], code: "misread-constant" },
    ]),
    explanation: `When ${x} = 1, the equation gives ${k} × 1 = ${k}. So ${k} is the amount for one. ${labels[0]}.`,
    hints: [`Look at what ${x} stands for in the equation.`, `Put 1 in place of ${x} and see what the equation gives.`],
    alternateExample: "In d = 65h, d is miles and h is hours. When h = 1, d = 65, so the car goes 65 miles in each hour.",
  };
}

interface PairText { slug: string; facts: string; y: string; yIs: string; x: string; xIs: string; one: string }
function fromPair(at: number, n: number, k: number, t: PairText): Draft {
  const total = n * k;
  const prompt = `${t.facts} Let ${t.y} be ${t.yIs} and let ${t.x} be ${t.xIs}. Which equation is correct?`;
  const label = `${t.y} = ${k}${t.x}`;
  return {
    family: `write-pair-${t.slug}`, prompt,
    ...choice(at, [
      { label }, { label: `${t.y} = ${total}${t.x}`, code: "total-as-constant" },
      { label: `${t.x} = ${k}${t.y}`, code: "swapped-variables" }, { label: `${t.y} = ${t.x} + ${total - n}`, code: "additive-pattern" },
    ]),
    explanation: `The amount for ${t.one} is ${total} ÷ ${n} = ${k}. Multiply that by ${t.x} to get ${t.y}, so ${label}.`,
    hints: [`Find the amount for ${t.one} first.`, `To get ${t.y}, multiply the amount for ${t.one} by ${t.x}.`],
    alternateExample: pickExample(prompt, label, writeExamples),
  };
}

function fromTable(at: number, slug: string, about: string, y: string, x: string, xs: [number, number, number], k: number): Draft {
  const rows = xs.map((v) => `${x} = ${v}, ${y} = ${v * k}`).join("; ");
  const label = `${y} = ${k}${x}`;
  return {
    family: `write-table-${slug}`,
    prompt: `${about} The table has these rows: ${rows}. Which equation fits every row?`,
    ...choice(at, [
      { label }, { label: `${y} = ${x} + ${xs[0] * k - xs[0]}`, code: "additive-pattern" },
      { label: `${x} = ${k}${y}`, code: "swapped-variables" }, { label: `${y} = ${xs[0] * k}${x}`, code: "total-as-constant" },
    ]),
    explanation: `${y} ÷ ${x} is the same in every row: ${xs.map((v) => `${v * k} ÷ ${v} = ${k}`).join(", ")}. So ${label}.`,
    hints: [`Divide ${y} by ${x} in each row. What stays the same?`, "Test an equation in more than one row, not just the first."],
    alternateExample: "Rows a = 7, b = 63 and a = 8, b = 72 both give b ÷ a = 9, so b = 9a.",
  };
}

function forward(slug: string, y: string, x: string, k: number, value: number, gives: string, ask: string): Draft {
  const prompt = `The equation ${y} = ${k}${x} gives ${gives}. ${ask}`;
  return {
    family: `forward-${slug}`, prompt, responseType: "whole_number", answer: String(k * value),
    explanation: `Put ${value} in place of ${x}: ${y} = ${k} × ${value} = ${k * value}.`,
    misconceptions: wrong(k * value, [[k + value, "additive-pattern"], [`${k}${value}`, "digits-side-by-side"]]),
    hints: [`${k}${x} means ${k} times ${x}.`, `The question tells you ${x} is ${value}. Put ${value} in place of ${x}.`],
    alternateExample: pickExample(prompt, String(k * value), useExamples),
  };
}

function backward(slug: string, y: string, x: string, k: number, answer: number, gives: string, ask: (total: number) => string): Draft {
  const total = k * answer;
  const prompt = `The equation ${y} = ${k}${x} gives ${gives}. ${ask(total)}`;
  return {
    family: `backward-${slug}`, prompt, responseType: "whole_number", answer: String(answer),
    explanation: `Put ${total} in place of ${y}: ${total} = ${k}${x}. Then ${x} = ${total} ÷ ${k} = ${answer}.`,
    misconceptions: wrong(answer, [[total * k, "multiplied-instead"], [total - k, "subtracted-instead"]]),
    hints: [`Decide which letter ${total} belongs to.`, `Put ${total} in place of ${y}. ${k} times what number makes ${total}?`],
    alternateExample: pickExample(prompt, String(answer), undoExamples),
  };
}

function constant(slug: string, y: string, x: string, n: number, total: number, facts: string, one: string): Draft {
  const g = gcd(total, n);
  const answer = `${total / g}/${n / g}`;
  return {
    family: `constant-${slug}`, responseType: "fraction", answer,
    prompt: `${facts} The equation is ${y} = k${x}. What is k? Write a fraction.`,
    explanation: `k is the amount for ${one}: ${total} ÷ ${n} = ${total}/${n}, which is the same as ${answer}.`,
    misconceptions: wrong(total / n, [[`${n}/${total}`, "inverted-rate"], [total - n, "additive-pattern"]]),
    hints: [`k is the amount for ${one}.`, `Put the numbers you know into ${y} = k${x}: ${total} = k × ${n}. What undoes multiplying by ${n}?`],
    alternateExample: "If 5 kites use 11 yards of string and s = kn, then 11 = k × 5, so k = 11/5.",
  };
}

interface UseText { slug: string; y: string; x: string; relation: string; fact: string; ask: string; one: string }
function findAndUse(n: number, k: number, value: number, t: UseText): Draft {
  const total = n * k;
  const prompt = `${t.relation}, so ${t.y} = k${t.x}. ${t.fact} ${t.ask}`;
  return {
    family: `find-use-${t.slug}`, prompt, responseType: "whole_number", answer: String(k * value),
    explanation: `First find k: ${total} ÷ ${n} = ${k}, so ${t.y} = ${k}${t.x}. Then ${t.y} = ${k} × ${value} = ${k * value}.`,
    misconceptions: wrong(k * value, [[total + value - n, "additive-pattern"], [k, "stopped-at-unit-rate"], [total * value, "total-as-constant"]]),
    hints: [`Find k first. It is the amount for ${t.one}.`, `Write the equation with your value of k, then put ${value} in place of ${t.x}.`],
    alternateExample: pickExample(prompt, String(k * value), [
      "If y = kx and y = 22 when x = 2, then k = 11. When x = 10, y = 11 × 10 = 110.",
      "If y = kx and y = 30 when x = 6, then k = 5. When x = 20, y = 5 × 20 = 100.",
    ]),
  };
}

/** There are k `many` (y) for each `single` (x). The student in the item either gets the equation right or swaps the letters. */
function judgeEquation(at: number, slug: string, isRight: boolean, who: string, fact: string, k: number, y: string, many: string, x: string, ones: string, single: string): Draft {
  const right = `${y} = ${k}${x}`;
  const swapped = `${x} = ${k}${y}`;
  return {
    family: `judge-${slug}`,
    prompt: `${fact} ${who} uses ${y} for the number of ${many} and ${x} for the number of ${ones}, and writes ${isRight ? right : swapped}. Which statement about ${who}'s equation is true?`,
    ...choice(at, [
      ...(isRight
        ? [{ label: "It is correct as written." }, { label: `It is reversed. It should be ${swapped}.`, code: "swapped-variables" }]
        : [{ label: `It is reversed. It should be ${right}.` }, { label: "It is correct as written.", code: "swapped-variables" }]),
      { label: `It should be ${y} = ${x} + ${k}.`, code: "additive-pattern" },
      { label: `It should be ${x} = ${y} + ${k}.`, code: "additive-pattern" },
    ]),
    explanation: `1 ${single} means ${k} ${many}, so ${x} = 1 goes with ${y} = ${k}. ${isRight
      ? `${who}'s equation gives ${k} = ${k} × 1, which is true.`
      : `${who}'s equation would need 1 = ${k} × ${k}, which is false.`} To get the number of ${many}, multiply the number of ${ones} by ${k}: ${right}.`,
    hints: [`Think about just 1 ${single}. How many ${many} go with it?`, `Put those two numbers into ${who}'s equation. Are both sides equal?`],
    alternateExample: "Each hand has 5 fingers. With f for fingers and h for hands, 2 hands have 10 fingers, and f = 5h gives 10 = 5 × 2.",
  };
}

function whichProportional(at: number, y: string, x: string, k: string, add: number, slope: number, over: number): Draft {
  return {
    family: `which-${y}-${x}`,
    prompt: `Which equation shows that ${y} is proportional to ${x}?`,
    ...choice(at, [
      { label: `${y} = (${k})${x}` }, { label: `${y} = ${x} + ${add}`, code: "additive-pattern" },
      { label: `${y} = ${slope}${x} + ${add}`, code: "treated-as-proportional" }, { label: `${y} = ${over} ÷ ${x}`, code: "treated-as-proportional" },
    ]),
    explanation: `In ${y} = (${k})${x}, ${y} is always the same number times ${x}, with nothing added. The constant can be a fraction. In the other equations, ${y} does not double when ${x} doubles.`,
    hints: [`${y} is proportional to ${x} when ${y} is always the same number times ${x}.`, `Try ${x} = 1 and then ${x} = 2 in each equation. Does ${y} double too?`],
    alternateExample: "b = 9a is proportional: a = 1 gives 9 and a = 2 gives 18. b = a + 9 is not: a = 1 gives 10 and a = 2 gives 11.",
  };
}

const items = buildItems("proportion-equation", 4, {
  practice: [
    meaning(2, "muffins", 4, "c = 4n", "the cost c, in dollars, of n muffins", ["Each muffin costs $4", "Every 4 muffins cost $1", "There are 4 muffins", "The total cost is always $4"]),
    fromPair(0, 5, 9, { slug: "movie", facts: "5 movie tickets cost $45, and every ticket costs the same.", y: "c", yIs: "the total cost in dollars", x: "t", xIs: "the number of tickets", one: "1 ticket" }),
    fromTable(3, "jam", "A cook tracks the cups of strawberries s needed for b batches of jam.", "s", "b", [2, 3, 5], 6),
    forward("bus", "d", "t", 55, 6, "the distance d, in miles, that a bus travels in t hours", "How many miles does the bus travel in 6 hours?"),
    backward("tank", "w", "h", 8, 12, "the liters of water w that leak from a tank in h hours", (t) => `How many hours does it take for ${t} liters to leak out?`),
    constant("flour", "f", "b", 4, 10, "4 batches of rolls use 10 cups of flour. The cups of flour f are proportional to the number of batches b.", "1 batch"),
    findAndUse(4, 7, 9, { slug: "cherries", y: "c", x: "p", relation: "The cost c, in dollars, is proportional to the pounds of cherries p", fact: "4 pounds cost $28.", ask: "How many dollars do 9 pounds cost?", one: "1 pound" }),
    judgeEquation(1, "eggs", false, "Noor", "Each carton holds 12 eggs.", 12, "e", "eggs", "c", "cartons", "carton"),
  ],
  forms: {
    A: [
      fromPair(1, 6, 7, { slug: "chairs", facts: "6 identical chairs weigh 42 kilograms in all.", y: "w", yIs: "the total weight in kilograms", x: "c", xIs: "the number of chairs", one: "1 chair" }),
      backward("aquarium", "c", "t", 14, 9, "the cost c, in dollars, of t aquarium tickets", (t) => `A group pays $${t}. How many tickets does it buy?`),
      constant("ribbon", "r", "b", 6, 14, "6 identical bows use 14 feet of ribbon. The feet of ribbon r are proportional to the number of bows b.", "1 bow"),
      findAndUse(3, 18, 7, { slug: "beads", y: "b", x: "n", relation: "The number of beads b is proportional to the number of necklaces n", fact: "3 necklaces use 54 beads.", ask: "How many beads do 7 necklaces use?", one: "1 necklace" }),
      judgeEquation(3, "strings", false, "Eli", "Each guitar has 6 strings.", 6, "s", "strings", "g", "guitars", "guitar"),
    ],
    B: [
      fromPair(3, 7, 8, { slug: "melons", facts: "7 full crates hold 56 melons, and every crate holds the same number.", y: "m", yIs: "the total number of melons", x: "c", xIs: "the number of crates", one: "1 crate" }),
      backward("shelves", "b", "s", 18, 8, "the number of books b that fit on s shelves", (t) => `A library needs room for ${t} books. How many shelves does it need?`),
      constant("soil", "s", "p", 9, 24, "9 identical pots use 24 cups of soil. The cups of soil s are proportional to the number of pots p.", "1 pot"),
      findAndUse(4, 17, 6, { slug: "hose", y: "w", x: "t", relation: "The liters of water w from a hose are proportional to the time t in minutes", fact: "In 4 minutes it gives 68 liters.", ask: "How many liters does it give in 6 minutes?", one: "1 minute" }),
      judgeEquation(0, "slices", true, "Tara", "Each pizza is cut into 8 slices.", 8, "s", "slices", "p", "pizzas", "pizza"),
    ],
    C: [
      fromPair(0, 9, 6, { slug: "vans", facts: "9 full vans carry 54 passengers, and every van carries the same number.", y: "p", yIs: "the total number of passengers", x: "v", xIs: "the number of vans", one: "1 van" }),
      backward("reading", "m", "d", 15, 7, "the total minutes m that a student has read after d days", (t) => `After how many days has the student read for ${t} minutes?`),
      constant("birdhouse", "w", "b", 8, 18, "8 identical birdhouses use 18 feet of wood. The feet of wood w are proportional to the number of birdhouses b.", "1 birdhouse"),
      findAndUse(3, 16, 8, { slug: "pages", y: "p", x: "t", relation: "The number of pages p a printer makes is proportional to the time t in minutes", fact: "In 3 minutes it makes 48 pages.", ask: "How many pages does it make in 8 minutes?", one: "1 minute" }),
      judgeEquation(2, "weeks", false, "Marco", "Each week has 7 days.", 7, "d", "days", "w", "weeks", "week"),
    ],
  },
  retention: [
    fromPair(2, 8, 20, { slug: "spools", facts: "8 identical spools hold 160 yards of ribbon.", y: "y", yIs: "the total yards of ribbon", x: "s", xIs: "the number of spools", one: "1 spool" }),
    backward("corn", "p", "r", 13, 6, "the number of corn plants p in r rows", (t) => `A garden has ${t} corn plants. How many rows is that?`),
    findAndUse(4, 15, 9, { slug: "sugar", y: "g", x: "j", relation: "The grams of sugar g are proportional to the number of jars j", fact: "4 jars use 60 grams of sugar.", ask: "How many grams do 9 jars use?", one: "1 jar" }),
  ],
  placement: [
    [3, forward("plants", "c", "p", 8, 7, "the cost c, in dollars, of p plants", "How many dollars do 7 plants cost?")],
    [3, meaning(1, "pencils", 24, "p = 24b", "the number of pencils p in b full boxes", ["Each box holds 24 pencils", "Each pencil is in 24 boxes", "There are 24 boxes", "There are 24 pencils in all"])],
    [3, fromPair(0, 4, 3, { slug: "tiles", facts: "4 identical floor tiles cost $12.", y: "c", yIs: "the total cost in dollars", x: "t", xIs: "the number of tiles", one: "1 tile" })],
    [4, backward("truck", "d", "g", 12, 11, "the distance d, in miles, that a truck can go on g gallons of gas", (t) => `How many gallons does the truck need to go ${t} miles?`)],
    [4, constant("yogurt", "y", "s", 6, 9, "6 identical smoothies use 9 cups of yogurt. The cups of yogurt y are proportional to the number of smoothies s.", "1 smoothie")],
    [4, whichProportional(3, "y", "x", "1/4", 4, 3, 4)],
  ],
  public: [
    meaning(0, "hose", 9, "w = 9m", "the liters of water w that a hose pours in m minutes", ["The hose pours 9 liters in each minute", "The hose takes 9 minutes to pour each liter", "The hose runs for 9 minutes", "The hose pours 9 liters in all"]),
    fromTable(2, "typing", "Lena counts the words w she types in m minutes.", "w", "m", [3, 4, 6], 40),
    forward("printer", "p", "m", 24, 5, "the number of pages p that a printer makes in m minutes", "How many pages does it make in 5 minutes?"),
    whichProportional(3, "d", "t", "2/3", 2, 3, 6),
    judgeEquation(1, "minutes", true, "Sofia", "Each minute has 60 seconds.", 60, "s", "seconds", "m", "minutes", "minute"),
  ],
});

export const proportionEquationPack: SkillPack = {
  shortName: "equations for proportional relationships",
  miniLesson: "Give each pair a price tag for one item. Have them list costs for 1, 2, 3 and 10 items, then write one equation that gives every cost. Swap the two letters and test 1 item to see why the order matters.",
  skill: {
    id: "proportion-equation", order: 23, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.2c", prerequisites: ["constant-proportionality"],
    title: "Write and use the equation y = kx",
    objective: "Write an equation y = kx for a proportional relationship and use it to find either quantity.",
    lesson: {
      intro: "When two quantities are proportional, one equation can give you every pair of values. The equation has the form y = kx, where k is the amount of y for each 1 of x.",
      workedExample: {
        problem: "3 identical bags of soil weigh 60 pounds. Write an equation for the weight w, in pounds, of b bags. Then find the weight of 8 bags.",
        steps: ["Find the amount for 1 bag: 60 ÷ 3 = 20 pounds, so k = 20.", "The weight is 20 times the number of bags: w = 20b.", "Check with the numbers you were given: 20 × 3 = 60.", "Put 8 in place of b: w = 20 × 8 = 160."],
        answer: "w = 20b, and 8 bags weigh 160 pounds",
      },
      keyIdea: "Find the amount for one, k. Then use y = kx: multiply x by k to get y, or divide y by k to get x.",
    },
  },
  misconceptionLabels: {
    "swapped-variables": "Put the two variables in each other's place in the equation",
    "total-as-constant": "Used a total as the constant instead of the amount for one",
    "digits-side-by-side": "Read a number next to a letter as digits instead of multiplication",
    "misread-constant": "Read the constant as a count or a fixed total instead of an amount for one",
    "treated-as-proportional": "Treated a relationship that is not proportional as proportional",
  },
  items,
};
