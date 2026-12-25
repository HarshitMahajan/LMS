import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

/*
 * Checks, placement and delayed items stay inside 5.NF.B.4. Judging a product by the size of a factor is 5.NF.B.5,
 * so it appears only in practice and the public set, as a way to check an answer.
 */

type F = [n: number, d: number];
const show = ([n, d]: F) => `${n}/${d}`;
const times = (x: F, y: F): F => [x[0] * y[0], x[1] * y[1]];
const ANY = "Any equivalent fraction counts.";
const work = (x: F, y: F) => `${show(x)} × ${show(y)} = (${x[0]} × ${y[0]})/(${x[1]} × ${y[1]}) = ${show(times(x, y))}.`;

const productRules = (x: F, y: F) => wrong((x[0] * y[0]) / (x[1] * y[1]), [
  [`${x[0] + y[0]}/${x[1] + y[1]}`, "added-tops-and-bottoms"], [`${x[0] * y[1] + y[0] * x[1]}/${x[1] * y[1]}`, "added-not-multiplied"],
  [`${x[0] * y[1]}/${x[1] * y[0]}`, "multiplied-diagonally"], [`${y[0] * x[1]}/${y[1] * x[0]}`, "multiplied-diagonally"],
]);

function product(x: F, y: F): Draft {
  return {
    family: `product-${x.join("-")}-${y.join("-")}`, responseType: "fraction", answer: show(times(x, y)),
    prompt: `Multiply: ${show(x)} × ${show(y)}. ${ANY}`,
    explanation: `Multiply the numerators, then multiply the denominators. ${work(x, y)}`,
    misconceptions: productRules(x, y),
    hints: [`${show(x)} × ${show(y)} means ${show(x)} of ${show(y)}. Should the answer be more or less than ${show(y)}?`, "Multiply the two denominators to find the size of the new parts.", "Multiply the two numerators to count those parts."],
    alternateExample: "2/9 × 4/11 = (2 × 4)/(9 × 11) = 8/99.",
  };
}
function partOfPart(slug: string, whole: F, part: F, story: (whole: string, part: string) => string): Draft {
  const one = wrong((part[0] * whole[0]) / (part[1] * whole[1]), [[show(part), "used-one-fraction"], [show(whole), "used-one-fraction"]]);
  return {
    family: `part-${slug}`, responseType: "fraction", answer: show(times(part, whole)),
    prompt: `${story(show(whole), show(part))} ${ANY}`,
    explanation: `You need ${show(part)} of ${show(whole)}, so multiply. ${work(part, whole)}`,
    misconceptions: { ...productRules(part, whole), ...one },
    hints: [`Draw a rectangle for the whole. Mark ${show(whole)} of it first.`, `Next, take ${show(part)} of the piece you marked, not ${show(part)} of the whole rectangle.`, `Finding ${show(part)} of ${show(whole)} is multiplying. Write the multiplication.`],
    alternateExample: "4/11 of a wall is painted, and 2/9 of the painted part is blue. 2/9 × 4/11 = 8/99 of the wall is blue.",
  };
}
function grid(rows: number, cols: number, tall: number, wide: number): Draft {
  const all = rows * cols;
  const shaded = tall * wide;
  return {
    family: `grid-${rows}-${cols}-${tall}-${wide}`, responseType: "fraction", answer: `${shaded}/${all}`,
    prompt: `A square is cut into ${rows} equal rows and ${cols} equal columns. This makes small boxes that are all the same size. The shaded part is a rectangle ${tall} rows tall and ${wide} columns wide. What fraction of the square is shaded? ${ANY}`,
    explanation: `The square has ${rows} × ${cols} = ${all} small boxes, and ${tall} × ${wide} = ${shaded} of them are shaded. That is ${shaded}/${all}, the same as ${tall}/${rows} × ${wide}/${cols}.`,
    misconceptions: wrong(shaded / all, [
      [`${tall + wide}/${rows + cols}`, "added-tops-and-bottoms"], [`${shaded}/${all - shaded}`, "part-to-part"], [`${all - shaded}/${all}`, "wrong-part"],
    ]),
    hints: ["How many small boxes are in the whole square?", "How many small boxes are in the shaded rectangle? Compare that number with all the boxes."],
    alternateExample: "A square has 9 rows and 11 columns, so 99 boxes. A shaded rectangle 2 rows tall and 4 columns wide covers 8 of them, or 8/99.",
  };
}
function area(thing: string, unit: string, x: F, y: F): Draft {
  const [a, b, c, d] = [...x, ...y];
  return {
    family: `area-${thing.replace(/\s+/g, "-")}`, responseType: "fraction", answer: show(times(x, y)),
    prompt: `A rectangular ${thing} is ${show(x)} ${unit} long and ${show(y)} ${unit} wide. What is its area in square ${unit === "foot" ? "feet" : `${unit}s`}? ${ANY}`,
    explanation: `Area is length × width. ${work(x, y)}`,
    misconceptions: { ...productRules(x, y), ...wrong((a * c) / (b * d), [[`${2 * (a * d + c * b)}/${b * d}`, "found-perimeter"]]) },
    hints: ["How do you find the area of a rectangle when the sides are whole numbers? Fractions work the same way.", `Write length × width using ${show(x)} and ${show(y)}.`],
    alternateExample: "A card 4/11 meter long and 2/9 meter wide has an area of 4/11 × 2/9 = 8/99 square meter.",
  };
}
function missing(x: F, d: number, n: number): Draft {
  const [p, q] = times(x, [n, d]);
  return {
    family: `missing-${x.join("-")}-${n}-${d}`, responseType: "whole_number", answer: String(n),
    prompt: `Find the missing numerator: ${show(x)} × ?/${d} = ${p}/${q}`,
    explanation: `The numerators multiply to make ${p}, and ${x[0]} × ${n} = ${p}. The denominators also match: ${x[1]} × ${d} = ${q}.`,
    misconceptions: wrong(n, [[p - x[0], "subtracted-to-find-factor"], [p, "copied-part"]]),
    hints: ["When you multiply fractions, you multiply one numerator by the other numerator.", `What number times ${x[0]} makes ${p}?`],
    alternateExample: "In 5/7 × ?/11 = 20/77, the numerators show 5 × ? = 20, so the missing numerator is 4.",
  };
}
function expression(slug: string, whole: F, part: F, at: number, story: (whole: string, part: string) => string): Draft {
  return {
    family: `expression-${slug}`,
    ...choice(at, [
      { label: `${show(part)} × ${show(whole)}` }, { label: `${show(whole)} − ${show(part)}`, code: "subtracted-the-fractions" },
      { label: `${show(whole)} ÷ ${show(part)}`, code: "divided-the-fractions" }, { label: `${show(whole)} + ${show(part)}`, code: "added-not-multiplied" },
    ]),
    prompt: story(show(whole), show(part)),
    explanation: `The question asks for ${show(part)} of ${show(whole)}. Taking a fraction of an amount means multiplying, so use ${show(part)} × ${show(whole)}.`,
    hints: [`Read the second sentence again. What amount is ${show(part)} taken from?`, "Say it in words: a fraction of another fraction. Which operation finds part of an amount?"],
    alternateExample: "If 4/11 of a shelf is full and 2/9 of the full part is comics, the comics fill 2/9 × 4/11 of the shelf.",
  };
}
function sizeReason(x: F, y: F, at: number): Draft {
  return {
    family: `size-${x.join("-")}-${y.join("-")}`,
    ...choice(at, [
      { label: `It is less than ${show(x)}, because you take only part of ${show(x)}.` },
      { label: `It is greater than ${show(x)}, because multiplying makes a number greater.`, code: "multiplying-makes-greater" },
      { label: `It is equal to ${show(x)}, because ${show(y)} does not change the size.`, code: "missed-effect-of-factor" },
      { label: "You cannot tell unless you find the exact product.", code: "missed-effect-of-factor" },
    ]),
    prompt: `How does ${show(y)} × ${show(x)} compare with ${show(x)}?`,
    explanation: `${show(y)} is less than 1. Taking ${show(y)} of ${show(x)} gives only part of ${show(x)}, so the product is less than ${show(x)}.`,
    hints: [`Read ${show(y)} × ${show(x)} as "${show(y)} of ${show(x)}."`, `Is ${show(y)} more than 1 whole or less than 1 whole?`],
    alternateExample: "Half of a 10-inch string is shorter than the string. In the same way, 1/2 × 10 is less than 10.",
  };
}
/** Exactly one choice multiplies the base by a number greater than 1. */
function whichGreater(base: F, up: F, one: number, low: F, lower: F, at: number): Draft {
  const label = (f: F) => `${show(base)} × ${show(f)}`;
  return {
    family: `greater-${base.join("-")}`,
    ...choice(at, [
      { label: label(up) }, { label: label([one, one]), code: "missed-effect-of-factor" },
      { label: label(low), code: "multiplying-makes-greater" }, { label: label(lower), code: "multiplying-makes-greater" },
    ]),
    prompt: `Which product is greater than ${show(base)}?`,
    explanation: `${show(up)} is greater than 1, so ${label(up)} is greater than ${show(base)}. ${one}/${one} equals 1, so it keeps the same size. ${show(low)} and ${show(lower)} are less than 1, so they give less than ${show(base)}.`,
    hints: [`Every choice starts with ${show(base)}. Look only at the second number in each choice.`, `Compare each second number with 1. Multiplying by 1 keeps ${show(base)} the same.`],
    alternateExample: "8 × 3/2 is 12, which is greater than 8. 8 × 1/2 is 4, which is less than 8.",
  };
}
/** Judge written work: equal denominators were kept, as they are in addition, or with `fair` work that is right. */
function keptDenominator(name: string, d: number, a: number, c: number, at: number, fair = false): Draft {
  return {
    family: `error-${d}-${a}-${c}`,
    ...choice(at, [
      { label: fair ? "There is no mistake. The numerators and the denominators were both multiplied." : `The denominators should be multiplied too, so the new denominator is ${d * d}.` },
      { label: `The numerators should be added, which gives ${a + c}/${fair ? d * d : d}.`, code: "added-not-multiplied" },
      { label: fair ? `The denominators match, so the ${d} should stay, which gives ${a * c}/${d}.` : `There is no mistake. When the denominators match, you keep the ${d}.`, code: "kept-like-denominator" },
      { label: "One fraction should be turned upside down before multiplying.", code: "multiplied-diagonally" },
    ]),
    prompt: `${name} writes ${a}/${d} × ${c}/${d} = ${a * c}/${fair ? d * d : d}. What is the mistake, if there is one?`,
    explanation: `You keep a matching denominator when you add, but not when you multiply. ${work([a, d], [c, d])}${fair ? ` So ${name} is right.` : ""}`,
    hints: [`Check the numerators first. Then ask what ${name} did with the denominators.`, `Picture a square cut into ${d} equal rows and ${d} equal columns. How many small boxes are there?`],
    alternateExample: "1/2 × 1/2 is not 1/2. Half of a half is a fourth, so the denominators multiply: 2 × 2 = 4.",
  };
}

const items = buildItems("frac-times-frac", 3, {
  practice: [
    grid(4, 7, 3, 2),
    partOfPart("garden", [3, 5], [1, 2], (w, p) => `${w} of a garden is planted with vegetables. ${p} of the vegetable part is carrots. What fraction of the whole garden is carrots?`),
    product([5, 6], [1, 3]),
    expression("pan", [4, 5], [1, 4], 0, (w, p) => `Ben has ${w} of a pan of cornbread. He eats ${p} of what he has. Which expression gives the fraction of a whole pan that he eats?`),
    sizeReason([5, 8], [2, 3], 1), area("poster", "yard", [7, 8], [1, 3]), keptDenominator("Mei", 10, 3, 7, 2, true), whichGreater([2, 7], [5, 4], 3, [4, 5], [1, 4], 3),
  ],
  forms: {
    A: [
      product([2, 3], [4, 5]),
      partOfPart("band", [3, 4], [3, 5], (w, p) => `${w} of the students in a music club play an instrument. ${p} of those players play the guitar. What fraction of all the students in the club play the guitar?`),
      area("tile", "foot", [5, 6], [1, 4]), expression("ribbon", [5, 6], [1, 2], 1, (w, p) => `Kofi has ${w} yard of ribbon. He uses ${p} of it to wrap a gift. Which expression gives the number of yards he uses?`), keptDenominator("Rosa", 5, 2, 3, 0),
    ],
    B: [
      product([3, 4], [5, 7]),
      partOfPart("books", [4, 7], [2, 3], (w, p) => `${w} of the books on a shelf are story books. ${p} of the story books are about animals. What fraction of all the books on the shelf are story books about animals?`),
      area("sign", "meter", [7, 10], [1, 3]), expression("clay", [7, 9], [3, 5], 2, (w, p) => `Lucia has ${w} pound of clay. She uses ${p} of it to make a bowl. Which expression gives the number of pounds she uses?`), keptDenominator("Dev", 7, 3, 4, 3, true),
    ],
    C: [
      product([2, 7], [4, 5]),
      partOfPart("lot", [3, 7], [3, 4], (w, p) => `${w} of the vehicles in a parking lot are vans. ${p} of the vans are white. What fraction of all the vehicles in the lot are white vans?`),
      area("mirror", "yard", [5, 9], [1, 2]), expression("paint", [8, 9], [3, 4], 0, (w, p) => `Arun has ${w} gallon of paint. He uses ${p} of it on a fence. Which expression gives the number of gallons he uses?`), keptDenominator("Owen", 8, 5, 3, 1),
    ],
  },
  retention: [
    product([3, 8], [3, 5]),
    partOfPart("snacks", [5, 7], [2, 3], (w, p) => `${w} of the snacks in a basket are fruit. ${p} of the fruit snacks are apples. What fraction of all the snacks in the basket are apples?`),
    expression("seeds", [9, 10], [1, 3], 2, (w, p) => `A class has ${w} pound of seeds. The students plant ${p} of the seeds. Which expression gives the number of pounds they plant?`),
  ],
  placement: [
    [3, product([1, 2], [3, 7])], [3, grid(5, 6, 2, 5)],
    [3, partOfPart("wall", [5, 8], [1, 3], (w, p) => `Workers painted ${w} of a wall. ${p} of the painted part is green. What fraction of the whole wall is green?`)],
    [4, area("mat", "meter", [3, 4], [5, 8])],
    [4, expression("fabric", [7, 8], [2, 3], 3, (w, p) => `Sara has ${w} yard of fabric. She uses ${p} of it to make a bag. Which expression gives the number of yards she uses?`)],
    [4, missing([2, 5], 7, 3)],
  ],
  public: [
    grid(3, 8, 2, 7),
    partOfPart("tray", [7, 9], [1, 2], (w, p) => `${w} of a tray of rolls is left after lunch. A family takes home ${p} of what is left. What fraction of the whole tray do they take home?`),
    missing([3, 10], 5, 2), sizeReason([4, 7], [5, 6], 2), keptDenominator("Lena", 9, 4, 5, 1),
  ],
});

export const fracTimesFracPack: SkillPack = {
  skill: {
    id: "frac-times-frac", order: 9, strand: "fractions", grade: 5, standard: "CCSS 5.NF.B.4", prerequisites: ["frac-times-whole"],
    title: "Multiply two fractions",
    objective: "Multiply two fractions, find a part of a part, and use size to check the answer.",
    lesson: {
      intro: "Multiplying by a fraction can mean taking part of an amount. 2/5 × 3/4 means 2/5 of 3/4.",
      workedExample: {
        problem: "3/4 of a yard is grass. 2/5 of the grass has been watered. What fraction of the whole yard is watered grass?",
        steps: [
          "You need 2/5 of 3/4, so find 2/5 × 3/4.",
          "Draw a rectangle with 5 equal rows and 4 equal columns. It has 5 × 4 = 20 small boxes.",
          "The watered grass is 2 rows tall and 3 columns wide. That is 2 × 3 = 6 boxes, so 6/20 of the yard.",
          "Check the size. 6/20 is less than 3/4, which makes sense for part of 3/4.",
        ],
        answer: "6/20, which is equal to 3/10",
      },
      keyIdea: "Multiply the numerators, then multiply the denominators. Multiplying by a fraction less than 1 gives a smaller amount. Multiplying by a fraction greater than 1 gives a greater amount.",
    },
  },
  shortName: "multiplying two fractions",
  miniLesson: "Fold a sheet of paper into fourths one way and shade 3/4. Fold it into thirds the other way and mark 2/3 of the shaded part. Count the marked boxes out of all the boxes, then match the picture to 2/3 × 3/4.",
  misconceptionLabels: {
    "added-tops-and-bottoms": "Added the numerators and the denominators instead of multiplying",
    "added-not-multiplied": "Added instead of multiplying",
    "multiplied-diagonally": "Flipped a fraction or multiplied diagonally",
    "used-one-fraction": "Used only one of the two fractions",
    "found-perimeter": "Found the distance around instead of the area",
    "subtracted-to-find-factor": "Subtracted to find a missing factor",
    "subtracted-the-fractions": "Subtracted the fractions instead of multiplying",
    "divided-the-fractions": "Divided the fractions instead of multiplying",
    "kept-like-denominator": "Kept the matching denominator, as in addition",
    "multiplying-makes-greater": "Thinks multiplying always gives a greater number",
    "missed-effect-of-factor": "Did not compare the other factor with 1",
  },
  items,
};
