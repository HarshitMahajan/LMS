import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";

/** First worked example that does not print the item's own answer. */
export function safeExample(answer: number | string, options: string[]): string {
  const token = new RegExp(`(?<![\\d/])${answer}(?![\\d/])`);
  const found = options.find((o) => !token.test(o));
  if (!found) throw new Error(`Every example shows the answer ${answer}`);
  return found;
}
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

/** Two known rows add up to the row with the gap. */
function combine(title: string, x: string, y: string, a: number, b: number, p: number, q: number): Draft {
  const answer = b * (p + q);
  return {
    family: `combine-${slug(title)}`, responseType: "whole_number", answer: String(answer),
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${a * p} ${x}, ${b * p} ${y}. Row 2: ${a * q} ${x}, ${b * q} ${y}. Row 3: ${a * (p + q)} ${x}, ? ${y}. What number is missing?`,
    explanation: `${a * p} + ${a * q} = ${a * (p + q)}, so row 3 is row 1 and row 2 together. The missing number is ${b * p} + ${b * q} = ${answer}.`,
    misconceptions: wrong(answer, [[b * q + a * p, "added-same-amount"], [b * q, "copied-part"], [b * p, "copied-part"]]),
    hints: [`Look at the ${x}. How can the numbers in rows 1 and 2 make the number in row 3?`, `Whatever you did with the ${x}, do the same with the ${y}.`],
    alternateExample: safeExample(answer, [
      "The rows 16 pens, 18 points and 24 pens, 27 points add up to a new row: 40 pens, 45 points.",
      "The rows 6 shells, 8 beads and 9 shells, 12 beads add up to a new row: 15 shells, 20 beads.",
    ]),
  };
}
/** Half of one row. */
function halve(title: string, x: string, y: string, a: number, b: number): Draft {
  return {
    family: `halve-${slug(title)}`, responseType: "whole_number", answer: String(b),
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${2 * a} ${x}, ${2 * b} ${y}. Row 2: ${a} ${x}, ? ${y}. What number is missing?`,
    explanation: `${a} is half of ${2 * a}, so take half of ${2 * b} too. The missing number is ${b}.`,
    misconceptions: wrong(b, [[2 * b - a, "added-same-amount"], [4 * b, "wrong-multiplier"], [2 * b, "scaled-one-quantity"]]),
    hints: [`Compare the ${x} in the two rows. What was done to ${2 * a} to get ${a}?`, `Do the same thing to ${2 * b}.`],
    alternateExample: safeExample(b, ["A row of 20 hooks, 35 coats divided by 5 becomes 4 hooks, 7 coats.", "A row of 18 bolts, 27 nuts divided by 9 becomes 2 bolts, 3 nuts."]),
  };
}
/** One and a half times a row: halve it, then add the half back on. */
function halfAgain(title: string, x: string, y: string, a: number, b: number): Draft {
  return {
    family: `half-again-${slug(title)}`, responseType: "whole_number", answer: String(3 * b),
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${2 * a} ${x}, ${2 * b} ${y}. Row 2: ${3 * a} ${x}, ? ${y}. What number is missing?`,
    explanation: `Half of row 1 is ${a} ${x}, ${b} ${y}. Add that half to row 1: ${2 * a} + ${a} = ${3 * a} and ${2 * b} + ${b} = ${3 * b}.`,
    misconceptions: wrong(3 * b, [[2 * b + a, "added-same-amount"], [b, "stopped-at-helper-row"], [4 * b, "wrong-multiplier"], [2 * b, "scaled-one-quantity"]]),
    hints: ["Make a helper row first by taking half of both numbers in row 1.", `Which rows can you add to reach ${3 * a} ${x}? Add the ${y} from the same rows.`],
    alternateExample: safeExample(3 * b, [
      "From the row 20 steps, 14 meters, half is 10 steps, 7 meters. Together they make 30 steps, 21 meters.",
      "From the row 16 tickets, 34 dollars, half is 8 tickets, 17 dollars. Together they make 24 tickets, 51 dollars.",
    ]),
  };
}
/** The gap is in the first column, and row 2 is not a whole number of row 1s. */
function firstColumn(title: string, x: string, y: string, a: number, b: number, p: number, q: number): Draft {
  const answer = a * q;
  return {
    family: `first-column-${slug(title)}`, responseType: "whole_number", answer: String(answer),
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${a * p} ${x}, ${b * p} ${y}. Row 2: ? ${x}, ${b * q} ${y}. What number is missing?`,
    explanation: `Divide row 1 by ${p} to get a smaller row: ${a} ${x}, ${b} ${y}. Then ${b} × ${q} = ${b * q}, so the missing number is ${a} × ${q} = ${answer}.`,
    misconceptions: wrong(answer, [[a * p + b * (q - p), "added-same-amount"], [a, "stopped-at-helper-row"], [a * p, "scaled-one-quantity"]]),
    hints: [`Make a smaller helper row by dividing both numbers in row 1 by ${p}.`, `How many helper rows make ${b * q} ${y}? Use that many for the ${x} as well.`],
    alternateExample: safeExample(answer, [
      "Row 1 is 8 jars, 22 lids. Half is 4 jars, 11 lids. Three of those halves make 12 jars, 33 lids.",
      "Row 1 is 14 maps, 26 pins. Half is 7 maps, 13 pins. Three of those halves make 21 maps, 39 pins.",
    ]),
  };
}
/** Dividing a row leaves a fraction in the second column. */
function fractionRow(title: string, x: string, y: string, a: number, b: number, k: number): Draft {
  const g = gcd(b, k);
  const answer = `${b / g}/${k / g}`;
  return {
    family: `fraction-row-${slug(title)}`, responseType: "fraction", answer,
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${a * k} ${x}, ${b} ${y}. Row 2: ${a} ${x}, ? ${y}. What number is missing? Write a fraction.`,
    explanation: `${a * k} ÷ ${k} = ${a}, so divide ${b} by ${k} too. The missing number is ${b} ÷ ${k} = ${b}/${k}.`,
    misconceptions: wrong(b / k, [[`${k}/${b}`, "inverted-rate"], [b, "scaled-one-quantity"], [b * k, "wrong-multiplier"]]),
    hints: [`What do you divide ${a * k} by to get ${a}?`, `Divide ${b} by the same number. The result is less than one, so write the division as a fraction.`],
    alternateExample: safeExample(answer, ["A row of 21 posts, 5 gates divided by 7 becomes 3 posts, 5/7 of a gate.", "A row of 22 rods, 9 clamps divided by 11 becomes 2 rods, 9/11 of a clamp."]),
  };
}
/** Pick the row that shares the ratio. */
function rowBelongs(at: number, title: string, x: string, y: string, a: number, b: number, k: number): Draft {
  const row = (m: number, n: number) => `${m} ${x}, ${n} ${y}`;
  return {
    family: `row-belongs-${slug(title)}`,
    ...choice(at, [
      { label: row(a * k, b * k) }, { label: row(a * k, b + a * k - a), code: "added-same-amount" },
      { label: row(a * k, b), code: "scaled-one-quantity" }, { label: row(b * k, a * k), code: "reversed-order" },
    ]),
    prompt: `Every row of a ${title} table has the same ratio. One row is ${a} ${x}, ${b} ${y}. Which row could also be in the table?`,
    explanation: `${a} × ${k} = ${a * k} and ${b} × ${k} = ${b * k}. Both numbers were multiplied by ${k}, so the ratio is the same.`,
    hints: ["Two rows match when one multiplier works for both numbers.", `For each choice, find what ${a} was multiplied by. Then test that number on ${b}.`],
    alternateExample: "The row 5 lamps, 11 bulbs matches 20 lamps, 44 bulbs because both numbers were multiplied by 4.",
  };
}
/** Three rows agree and one was made by adding. */
function oddRow(at: number, x: string, y: string, a: number, b: number, good: [number, number, number], bad: number): Draft {
  const label = (m: number, n: number) => `x = ${m}, y = ${n}`;
  const before = Math.max(...good.filter((k) => k < bad));
  const badY = b * before + a * (bad - before);
  const goodRows = good.map((k) => label(a * k, b * k));
  return {
    family: `odd-row-${slug(x)}-${slug(y)}`,
    ...choice(at, [{ label: label(a * bad, badY) }, ...goodRows.map((r) => ({ label: r, code: "missed-constant-ratio" }))]),
    prompt: `In a table, x is the number of ${x} and y is the number of ${y}. Three of these four rows have the same ratio of x to y. Which row does not fit with the others?`,
    explanation: `Three rows have the ratio ${a} to ${b}: ${goodRows.join("; ")}. For x = ${a * bad}, that ratio gives y = ${b * bad}, not ${badY}.`,
    hints: ["In the matching rows, x and y are the same multiples of one small row.", "Shrink each row by dividing x and y by the same number. Look for the row that does not shrink to the same small row as the others."],
    alternateExample: "In x = 5, y = 35; x = 10, y = 70; x = 15, y = 75, the last row does not fit. Three times the first row would have y = 105.",
  };
}
/** Choose a step that is certain to give the next row. */
function method(at: number, title: string, x: string, y: string, a: number, b: number, p: number, q: number): Draft {
  const [y1, y2] = [b * p, b * q];
  return {
    family: `method-${slug(title)}`,
    ...choice(at, [
      { label: `Add the ${y} in both rows: ${y1} + ${y2}` }, { label: `Add ${a * p} to the ${y} in row 2: ${y2} + ${a * p}`, code: "added-same-amount" },
      { label: `Keep the ${y} from row 2: ${y2}`, code: "scaled-one-quantity" }, { label: `Multiply the ${y} in both rows: ${y1} × ${y2}`, code: "wrong-multiplier" },
    ]),
    prompt: `Every row of a ${title} table has the same ratio. Row 1: ${a * p} ${x}, ${y1} ${y}. Row 2: ${a * q} ${x}, ${y2} ${y}. You want a new row for ${a * (p + q)} ${x}. Which step gives the matching number of ${y}?`,
    explanation: `${a * p} + ${a * q} = ${a * (p + q)} joins the two rows, so join the ${y} as well: ${y1} + ${y2} = ${y1 + y2}.`,
    hints: [`How do ${a * p} and ${a * q} make ${a * (p + q)}?`, `Picture putting both groups of ${x} together. What happens to the two groups of ${y}?`],
    alternateExample: "Suppose 3 crates hold 48 melons and 4 crates hold 64 melons. Stack them together and 7 crates hold 112 melons.",
  };
}
/** A student shrinks a row, either by dividing (right) or by subtracting. */
function fixError(at: number, isRight: boolean, name: string, title: string, x: string, y: string, a: number, b: number, k: number): Draft {
  const less = a * k - a;
  const said = b * k - less;
  return {
    family: `fix-error-${slug(title)}`,
    ...choice(at, [
      ...(isRight
        ? [{ label: `Change nothing. ${b} ${y} is correct.` }, { label: `Subtract ${less} from both numbers, which gives ${said} ${y}.`, code: "added-same-amount" }]
        : [{ label: `Divide both numbers by ${k}, which gives ${b} ${y}.` }, { label: `Change nothing. ${said} ${y} is correct.`, code: "added-same-amount" }]),
      { label: `Change only the ${x} and keep ${b * k} ${y}.`, code: "scaled-one-quantity" }, { label: `Multiply ${b * k} by ${k}, which gives ${b * k * k} ${y}.`, code: "wrong-multiplier" },
    ]),
    prompt: `One row of a ${title} table is ${a * k} ${x}, ${b * k} ${y}. ${name} needs a row with the same ratio for ${a} ${x} and says, “${isRight
      ? `${a * k} divided by ${k} is ${a}, so I divide ${b * k} by ${k} and get ${b} ${y}.`
      : `${a} is ${less} less than ${a * k}, so I subtract ${less} from ${b * k} and get ${said} ${y}.`}” What should ${name} do?`,
    explanation: `${isRight ? `${name} is right. Dividing both numbers by the same number keeps the ratio.` : "Subtracting the same amount changes the ratio."} ${a * k} ÷ ${k} = ${a}, so ${b * k} ÷ ${k} = ${b} ${y}.`,
    hints: [`How many groups of ${a} ${x} fit in ${a * k} ${x}?`, `The ${y} split into that many groups too. Compare one group with ${name}'s number.`],
    alternateExample: "To shrink 33 seeds, 99 sprouts down to 3 seeds, divide both by 11. The new row is 3 seeds, 9 sprouts.",
  };
}

export const ratioTableItems = buildItems("ratio-table", 3, {
  practice: [
    halve("soup", "cups of lentils", "cups of water", 3, 8), rowBelongs(1, "bead pattern", "red beads", "blue beads", 3, 7, 4),
    combine("rice", "cups of rice", "cups of water", 2, 3, 2, 3), method(2, "delivery", "boxes", "kilograms", 3, 8, 2, 3),
    oddRow(3, "cans", "points", 2, 5, [1, 2, 3], 5), halfAgain("pancake", "cups of flour", "pancakes", 2, 7),
    fractionRow("bread", "cups of flour", "teaspoons of salt", 2, 3, 4), fixError(0, false, "Mia", "garden", "tomato plants", "liters of water", 3, 5, 4),
  ],
  forms: {
    A: [
      combine("juice", "cups of juice", "cups of soda water", 3, 4, 2, 3), halfAgain("muffin", "eggs", "muffins", 2, 11),
      fractionRow("plant food", "liters of water", "spoons of plant food", 2, 3, 5), oddRow(1, "tickets", "tokens", 2, 7, [1, 2, 5], 3),
      fixError(2, false, "Omar", "mural", "square meters", "minutes", 2, 7, 5),
    ],
    B: [
      combine("trail mix", "cups of nuts", "cups of raisins", 7, 2, 2, 3), halfAgain("smoothie", "bananas", "cups of milk", 4, 5),
      fractionRow("cleaning", "liters of water", "cups of vinegar", 3, 4, 5), oddRow(3, "laps", "minutes", 4, 9, [1, 3, 5], 4),
      fixError(0, true, "Priya", "camping", "tents", "campers", 3, 8, 4),
    ],
    C: [
      combine("concrete", "buckets of cement", "buckets of sand", 2, 5, 2, 3), halfAgain("pizza", "pizzas", "students", 4, 10),
      fractionRow("dough", "cups of flour", "packets of yeast", 3, 2, 5), oddRow(2, "pages", "stickers", 3, 8, [1, 2, 4], 3),
      fixError(1, false, "Leo", "mail route", "kilometers", "stops", 2, 6, 5),
    ],
  },
  retention: [
    combine("paint", "cans of blue paint", "cans of white paint", 4, 7, 2, 3), halfAgain("reading", "chapters", "pages", 3, 13),
    fixError(3, true, "Zoe", "bracelet", "bracelets", "beads", 2, 14, 4),
  ],
  placement: [
    [2, halve("tea", "tea bags", "cups of water", 3, 7)], [2, rowBelongs(0, "bouquet", "roses", "daisies", 2, 9, 3)],
    [3, combine("knitting", "hours", "rows of stitches", 2, 11, 2, 3)], [3, halfAgain("printing", "minutes", "posters", 2, 9)],
    [3, oddRow(2, "hours", "kilometers hiked", 2, 9, [2, 3, 5], 4)], [4, firstColumn("tile pattern", "gray tiles", "white tiles", 4, 5, 2, 3)],
  ],
  public: [
    rowBelongs(3, "fish tank", "tetras", "snails", 5, 2, 3), combine("salad", "spoons of vinegar", "spoons of oil", 2, 7, 2, 3),
    halfAgain("craft", "meters of yarn", "tassels", 3, 8), firstColumn("harvest", "minutes", "peaches", 2, 9, 2, 5),
    method(1, "bus", "buses", "riders", 1, 40, 2, 3),
  ],
});

export const ratioTablePack: SkillPack = {
  skill: {
    id: "ratio-table", order: 15, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.3a", prerequisites: ["ratio-scale"],
    title: "Complete a table of equivalent ratios",
    objective: "Find a missing number in a ratio table by multiplying, dividing or adding rows.",
    lesson: {
      intro: "In a ratio table, every row shows the same ratio. You can use the rows you know to build the row you need.",
      workedExample: {
        problem: "Every row of a snack table has the same ratio. Row 1: 4 cups of oats, 30 bars. Row 2: 6 cups of oats, ? bars. What number is missing?",
        steps: [
          "No whole number times 4 makes 6, so make a helper row.",
          "Take half of both numbers in row 1: 2 cups of oats, 15 bars.",
          "Add row 1 and the helper row. The oats are 4 + 2 = 6 cups.",
          "Add the bars from the same rows: 30 + 15 = 45.",
        ],
        answer: "45 bars",
      },
      keyIdea: "Multiply or divide both numbers in a row by the same number, or add two whole rows. The ratio stays the same.",
    },
  },
  shortName: "ratio tables",
  miniLesson: "Write the row 4 cups, 30 bars on a strip of paper. Fold it to make the half row, then place strips together to build rows for 6, 8 and 10 cups. Ask why adding whole rows works but adding 2 to both numbers does not.",
  misconceptionLabels: {
    "wrong-multiplier": "Scaled by the wrong number, or up instead of down",
    "stopped-at-helper-row": "Found a helper row but did not finish",
  },
  items: ratioTableItems,
};
