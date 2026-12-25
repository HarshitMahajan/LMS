import type { Skill } from "@/domain/curriculum";
import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";
import { exampleFor } from "./frac-represent";

const PARTS: Record<number, string> = { 5: "fifths", 6: "sixths", 8: "eighths", 10: "tenths", 12: "twelfths" };
const count = (n: number, d: number) => `${n} ${n === 1 ? PARTS[d].slice(0, -1) : PARTS[d]}`;

const addMistakes = (a: number, b: number, d: number) => wrong((a + b) / d, [
  [`${a + b}/${2 * d}`, "added-denominators"], [`${a * b}/${d}`, "multiplied-parts"], [a + b, "count-only"], [`${Math.abs(a - b)}/${d}`, "wrong-operation"],
]);
const subtractMistakes = (a: number, b: number, d: number) => wrong((a - b) / d, [
  [`${a + b}/${d}`, "wrong-operation"], [`${a - b}/${2 * d}`, "added-denominators"], [a - b, "count-only"],
]);

function add(a: number, b: number, d: number): Draft {
  const prompt = `Add: ${a}/${d} + ${b}/${d}`;
  const answer = `${a + b}/${d}`;
  return {
    family: `add-${a}-${b}-${d}`, responseType: "fraction", answer, prompt,
    explanation: `Both fractions count ${PARTS[d]}. ${count(a, d)} and ${count(b, d)} make ${count(a + b, d)}, or ${answer}.`,
    misconceptions: addMistakes(a, b, d),
    hints: ["Look at the bottom numbers. Both fractions count parts of the same size.", `Add how many ${PARTS[d]} there are. The size of the parts does not change.`],
    alternateExample: "2/9 + 5/9 is 2 ninths and 5 more ninths. That makes 7 ninths, or 7/9.",
  };
}

function subtract(a: number, b: number, d: number): Draft {
  const prompt = `Subtract: ${a}/${d} − ${b}/${d}`;
  const answer = `${a - b}/${d}`;
  return {
    family: `subtract-${a}-${b}-${d}`, responseType: "fraction", answer, prompt,
    explanation: `Start with ${count(a, d)} and take away ${b} of them. ${a} − ${b} = ${a - b}, so the answer is ${count(a - b, d)}, or ${answer}.`,
    misconceptions: subtractMistakes(a, b, d),
    hints: ["Look at the bottom numbers. Both fractions count parts of the same size.", `Take away the number of ${PARTS[d]} in the second fraction. The size of the parts does not change.`],
    alternateExample: "8/9 − 1/9 starts with 8 ninths and takes away 1 ninth. That leaves 7 ninths, or 7/9.",
  };
}

type Story = (first: string, second: string) => string;

function joinStory(name: string, story: Story, a: number, b: number, d: number): Draft {
  const answer = `${a + b}/${d}`;
  return {
    family: `join-${name}`, responseType: "fraction", answer, prompt: story(`${a}/${d}`, `${b}/${d}`),
    explanation: `The two amounts are put together, so add: ${a}/${d} + ${b}/${d} = ${answer}.`,
    misconceptions: addMistakes(a, b, d),
    hints: ["Decide whether the two amounts are being put together or one is being taken away.", `Both amounts are counted in ${PARTS[d]}. Work with the top numbers and keep the same size of part.`],
    alternateExample: "A plant grows 1/9 foot in May and 4/9 foot in June. Altogether it grows 5/9 foot.",
  };
}

function differenceStory(name: string, story: Story, a: number, b: number, d: number): Draft {
  const answer = `${a - b}/${d}`;
  return {
    family: `difference-${name}`, responseType: "fraction", answer, prompt: story(`${a}/${d}`, `${b}/${d}`),
    explanation: `The question asks for the amount left when ${b}/${d} is taken from ${a}/${d}. Subtract: ${a}/${d} − ${b}/${d} = ${answer}.`,
    misconceptions: subtractMistakes(a, b, d),
    hints: ["Think about what is happening in the story. Will your answer be more or less than the first amount?", `Both amounts are counted in ${PARTS[d]}. Work with the top numbers and keep the same size of part.`],
    alternateExample: "A candle is 8/9 foot tall and burns down by 4/9 foot. Then it is 4/9 foot tall.",
  };
}

function missing(a: number, c: number, d: number): Draft {
  const prompt = `Fill in the missing number: ${a}/${d} + ?/${d} = ${c}/${d}`;
  const answer = String(c - a);
  return {
    family: `missing-${a}-${c}-${d}`, responseType: "whole_number", answer, prompt,
    explanation: `The total is ${count(c, d)}, and the first fraction is ${count(a, d)}. ${c} − ${a} = ${c - a}, so the missing number is ${c - a}.`,
    misconceptions: wrong(c - a, [[a + c, "wrong-operation"], [c, "copied-total"]]),
    hints: [`All the fractions count ${PARTS[d]}, so think only about the top numbers.`, `Start at ${a} and count up to ${c}. How far did you go?`],
    alternateExample: exampleFor(prompt, answer, ["In 2/9 + ?/9 = 3/9, going from 2 to 3 is 1 more, so the missing number is 1.", "In 1/20 + ?/20 = 14/20, going from 1 to 14 is 13 more, so the missing number is 13."]),
  };
}

/** Judge a claim: denominators added, or with `fair` a sum that is right. */
function fixSum(at: number, who: string, a: number, b: number, d: number, fair = false): Draft {
  const claim = `${a + b}/${fair ? d : 2 * d}`;
  return {
    family: `fix-sum-${a}-${b}-${d}`, prompt: `${who} says ${a}/${d} + ${b}/${d} = ${claim}. Which statement is true?`,
    ...choice(at, [
      { label: fair ? `The answer ${claim} is correct` : `The parts are still ${PARTS[d]}, so the bottom number should stay ${d}` },
      { label: `The bottom numbers should be multiplied to get ${d * d}`, code: "multiplied-parts" },
      { label: `The top numbers should be multiplied to get ${a * b}`, code: "multiplied-parts" },
      { label: fair ? `The bottom numbers should be added to get ${2 * d}` : `The answer ${claim} is correct`, code: "added-denominators" },
    ]),
    explanation: `${count(a, d)} and ${count(b, d)} make ${count(a + b, d)}. Putting parts together does not change their size, so the sum is ${a + b}/${d}.`,
    hints: [`Say the problem in words: ${count(a, d)} and ${b} more ${PARTS[d]}.`, "Think about whether joining the parts makes each part bigger or smaller."],
    alternateExample: "1/7 + 4/7 is not 5/14. A piece that is 1/7 of a rope and a piece that is 4/7 of it make 5/7 of the rope.",
  };
}

/** Two steps: join the used parts, then find what remains of one whole. */
function remaining(name: string, story: Story, a: number, b: number, d: number): Draft {
  const rest = d - a - b;
  const answer = `${rest}/${d}`;
  return {
    family: `remaining-${name}`, responseType: "fraction", answer, prompt: story(`${a}/${d}`, `${b}/${d}`),
    explanation: `${a}/${d} + ${b}/${d} = ${a + b}/${d}. The whole is ${d}/${d}, and ${d}/${d} − ${a + b}/${d} = ${answer}.`,
    misconceptions: wrong(rest / d, [[`${a + b}/${d}`, "stopped-early"], [`${d - a}/${d}`, "used-one-amount"], [`${d - b}/${d}`, "used-one-amount"], [`${a + b}/${2 * d}`, "added-denominators"]]),
    hints: ["First find the total of the two parts in the story.", `The whole amount is ${d}/${d}. Take your total away from the whole.`],
    alternateExample: "Ty reads 2/9 of a book, then 5/9 more of the book. That is 7/9 of the book. The whole book is 9/9, so 2/9 is left.",
  };
}

function pickSum(at: number, a: number, b: number, d: number): Draft {
  const total = a + b;
  return {
    family: `pick-sum-${total}-${d}`, prompt: `Which sum equals ${total}/${d}?`,
    ...choice(at, [
      { label: `${a}/${d} + ${b}/${d}` }, { label: `${a}/${d / 2} + ${b}/${d / 2}`, code: "added-denominators" },
      { label: `${total + 1}/${d} + 1/${d}`, code: "wrong-operation" }, { label: `${total}/${d / 2} + ${total}/${d / 2}`, code: "split-bottom-number" },
    ]),
    explanation: `${count(a, d)} and ${count(b, d)} make ${count(total, d)}, or ${total}/${d}.`,
    hints: [`The total must be counted in ${PARTS[d]}. Check the size of the parts in each sum.`, `Add the top numbers in the sums that use only ${PARTS[d]}.`],
    alternateExample: "6/7 can be split into 1/7 + 5/7 or 3/7 + 3/7. In each sum, the parts stay sevenths.",
  };
}

/** Uses the size of the sum to judge an answer. */
function sizeOfSum(at: number, a: number, b: number, d: number): Draft {
  const total = a + b;
  return {
    family: `size-${a}-${b}-${d}`, prompt: `Which statement about ${a}/${d} + ${b}/${d} is true?`,
    ...choice(at, [
      { label: `The sum is greater than 1, because it is ${count(total, d)}` }, { label: `The sum is less than 1, because it is ${total}/${2 * d}`, code: "added-denominators" },
      { label: "The sum is less than 1, because both fractions are less than 1", code: "judged-each-fraction" }, { label: `The sum is exactly 1, because both fractions are ${PARTS[d]}`, code: "same-parts-make-one" },
    ]),
    explanation: `${count(a, d)} and ${count(b, d)} make ${count(total, d)}. One whole is ${count(d, d)}, so the sum is greater than 1.`,
    hints: [`How many ${PARTS[d]} make 1 whole?`, `Find how many ${PARTS[d]} there are in the sum. Then compare with 1 whole.`],
    alternateExample: "2/3 + 2/3 is 4 thirds. One whole is 3 thirds, so this sum is more than one whole.",
  };
}

const skill: Skill = {
  id: "frac-add-like", order: 6, strand: "fractions", grade: 4, standard: "CCSS 4.NF.B.3", prerequisites: ["frac-represent"],
  title: "Add and subtract fractions with the same denominator",
  objective: "Add and subtract fractions with the same denominator, and use this to solve word problems.",
  lesson: {
    intro: "The denominator is the bottom number. When two fractions have the same denominator, their parts are the same size, so you can count the parts together or take some away.",
    workedExample: {
      problem: "A jar has 5/6 cup of rice. A cook uses 1/6 cup. How much rice is left?",
      steps: ["Some rice is used, so subtract: 5/6 − 1/6.", "Both amounts are in sixths, so the parts are the same size.", "5 sixths take away 1 sixth is 4 sixths."],
      answer: "4/6 cup",
    },
    keyIdea: "Add or subtract the top numbers. Keep the bottom number, because the size of the parts does not change.",
  },
};

export const fracAddLikePack: SkillPack = {
  skill,
  shortName: "adding and subtracting like fractions",
  miniLesson: "Use fraction strips in eighths. Lay down 2 eighths and 3 eighths, count the pieces aloud as eighths, and ask why the total is not in sixteenths. Then take 1 eighth away and record it as subtraction.",
  misconceptionLabels: {
    "count-only": "Gave a count of parts instead of a fraction",
    "added-denominators": "Combined the bottom numbers instead of keeping them the same",
    "multiplied-parts": "Multiplied when the problem needed adding",
    "wrong-operation": "Added when the problem needed subtracting, or the other way round",
    "copied-total": "Copied the total instead of finding the missing part",
    "stopped-early": "Found the total used but not what is left",
    "used-one-amount": "Used only one of the two amounts in the story",
    "split-bottom-number": "Split the bottom number instead of the top number",
    "judged-each-fraction": "Judged the sum by the size of each fraction alone",
    "same-parts-make-one": "Thought matching bottom numbers always make one whole",
  },
  items: buildItems("frac-add-like", 2, {
    practice: [
      add(2, 3, 8), subtract(5, 4, 6), fixSum(1, "Sam", 2, 3, 6),
      joinStory("ribbon", (x, y) => `Lena uses ${x} yard of ribbon for one gift and ${y} yard for another. How many yards of ribbon does she use altogether?`, 3, 4, 12),
      missing(3, 7, 8), differenceStory("juice", (x, y) => `A pitcher holds ${x} liter of juice. Marcus pours out ${y} liter. How many liters of juice are left?`, 9, 2, 10),
      pickSum(3, 1, 2, 10),
      remaining("rain-barrel", (x, y) => `A rain barrel is full. Gus uses ${x} of the full barrel on Monday and ${y} of the full barrel on Tuesday. What fraction of the full barrel is left?`, 2, 5, 8),
    ],
    forms: {
      A: [
        add(4, 3, 10), missing(2, 7, 12),
        differenceStory("rope", (x, y) => `A rope is ${x} meter long. Kim cuts off ${y} meter. How many meters long is the rope now?`, 7, 4, 8),
        fixSum(0, "Ivy", 1, 5, 8),
        remaining("homework", (x, y) => `Jo does ${x} of her homework before dinner and ${y} of it after dinner. What fraction of her homework is left to do?`, 1, 3, 6),
      ],
      B: [
        add(4, 6, 12), missing(3, 9, 10),
        differenceStory("milk", (x, y) => `A carton has ${x} quart of milk. Ali drinks ${y} quart. How many quarts of milk are left?`, 5, 3, 6),
        fixSum(3, "Finn", 1, 3, 10, true),
        remaining("fence", (x, y) => `Ana paints ${x} of a fence on Saturday and ${y} of it on Sunday. What fraction of the fence is not painted?`, 4, 1, 8),
      ],
      C: [
        add(1, 6, 8), missing(4, 11, 12),
        differenceStory("clay", (x, y) => `Ben has ${x} pound of clay. He uses ${y} pound to make a bowl. How many pounds of clay are left?`, 9, 5, 10),
        fixSum(2, "Maya", 4, 5, 12),
        remaining("trail", (x, y) => `Dana hikes ${x} of a trail in the morning and ${y} of it in the afternoon. What fraction of the trail is left to hike?`, 2, 5, 10),
      ],
    },
    retention: [
      subtract(11, 6, 12), sizeOfSum(1, 5, 4, 6),
      joinStory("walk", (x, y) => `Nia walks ${x} mile to the library and then ${y} mile to the park. How many miles does she walk altogether?`, 1, 5, 10),
    ],
    placement: [
      [1, add(1, 2, 5)], [1, subtract(7, 2, 8)],
      [2, joinStory("snow", (x, y) => `In the morning, ${x} inch of snow falls. In the afternoon, ${y} inch more falls. How many inches of snow fall altogether?`, 4, 5, 10)],
      [2, missing(5, 8, 10)],
      [2, differenceStory("nail", (x, y) => `A nail is ${x} inch long. The part inside a board is ${y} inch long. How many inches of the nail are outside the board?`, 7, 6, 8)],
      [2, remaining("stage", (x, y) => `A crew sweeps ${x} of a stage. Then it sweeps another ${y} of the stage. What fraction of the stage is not swept?`, 7, 1, 12)],
    ],
    public: [
      add(3, 5, 12), sizeOfSum(2, 7, 6, 8), pickSum(0, 1, 4, 12),
      differenceStory("path", (x, y) => `A path is ${x} mile long. Rosa has run ${y} mile of it. How many miles of the path does she have left to run?`, 8, 2, 10),
      joinStory("trail-mix", (x, y) => `A trail mix has ${x} cup of nuts and ${y} cup of raisins. How many cups of nuts and raisins is that altogether?`, 1, 4, 6),
    ],
  }),
};
