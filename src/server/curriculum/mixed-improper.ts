import type { Skill } from "@/domain/curriculum";
import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";
import { exampleFor } from "./frac-represent";

/*
 * Standard 4.NF.B.3b covers this rewriting (2 1/8 = 8/8 + 8/8 + 1/8). 3c is adding and subtracting mixed numbers, which this skill does not do.
 * Mixed numbers are written "2 and 3/4". In plain text "2 3/4" is easy to misread as 23/4,
 * and typed answers cannot hold a mixed number, so whole and leftover parts are asked for separately.
 */

const PARTS: Record<number, string> = { 3: "thirds", 4: "fourths", 5: "fifths", 6: "sixths", 8: "eighths", 10: "tenths", 12: "twelfths" };
const count = (n: number, d: number) => `${n} ${n === 1 ? PARTS[d].slice(0, -1) : PARTS[d]}`;
const mixed = (w: number, n: number, d: number) => `${w} and ${n}/${d}`;
const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");

const TO_FRACTION = [
  "1 and 5/9 is 9 ninths and 5 more ninths. That makes 14/9.",
  "6 and 1/2 is 12 halves and 1 more half. That makes 13/2.",
];
const TO_MIXED = [
  "15/7 has 2 groups of 7 sevenths, with 1 seventh left. That makes 2 and 1/7.",
  "49/9 has 5 groups of 9 ninths, with 4 ninths left. That makes 5 and 4/9.",
  "83/20 has 4 groups of 20 twentieths, with 3 twentieths left. That makes 4 and 3/20.",
];

function toFraction(w: number, n: number, d: number): Draft {
  const prompt = `Write ${mixed(w, n, d)} as one fraction.`;
  const top = w * d + n;
  const answer = `${top}/${d}`;
  return {
    family: `to-fraction-${w}-${n}-${d}`, responseType: "fraction", answer, prompt,
    explanation: `${w} ${w === 1 ? "whole is" : "wholes are"} ${w} × ${d} = ${w * d} ${PARTS[d]}. Then ${w * d} + ${n} = ${top}, so the fraction is ${answer}.`,
    misconceptions: wrong(top / d, [[`${w + n}/${d}`, "added-whole-to-top"], [`${w * d}/${d}`, "forgot-extra-parts"], [`${w * n}/${d}`, "multiplied-whole-by-top"], [`${w}${n}/${d}`, "joined-digits"]]),
    hints: [`Change the whole number part into ${PARTS[d]}. Each whole is ${d} ${PARTS[d]}.`, `Then add on the ${count(n, d)} from the fraction part. The bottom number stays the same.`],
    alternateExample: exampleFor(prompt, answer, TO_FRACTION),
  };
}

function pickMixed(at: number, w: number, r: number, d: number): Draft {
  const top = w * d + r;
  const right = mixed(w, r, d);
  const prompt = `Which mixed number equals ${top}/${d}?`;
  return {
    family: `pick-mixed-${top}-${d}`, prompt,
    ...choice(at, [
      { label: right }, { label: mixed(r, w, d), code: "swapped-whole-and-leftover" },
      { label: mixed(w, r, top), code: "changed-bottom-number" }, { label: mixed(w + 1, r, d), code: "counted-extra-whole" },
    ]),
    explanation: `${d} ${PARTS[d]} make 1 whole. ${top} ÷ ${d} is ${w} with ${r} left over, so ${top}/${d} is ${right}.`,
    hints: [`How many ${PARTS[d]} make 1 whole? See how many groups of that size fit in ${top}.`, `The number of full groups is the whole number. The ${PARTS[d]} left over become the fraction part.`],
    alternateExample: exampleFor(prompt, right, TO_MIXED),
  };
}

function wholePart(w: number, r: number, d: number): Draft {
  const top = w * d + r;
  const prompt = `${top}/${d} can be written as a whole number and a fraction less than 1. What is the whole number?`;
  return {
    family: `whole-part-${top}-${d}`, responseType: "whole_number", answer: String(w), prompt,
    explanation: `Each whole uses ${d} ${PARTS[d]}. ${w} × ${d} = ${w * d}, and only ${r} of the ${top} ${PARTS[d]} ${r === 1 ? "is" : "are"} left. The whole number is ${w}.`,
    misconceptions: wrong(w, [[r, "swapped-whole-and-leftover"], [w + 1, "counted-extra-whole"], [top - d, "subtracted-instead"]]),
    hints: [`Each whole is made of ${d} ${PARTS[d]}.`, `Count by ${d}s. Stop before you pass ${top}, and see how many groups you counted.`],
    alternateExample: exampleFor(prompt, String(w), TO_MIXED),
  };
}

function leftoverPart(w: number, r: number, d: number): Draft {
  const top = w * d + r;
  const prompt = `Fill in the missing number: ${top}/${d} = ${w} and ?/${d}`;
  return {
    family: `leftover-${top}-${d}`, responseType: "whole_number", answer: String(r), prompt,
    explanation: `${w} wholes use ${w} × ${d} = ${w * d} ${PARTS[d]}. ${top} − ${w * d} = ${r}, so the missing number is ${r}.`,
    misconceptions: wrong(r, [[top - w, "subtracted-wholes"], [w, "swapped-whole-and-leftover"], [top - d, "removed-one-whole"]]),
    hints: [`Find how many ${PARTS[d]} are in the ${w} wholes.`, `Take that many away from ${top}. The missing number is what is left.`],
    alternateExample: exampleFor(prompt, String(r), TO_MIXED),
  };
}

/** A count of equal pieces from whole things plus some extra pieces. */
function pieces(thing: string, plural: string, part: string, d: number, w: number, n: number): Draft {
  const total = w * d + n;
  return {
    family: `pieces-${key(thing)}`, responseType: "whole_number", answer: String(total),
    prompt: `Each ${thing} is cut into ${d} equal ${part}s. There are ${w} whole ${plural} and ${n} more ${part}s from another ${thing}. How many ${PARTS[d]} of a ${thing} is that altogether?`,
    explanation: `Each ${part} is 1/${d} of a ${thing}. ${w} × ${d} = ${w * d} ${part}s, and ${w * d} + ${n} = ${total}. That is ${total} ${PARTS[d]}.`,
    misconceptions: wrong(total, [[w * d, "forgot-extra-parts"], [w + n, "added-whole-to-top"], [d + n, "used-one-whole"]]),
    hints: [`First find how many ${part}s are in the ${w} whole ${plural}.`, `Each ${part} is one of the ${PARTS[d]}. Add on the extra ones.`],
    alternateExample: "Each cracker breaks into 2 equal parts. 7 whole crackers and 1 more part make 14 + 1 = 15 halves.",
  };
}

/** Measuring a mixed number of cups with a unit-fraction cup. */
function scoops(food: string, stuff: string, w: number, n: number, d: number): Draft {
  const total = w * d + n;
  return {
    family: `scoops-${key(food)}`, responseType: "whole_number", answer: String(total),
    prompt: `A recipe for ${food} needs ${mixed(w, n, d)} cups of ${stuff}. The only measuring cup holds 1/${d} cup. How many times must it be filled?`,
    explanation: `Each whole cup takes ${d} fills, so ${w} cups take ${w} × ${d} = ${w * d} fills. The other ${n}/${d} cup takes ${n} more. ${w * d} + ${n} = ${total}.`,
    misconceptions: wrong(total, [[w * d, "forgot-extra-parts"], [w + n, "added-whole-to-top"], [w * n, "multiplied-whole-by-top"]]),
    hints: ["How many times must it be filled to make 1 whole cup?", `Find the number of fills for the ${w} whole cups. Then add the fills for the part of a cup.`],
    alternateExample: "A measuring cup that holds 1/2 cup is filled 2 times to make 1 cup. For 9 and 1/2 cups, it is filled 18 + 1 = 19 times.",
  };
}

/** How many full wholes a pile of equal pieces makes. */
function fullOnes(place: string, thing: string, plural: string, part: string, d: number, w: number, r: number): Draft {
  const total = w * d + r;
  const prompt = `${place} cuts each ${thing} into ${d} equal ${part}s and serves ${total} ${part}s in one day. How many full ${plural} do those ${part}s make? Do not count the extra ${part}s.`;
  return {
    family: `full-ones-${key(thing)}`, responseType: "whole_number", answer: String(w), prompt,
    explanation: `Every ${d} ${part}s make 1 full ${thing}. ${total} ÷ ${d} is ${w} with ${r} left over, so the ${part}s make ${w} full ${plural}.`,
    misconceptions: wrong(w, [[w + 1, "counted-extra-whole"], [r, "swapped-whole-and-leftover"], [total - d, "subtracted-instead"]]),
    hints: [`How many ${part}s make 1 full ${thing}?`, `Make as many groups of that size as you can from ${total} ${part}s.`],
    alternateExample: exampleFor(prompt, String(w), [
      "Sheets are cut into 7 equal cards. 15 cards make 2 full sheets, with 1 card left over.",
      "Boards are cut into 9 equal blocks. 49 blocks make 5 full boards, with 4 blocks left over.",
    ]),
  };
}

/** Judge a method: adding the whole number straight onto the numerator, or with `fair` a method that is right. */
function fixMistake(at: number, who: string, w: number, n: number, d: number, fair = false): Draft {
  const top = w * d + n;
  const shared = [
    { label: `Multiply ${w} × ${n} to find the top number instead`, code: "multiplied-whole-by-top" },
    { label: `Add ${w} to the bottom number as well`, code: "added-same-amount" },
  ];
  return {
    family: `fix-mistake-${w}-${n}-${d}`,
    prompt: `${who} writes ${mixed(w, n, d)} as ${fair ? top : w + n}/${d}. The top number came from ${fair ? `${w} × ${d} + ${n}` : `adding ${w} + ${n}`}. What should ${who} change, if anything?`,
    ...choice(at, fair
      ? [{ label: `Nothing, because ${w} wholes are ${w * d} ${PARTS[d]}` }, ...shared, { label: `Add ${w} + ${n} to find the top number instead`, code: "added-whole-to-top" }]
      : [{ label: `Change the ${w} wholes into ${w * d} ${PARTS[d]} before adding` }, ...shared, { label: `Nothing, because ${w + n}/${d} is correct`, code: "added-whole-to-top" }]),
    explanation: fair
      ? `${w} wholes are ${w * d} ${PARTS[d]}. ${w * d} + ${n} = ${top}, so ${top}/${d} is correct.`
      : `Wholes and ${PARTS[d]} are different sizes, so they cannot be counted together yet. ${w} wholes are ${w * d} ${PARTS[d]}, and ${w * d} + ${n} = ${top}. The fraction is ${top}/${d}.`,
    hints: [`Compare ${fair ? top : w + n}/${d} with the number ${w}. Does the size of the answer make sense?`, `The ${w} counts wholes and the ${n} counts ${PARTS[d]}. Think about what must happen before you can add them.`],
    alternateExample: "To write 7 and 1/2 as a fraction, first see 7 wholes as 14 halves. Then 14 halves and 1 half make 15/2.",
  };
}

function between(at: number, w: number, r: number, d: number): Draft {
  const top = w * d + r;
  const right = `${w} and ${w + 1}`;
  const prompt = `On a number line, ${top}/${d} is between which two whole numbers?`;
  return {
    family: `between-${top}-${d}`, prompt,
    ...choice(at, [
      { label: right }, { label: `${w + 1} and ${w + 2}`, code: "counted-extra-whole" },
      { label: `${r} and ${r + 1}`, code: "swapped-whole-and-leftover" }, { label: `${d} and ${top}`, code: "parts-as-whole-numbers" },
    ]),
    explanation: `${w} is ${w * d}/${d} and ${w + 1} is ${(w + 1) * d}/${d}. ${top}/${d} is between them, so it is between ${w} and ${w + 1}.`,
    hints: [`Each whole number on the line is a full group of ${d} ${PARTS[d]}.`, `Count by ${d}s until the next count would pass ${top}. That tells you which whole number comes just before the fraction.`],
    alternateExample: "49/9 is past 45/9, which is 5, but not as far as 54/9, which is 6. It is between 5 and 6.",
  };
}

function whyOver(at: number, top: number, d: number): Draft {
  return {
    family: `why-over-${top}-${d}`, prompt: `Which reason explains why ${top}/${d} is greater than 1?`,
    ...choice(at, [
      { label: `${d} ${PARTS[d]} make 1, and ${top} is more than ${d}` }, { label: `Both ${top} and ${d} are greater than 1`, code: "parts-as-whole-numbers" },
      { label: `Each of the ${PARTS[d]} is greater than 1`, code: "parts-as-whole-numbers" }, { label: "Every fraction is greater than 1", code: "parts-as-whole-numbers" },
    ]),
    explanation: `One whole is ${d}/${d}. ${top}/${d} has more than ${d} ${PARTS[d]}, so it is more than one whole.`,
    hints: ["Write 1 whole as a fraction with the same bottom number.", "Think about the size of the parts and how many there are. Look for a reason that compares the fraction with one whole."],
    alternateExample: "10/9 is greater than 1 because 9/9 is one whole and 10/9 has 1 more ninth.",
  };
}

const skill: Skill = {
  id: "mixed-improper", order: 5, strand: "fractions", grade: 4, standard: "CCSS 4.NF.B.3b", prerequisites: ["frac-represent"],
  title: "Rewrite mixed numbers and fractions greater than one",
  objective: "Rewrite a mixed number as one fraction, and rewrite a fraction greater than one as a mixed number.",
  lesson: {
    intro: "A mixed number has a whole number part and a fraction part. You can write the same amount as one fraction by cutting the wholes into equal parts too.",
    workedExample: {
      problem: "Write 4 and 1/3 as one fraction. Then change it back.",
      steps: ["Each whole is 3 thirds, so 4 wholes are 4 × 3 = 12 thirds.", "Add the extra third: 12 + 1 = 13 thirds, or 13/3.", "To change back, make groups of 3 thirds. 13 ÷ 3 is 4 with 1 left over.", "That is 4 wholes and 1 third, or 4 and 1/3."],
      answer: "4 and 1/3 = 13/3",
    },
    keyIdea: "The bottom number tells how many parts make 1 whole. Use it to break wholes into parts, or to group parts into wholes.",
  },
};

export const mixedImproperPack: SkillPack = {
  skill,
  shortName: "mixed numbers",
  miniLesson: "Hand out paper circles cut into fourths. Build 2 and 1/4, trade each whole for four fourths, and count the fourths. Then start from 11 fourths and group them back into wholes.",
  misconceptionLabels: {
    "added-whole-to-top": "Added the whole number straight to the top number",
    "forgot-extra-parts": "Changed the wholes but left out the extra parts",
    "multiplied-whole-by-top": "Multiplied the whole number by the top number",
    "joined-digits": "Joined the whole number and top number into one number",
    "swapped-whole-and-leftover": "Mixed up the full wholes and the leftover parts",
    "changed-bottom-number": "Changed the size of the parts in the fraction",
    "counted-extra-whole": "Counted an unfinished whole as a full one",
    "subtracted-wholes": "Subtracted the wholes without changing them into parts",
    "removed-one-whole": "Took away only one whole",
    "used-one-whole": "Counted the parts from only one whole",
    "parts-as-whole-numbers": "Read the top and bottom as separate whole numbers",
  },
  items: buildItems("mixed-improper", 2, {
    practice: [
      toFraction(1, 3, 4), whyOver(1, 9, 4), pieces("loaf", "loaves", "slice", 6, 2, 5), wholePart(4, 2, 5),
      fixMistake(2, "Leo", 4, 3, 10), pickMixed(3, 5, 1, 6), leftoverPart(2, 5, 8), scoops("pancakes", "flour", 2, 2, 3),
    ],
    forms: {
      A: [
        toFraction(3, 2, 5), pickMixed(1, 2, 3, 8), scoops("oat bars", "oats", 2, 3, 4),
        fullOnes("A café", "quiche", "quiches", "slice", 6, 4, 2), fixMistake(0, "Tara", 2, 3, 5, true),
      ],
      B: [
        toFraction(2, 5, 6), pickMixed(3, 3, 1, 5), scoops("soup", "broth", 4, 2, 3),
        fullOnes("A bakery", "pie", "pies", "slice", 8, 3, 5), fixMistake(1, "Owen", 4, 1, 6),
      ],
      C: [
        toFraction(4, 3, 4), pickMixed(0, 3, 5, 6), scoops("fruit salad", "berries", 3, 1, 4),
        fullOnes("A snack stand", "pizza", "pizzas", "slice", 8, 5, 2), fixMistake(2, "Zoe", 3, 1, 8),
      ],
    },
    retention: [
      toFraction(3, 3, 8), between(3, 3, 1, 6),
      fullOnes("A school kitchen", "tray of lasagna", "trays of lasagna", "square", 12, 3, 7),
    ],
    placement: [
      [1, toFraction(1, 1, 3)], [1, pieces("melon", "melons", "wedge", 8, 2, 3)], [2, pickMixed(2, 2, 1, 6)],
      [2, wholePart(3, 7, 10)], [2, toFraction(5, 1, 4)], [2, leftoverPart(5, 2, 3)],
    ],
    public: [
      toFraction(2, 1, 5), pickMixed(0, 4, 1, 5), pieces("poster", "posters", "strip", 10, 2, 3),
      whyOver(3, 11, 8), leftoverPart(3, 4, 5),
    ],
  }),
};
