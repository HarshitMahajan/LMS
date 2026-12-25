import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";

const rows = (xs: number[], ys: number[]) => xs.map((x, i) => `x = ${x}, y = ${ys[i]}`).join("; ");
const reduced = (p: number, q: number) => (q / gcd(p, q) === 1 ? String(p / gcd(p, q)) : `${p / gcd(p, q)}/${q / gcd(p, q)}`);
const askK = "What is the constant of proportionality k in y = kx?";
const asFraction = "Write your answer as a fraction, not a mixed number.";

/** y = (p/q)·x, read from a table. */
function table(context: string, xs: [number, number, number], p: number, q: number, xMeans: string, yMeans: string): Draft {
  const ys = xs.map((x) => (x * p) / q);
  const k = reduced(p, q);
  return {
    family: `table-${context}-${p}-${q}`, responseType: "fraction", answer: k,
    prompt: `In a proportional table, x is ${xMeans} and y is ${yMeans}. The rows are ${rows(xs, ys)}. ${askK} ${asFraction}`,
    explanation: `Divide y by x in any row: ${ys[0]} ÷ ${xs[0]} = ${k}. The other rows give the same value, so k = ${k}.`,
    misconceptions: wrong(p / q, [[reduced(q, p), "inverted-rate"], [ys[0] - xs[0], "additive-pattern"], [ys[1] - ys[0], "used-row-change"], [ys[0], "copied-y-value"]]),
    hints: ["The constant k is the number that multiplies x to give y.", "To undo that multiplying, which number do you divide by which?", `Try the row with x = ${xs[0]}, then check your value with another row.`],
    alternateExample: "For the rows x = 20, y = 33 and x = 40, y = 66, y ÷ x is 33/20 both times, so k = 33/20.",
  };
}
/** Whole-number constant from one described pair. */
function described(context: string, x: number, k: number, say: (x: number, y: number) => string, xMeans: string, yMeans: string): Draft {
  const y = x * k;
  return {
    family: `described-${context}-${x}-${k}`, responseType: "whole_number", answer: String(k),
    prompt: `${say(x, y)} Let y be ${yMeans} and x be ${xMeans}. ${askK}`,
    explanation: `When x = ${x}, y = ${y}. So k = ${y} ÷ ${x} = ${k}, and the equation is y = ${k}x.`,
    misconceptions: wrong(k, [[y - x, "subtracted-instead"], [y * x, "multiplied-instead"], [y, "copied-y-value"], [x, "copied-x-value"]]),
    hints: ["First match each number in the story to x or y.", `You need a number that makes ${y} = k × ${x} true.`, "Divide y by x."],
    alternateExample: "A printer makes 24 cards in 4 minutes. With y as cards and x as minutes, k = 24 ÷ 4 = 6.",
  };
}
/** The story names x before y, so the order of the numbers does not match y ÷ x. y is less than x. */
function describedMix(x: number, y: number, xName: string, yName: string, unit: string, who: string): Draft {
  const k = reduced(y, x);
  return {
    family: `mix-${xName}-${yName}-${x}-${y}`, responseType: "fraction", answer: k,
    prompt: `${who} uses ${x} ${unit}s of ${xName} for every ${y} ${unit}s of ${yName}. Let y be the ${unit}s of ${yName} and x be the ${unit}s of ${xName}. ${askK} ${asFraction}`,
    explanation: `When x = ${x}, y = ${y}. So k = ${y} ÷ ${x} = ${k}. That means ${k} ${unit} of ${yName} for each ${unit} of ${xName}.`,
    misconceptions: wrong(y / x, [[reduced(x, y), "inverted-rate"], [reduced(y, x + y), "part-whole-mixup"]]),
    hints: ["Look at which quantity is x and which is y. The story may not give y first.", `Put the values into y = kx. What multiplies ${x} to give ${y}?`],
    alternateExample: "With 9 grams of salt for every 2 grams of pepper, let y be pepper and x be salt. Then k = 2 ÷ 9 = 2/9.",
  };
}
/** y = x ÷ n */
function divisor(context: string, n: number, yMeans: string, xMeans: string): Draft {
  return {
    family: `divisor-${context}-${n}`, responseType: "fraction", answer: `1/${n}`,
    prompt: `In the equation y = x ÷ ${n}, x is a number of ${xMeans} and y is the number of ${yMeans} they make. ${askK} Write your answer as a fraction.`,
    explanation: `Dividing by ${n} is the same as multiplying by 1/${n}. So y = (1/${n})x and k = 1/${n}.`,
    misconceptions: wrong(1 / n, [[n, "divisor-as-constant"]]),
    hints: ["In y = kx, the constant k multiplies x. Here x is being divided.", `What fraction can you multiply by to get the same result as dividing by ${n}?`],
    alternateExample: "The equation y = x ÷ 6 is the same as y = (1/6)x, so its constant is 1/6.",
  };
}
/** y = px ÷ q */
function scaled(context: string, p: number, q: number, says: string): Draft {
  return {
    family: `scaled-${context}-${p}-${q}`, responseType: "fraction", answer: `${p}/${q}`,
    prompt: `The equation y = ${p}x ÷ ${q} gives ${says}. ${askK} Write your answer as a fraction.`,
    explanation: `Dividing by ${q} is the same as multiplying by 1/${q}, so x is multiplied by ${p} × 1/${q} = ${p}/${q}. The equation is y = (${p}/${q})x and k = ${p}/${q}.`,
    misconceptions: wrong(p / q, [[`${q}/${p}`, "inverted-rate"], [p, "ignored-divisor"], [q, "divisor-as-constant"]]),
    hints: ["In y = kx, the constant k is one number that multiplies x. Here two steps happen to x.", "Put 1 in place of x. What do you get for y? Leave it as a fraction."],
    alternateExample: "The equation y = 7x ÷ 9 is the same as y = (7/9)x, so its constant is 7/9.",
  };
}
interface Story { gives: string; means: string; inverted: string; total: string; start: string }
function meaning(at: number, context: string, k: number, yUnit: string, xUnit: string, story: (k: number) => Story): Draft {
  const { gives, means, inverted, total, start } = story(k);
  return {
    family: `meaning-${context}-${k}`,
    ...choice(at, [{ label: means }, { label: inverted, code: "inverted-rate" }, { label: total, code: "constant-as-total" }, { label: start, code: "constant-as-start" }]),
    prompt: `The equation y = ${k}x gives ${gives}. What does the ${k} tell you?`,
    explanation: `When x = 1, y = ${k}. The constant is the unit rate, in ${yUnit} per ${xUnit}. ${means}.`,
    hints: ["What is y when x is 1?", `The constant is y ÷ x. Here y is in ${yUnit} and x is in ${xUnit}s. What does the word per tell you to put together?`],
    alternateExample: "If y = 3x gives the number of wheels on x tricycles, the 3 means each tricycle has 3 wheels.",
  };
}
/** The constant is p/q, which is printed as a fraction in parentheses unless it is whole. */
function matchEquation(at: number, xs: [number, number], p: number, q = 1): Draft {
  const ys = xs.map((x) => (x * p) / q);
  const gap = ys[0] - xs[0];
  const equation = (a: number, b: number) => `y = ${b === 1 ? a : `(${a}/${b})`}x`;
  return {
    family: `equation-${xs.join("-")}-${p}-${q}`,
    ...choice(at, [
      { label: equation(p, q) }, { label: equation(q, p), code: "inverted-rate" },
      { label: `y = x ${gap > 0 ? "+" : "−"} ${Math.abs(gap)}`, code: "additive-pattern" }, { label: `y = ${ys[0]}x`, code: "copied-y-value" },
    ]),
    prompt: `A proportional table has the rows ${rows(xs, ys)}. Which equation matches both rows?`,
    explanation: `${ys[0]} ÷ ${xs[0]} and ${ys[1]} ÷ ${xs[1]} both equal ${q === 1 ? p : `${p}/${q}`}, so the equation is ${equation(p, q)}.`,
    hints: ["The matching equation must work for both rows, not only the first one.", `Put x = ${xs[1]} into each equation. Which one gives the correct y?`],
    alternateExample: "The rows x = 2, y = 26 and x = 3, y = 39 match y = 13x, because 13 × 2 = 26 and 13 × 3 = 39.",
  };
}
/** The student either divides y by x (right) or subtracts. */
function readingError(at: number, isRight: boolean, name: string, xs: [number, number], k: number): Draft {
  const ys = xs.map((x) => x * k);
  const gap = ys[0] - xs[0];
  return {
    family: `reading-error-${xs.join("-")}-${k}`,
    ...choice(at, [
      { label: `${isRight ? "Yes" : "No"}. ${ys[0]} ÷ ${xs[0]} = ${k} and ${ys[1]} ÷ ${xs[1]} = ${k}, so k = ${k}.` },
      { label: `${isRight ? "No" : "Yes"}. ${ys[0]} − ${xs[0]} = ${gap}, so k = ${gap}.`, code: "additive-pattern" },
      { label: `No. ${xs[0]} ÷ ${ys[0]} = 1/${k} and ${xs[1]} ÷ ${ys[1]} = 1/${k}, so k = 1/${k}.`, code: "inverted-rate" },
      { label: `No. ${ys[1]} − ${ys[0]} = ${ys[1] - ys[0]}, so k = ${ys[1] - ys[0]}.`, code: "used-row-change" },
    ]),
    prompt: `The proportional relationship y = kx has the rows ${rows(xs, ys)}. ${name} says k = ${isRight ? k : gap}, because ${ys[0]} is ${isRight ? `${k} times` : `${gap} more than`} ${xs[0]}. Is ${name} right?`,
    explanation: `In y = kx, k multiplies x. ${xs[0]} × ${k} = ${ys[0]} and ${xs[1]} × ${k} = ${ys[1]}, so k = ${k}.${isRight ? "" : ` Multiplying x by ${gap} does not give y in either row.`}`,
    hints: [`Test ${name}'s number in the first row. Does it multiply ${xs[0]} to give ${ys[0]}?`, "k has to multiply x to give y, and the same k must work in every row."],
    alternateExample: "For x = 2, y = 22 and x = 10, y = 110, the difference changes from 20 to 100, but y ÷ x is 11 in both rows. So k = 11.",
  };
}
function twoOrders(at: number): Draft {
  return {
    family: "two-orders-yards-feet",
    ...choice(at, [
      { label: "Both. There are 3 feet per yard, and 1/3 yard per foot." },
      { label: "Only Lin. A constant of proportionality has to be a whole number.", code: "constant-must-be-whole" },
      { label: "Only Max. You always divide the first quantity by the second.", code: "one-order-only" },
      { label: "Neither. The constant is 4, because 6 − 2 = 4.", code: "additive-pattern" },
    ]),
    prompt: "A chart shows that 2 yards is 6 feet and 5 yards is 15 feet. Lin divides feet by yards. Max divides yards by feet. Each one says the result is a constant of proportionality. Who is right?",
    explanation: "Feet ÷ yards is 3 every time, so feet = 3 × yards. Yards ÷ feet is 1/3 every time, so yards = 1/3 × feet. Each constant is correct for its own equation.",
    hints: ["Do both divisions for the first pair. Then do them for the second pair.", "A constant of proportionality stays the same in every row. Does each person's result stay the same?"],
    alternateExample: "With 12 eggs in each carton, eggs ÷ cartons is 12 and cartons ÷ eggs is 1/12. Each one stays constant, and each has its own meaning.",
  };
}
function greatest(at: number): Draft {
  return {
    family: "greatest-mixed-forms",
    ...choice(at, [
      { label: "A table with the rows x = 2, y = 12; x = 5, y = 30" }, { label: "The equation y = 5x", code: "read-equation-only" },
      { label: "The equation y = x ÷ 9", code: "divisor-as-constant" }, { label: "A steady price: x = 9 pounds costs y = 36 dollars", code: "judged-by-size" },
    ]),
    prompt: "Each choice shows a proportional relationship between x and y. Which one has the greatest constant of proportionality k in y = kx?",
    explanation: "The constants are 12 ÷ 2 = 6 for the table, 5 for y = 5x, 1/9 for y = x ÷ 9, and 36 ÷ 9 = 4 for the price. The greatest is 6.",
    hints: ["Find k for each choice before you compare.", "For a table or a story, divide y by x. For an equation, look for the number that multiplies x."],
    alternateExample: "The equation y = 7x has k = 7. A table row with x = 4, y = 32 has k = 32 ÷ 4 = 8, which is greater.",
  };
}

export const constantProportionalityPack: SkillPack = {
  skill: {
    id: "constant-proportionality", order: 22, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.2b", prerequisites: ["proportional-table"],
    title: "Find and explain the constant of proportionality",
    objective: "Identify the constant of proportionality in a table, a description or an equation, and say what it means.",
    lesson: {
      intro: "When y is proportional to x, you can always multiply x by the same number to get y. That number is the constant of proportionality. We call it k in the equation y = kx.",
      workedExample: {
        problem: "A shop sells fabric by the yard. 5 yards cost $55 and 8 yards cost $88. Let y be the cost in dollars and x be the number of yards. Find k and say what it means.",
        steps: ["k is the number that multiplies x to give y, so k = y ÷ x.", "55 ÷ 5 = 11 and 88 ÷ 8 = 11. The value is the same both times, so k = 11.", "The equation is y = 11x.", "The unit is dollars per yard, so each yard costs $11."],
        answer: "k = 11, or $11 per yard",
      },
      keyIdea: "The constant k is y ÷ x. It tells how much y you get for each 1 of x.",
    },
  },
  shortName: "the constant of proportionality",
  miniLesson: "Give the group one story, such as 3 bags weigh 12 pounds. Have one student make a table, one write an equation in the form y = kx, and one finish the sentence “For each 1 bag...”. Ask everyone to point to the same constant in all three.",
  misconceptionLabels: {
    "used-row-change": "Used the change in y from one row to the next",
    "copied-y-value": "Used a y-value as the constant",
    "copied-x-value": "Used an x-value as the constant",
    "divisor-as-constant": "Used the number x is divided by as the constant",
    "ignored-divisor": "Used the number next to x and left out the division",
    "constant-as-total": "Read the constant as a total amount",
    "constant-as-start": "Read the constant as a starting amount or fee",
    "constant-must-be-whole": "Thought the constant has to be a whole number",
    "one-order-only": "Thought a rate can be divided in only one order",
    "read-equation-only": "Used the constant in the equation without finding the others",
    "judged-by-size": "Picked the largest numbers instead of dividing",
  },
  items: buildItems("constant-proportionality", 4, {
    practice: [
      described("tickets", 7, 5, (x, y) => `Every ride ticket at a fair has the same price. ${x} tickets cost $${y}.`, "the number of tickets", "the cost in dollars"),
      meaning(0, "movie", 9, "dollars", "ticket", (k) => ({ gives: "the cost y in dollars of x movie tickets", means: `Each ticket costs $${k}`, inverted: `You can buy ${k} tickets for $1`, total: `The total cost is always $${k}`, start: `You pay a $${k} fee before you buy any tickets` })),
      table("bows", [3, 6, 12], 5, 3, "the number of bows", "the feet of ribbon they use"),
      matchEquation(1, [4, 12], 3, 4),
      divisor("eggs", 12, "dozens", "eggs"),
      twoOrders(2),
      describedMix(5, 2, "sand", "cement", "scoop", "A builder"),
      readingError(3, false, "Rosa", [2, 6], 8),
    ],
    forms: {
      A: [
        table("apples", [4, 6, 10], 3, 2, "the number of pounds of apples", "the cost in dollars"),
        described("nuts", 8, 9, (x, y) => `A store charges the same price for each pound of nuts. ${x} pounds cost $${y}.`, "the number of pounds", "the cost in dollars"),
        scaled("tap", 3, 4, "the gallons of water y that a tap pours in x minutes"),
        meaning(1, "car", 55, "miles", "hour", (k) => ({ gives: "the distance y in miles that a car travels in x hours", means: `The car travels ${k} miles each hour`, inverted: `The car takes ${k} hours to travel 1 mile`, total: `The car travels ${k} miles in all`, start: `The car had gone ${k} miles before the trip began` })),
        readingError(2, true, "Hugo", [3, 5], 4),
      ],
      B: [
        table("drain", [6, 8, 14], 5, 2, "the minutes a drain is open", "the gallons of water that flow out"),
        described("cyclist", 3, 15, (x, y) => `A cyclist rides at a steady speed. The cyclist covers ${y} miles in ${x} hours.`, "the number of hours", "the distance in miles"),
        scaled("soap", 2, 7, "the cups of soap y needed for x gallons of water"),
        meaning(3, "printer", 18, "pages", "minute", (k) => ({ gives: "the number of pages y that a printer makes in x minutes", means: `The printer makes ${k} pages each minute`, inverted: `The printer takes ${k} minutes to make 1 page`, total: `The printer makes ${k} pages in all`, start: `The printer had made ${k} pages before the first minute` })),
        readingError(0, false, "Zara", [2, 5], 6),
      ],
      C: [
        table("bread", [4, 6, 10], 7, 2, "the batches of bread", "the cups of flour"),
        described("jars", 7, 13, (x, y) => `A machine fills jars at a steady rate. It fills ${y} jars in ${x} minutes.`, "the number of minutes", "the number of jars"),
        scaled("turtle", 5, 6, "the distance y in meters that a turtle walks in x minutes"),
        meaning(2, "pool", 14, "gallons", "minute", (k) => ({ gives: "the gallons of water y that a hose puts in a pool in x minutes", means: `The hose puts in ${k} gallons each minute`, inverted: `The hose takes ${k} minutes to put in 1 gallon`, total: `The hose puts in ${k} gallons in all`, start: `The hose had put in ${k} gallons before the first minute` })),
        readingError(1, false, "Amir", [4, 6], 3),
      ],
    },
    retention: [
      table("pillows", [6, 9, 15], 4, 3, "the number of pillows", "the yards of fabric they use"),
      scaled("seed", 3, 8, "the pounds of seed y that some birds eat in x days"),
      meaning(0, "bags", 25, "pounds", "bag", (k) => ({ gives: "the weight y in pounds of x bags of soil", means: `Each bag weighs ${k} pounds`, inverted: `It takes ${k} bags to weigh 1 pound`, total: `All the bags together weigh ${k} pounds`, start: `The weight is ${k} pounds before you add any bags` })),
    ],
    placement: [
      [3, described("wages", 4, 16, (x, y) => `Jada earns the same amount for each hour of yard work. She earns $${y} for ${x} hours.`, "the number of hours", "the money she earns in dollars")],
      [3, table("juice", [5, 10, 20], 6, 5, "the number of bottles", "the liters of juice they hold")],
      [3, matchEquation(2, [3, 8], 7)],
      [4, divisor("weeks", 7, "weeks", "days")],
      [4, meaning(1, "stairs", 20, "steps", "floor", (k) => ({ gives: "the number of steps y you climb to go up x floors", means: `You climb ${k} steps for each floor`, inverted: `You go up ${k} floors for each step`, total: `You climb ${k} steps in all`, start: `You climb ${k} steps before you start going up floors` }))],
      [4, readingError(3, true, "Nils", [4, 9], 5)],
    ],
    public: [
      table("shelf", [2, 4, 8], 9, 2, "the number of shelves", "the feet of board they use"),
      divisor("teams", 5, "teams", "players"),
      meaning(3, "stickers", 12, "stickers", "sheet", (k) => ({ gives: "the number of stickers y on x sheets", means: `Each sheet has ${k} stickers`, inverted: `There are ${k} sheets for each sticker`, total: `There are ${k} stickers in all`, start: `There are ${k} extra stickers that are not on a sheet` })),
      matchEquation(0, [6, 9], 2, 3),
      greatest(1),
    ],
  }),
};
