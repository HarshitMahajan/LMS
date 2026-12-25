import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

const WRITE = "Write your answer as a fraction.";
const PARTS: Record<number, string> = { 2: "halves", 3: "thirds", 4: "fourths", 5: "fifths", 6: "sixths", 9: "ninths" };

function bareWhole(w: number, d: number): Draft {
  return {
    family: `whole-${w}-${d}`, responseType: "whole_number", answer: String(w * d),
    prompt: `What is ${w} ÷ 1/${d}?`,
    explanation: `There are ${d} ${PARTS[d]} in 1 whole, so ${w} wholes have ${w} × ${d} = ${w * d}.`,
    misconceptions: wrong(w * d, [[d, "counted-one-whole"], [w, "treated-unit-as-one"], [w + d, "added-instead"]]),
    hints: [`Ask how many ${PARTS[d]} fit in 1 whole.`, `Now think about ${w} wholes, each cut the same way.`],
    alternateExample: "To find 2 ÷ 1/8, think of 8 eighths in each whole. Two wholes have 2 × 8 = 16.",
  };
}
function bareUnit(d: number, w: number): Draft {
  return {
    family: `unit-${d}-${w}`, responseType: "fraction", answer: `1/${d * w}`,
    prompt: `What is 1/${d} ÷ ${w}? ${WRITE}`,
    explanation: `Split 1/${d} into ${w} equal parts. It takes ${d} × ${w} = ${d * w} parts that small to fill one whole, so each part is 1/${d * w}.`,
    misconceptions: wrong(1 / (d * w), [[`${w}/${d}`, "multiplied-instead"], [`1/${w}`, "ignored-fraction"], [d * w, "gave-part-count"], [`1/${d + w}`, "added-instead"]]),
    hints: [`Draw one whole cut into ${d} equal parts and shade one part.`, `Cut every part into ${w} equal pieces. How many small pieces fill the whole?`],
    alternateExample: "To find 1/3 ÷ 4, cut each third into 4 pieces. The whole has 3 × 4 = 12 pieces, so one piece is 1/12.",
  };
}
function groupsIn(w: number, d: number, have: string, stuff: string, each: string, unit: string, ask: string): Draft {
  return {
    family: `groups-${w}-${d}`, responseType: "whole_number", answer: String(w * d),
    prompt: `${have} ${w} ${stuff}. ${each} 1/${d} ${unit}. ${ask}`,
    explanation: `There are ${d} groups of 1/${d} ${unit} in 1 ${unit}. So ${w} ÷ 1/${d} = ${w} × ${d} = ${w * d}.`,
    misconceptions: wrong(w * d, [[d, "counted-one-whole"], [w, "treated-unit-as-one"], [w + d, "added-instead"]]),
    hints: [`Start with just 1 ${unit}. How many groups of 1/${d} ${unit} does it make?`, `Every ${unit} makes that same number of groups. How many ${stuff.split(" ")[0]} are there?`],
    alternateExample: "A 2-meter board is cut into 1/8-meter pieces. Each meter makes 8 pieces, so 2 ÷ 1/8 = 2 × 8 = 16 pieces.",
  };
}
function unitShare(d: number, w: number, lead: string, sharing: string, ask: string, whole: string): Draft {
  return {
    family: `share-${d}-${w}`, responseType: "fraction", answer: `1/${d * w}`,
    prompt: `There is 1/${d} of ${lead} left. ${w} ${sharing}. What fraction of the whole ${whole} ${ask}? ${WRITE}`,
    explanation: `It takes ${d} × ${w} = ${d * w} parts this small to make the whole ${whole}. So 1/${d} ÷ ${w} = 1/${d * w}.`,
    misconceptions: wrong(1 / (d * w), [[`1/${w}`, "ignored-fraction"], [`${w}/${d}`, "multiplied-instead"], [d * w, "gave-part-count"], [`1/${d + w}`, "added-instead"]]),
    hints: [
      `Picture the whole ${whole} in ${d} equal parts. Only one of those parts is left.`,
      `Split every one of the ${d} parts into ${w} equal pieces, even the parts that are gone. How many small pieces make the whole ${whole}?`,
    ],
    alternateExample: "There is 1/2 of a cake left and 4 people share it equally. The whole cake would make 2 × 4 = 8 pieces that size, so each person gets 1/8 of the cake.",
  };
}
function expression(first: "whole" | "unit", w: number, d: number, at: number): Draft {
  const whole = first === "whole";
  const [a, b] = whole ? [`${w}`, `1/${d}`] : [`1/${d}`, `${w}`];
  const [flipA, flipB] = whole ? [`1/${w}`, `${d}`] : [`${d}`, `1/${w}`];
  return {
    family: `expression-${first}-${w}-${d}`,
    ...choice(at, [
      { label: `${a} × ${flipB}` }, { label: `${a} × ${b}`, code: "multiplied-instead" },
      { label: `${flipA} × ${flipB}`, code: "flipped-both" }, { label: `${flipA} × ${b}`, code: "flipped-first" },
    ]),
    prompt: `Which expression has the same value as ${a} ÷ ${b}?`,
    explanation: whole
      ? `Each whole has ${d} parts of size 1/${d}, so ${w} wholes have ${w} × ${d} of them.`
      : `Dividing by ${w} means splitting into ${w} equal parts and taking one, which is 1/${w} of the amount. So 1/${d} ÷ ${w} = 1/${d} × 1/${w}.`,
    hints: whole
      ? [`${a} ÷ ${b} asks how many parts of size ${b} are in ${a} wholes. How many are in 1 whole?`, `Should the answer be greater or less than ${a}? Use that to rule out choices.`]
      : [`Dividing by ${b} means splitting into ${b} equal parts. What fraction of the amount is one of those parts?`, `Finding a fraction of an amount is multiplication. Should the answer be greater or less than ${a}?`],
    alternateExample: whole ? "3 ÷ 1/8 has the same value as 3 × 8, because each whole has 8 eighths." : "1/9 ÷ 3 has the same value as 1/9 × 1/3, because one of 3 equal parts is 1/3 of the amount.",
  };
}
function size(w: number, d: number, at: number): Draft {
  return {
    family: `size-${w}-${d}`,
    ...choice(at, [
      { label: `Greater than ${w}, because each whole has ${d} ${PARTS[d]}` },
      { label: `Less than ${w}, because dividing always makes a number smaller`, code: "dividing-makes-smaller" },
      { label: `Less than ${w}, because it means 1/${d} of ${w}`, code: "multiplied-instead" },
      { label: `Equal to ${w}, because the numerator of 1/${d} is 1`, code: "treated-unit-as-one" },
    ]),
    prompt: `Is ${w} ÷ 1/${d} greater than ${w}, less than ${w} or equal to ${w}?`,
    explanation: `${w} ÷ 1/${d} asks how many ${PARTS[d]} are in ${w} wholes. Each whole has ${d} of them, so the answer is ${w} × ${d} = ${w * d}, which is greater than ${w}.`,
    hints: [`Read ${w} ÷ 1/${d} as a question: how many pieces of size 1/${d} are in ${w} wholes?`, "Does 1 whole make just one piece that size, or more than one?"],
    alternateExample: "To judge 3 ÷ 1/8, picture 3 bars cut into eighths. There are many more pieces than bars, because one bar alone makes 8 pieces.",
  };
}
function story(first: "whole" | "unit", w: number, d: number, unit: string, stuff: string, bags: string, pots: string, pot: string, at: number): Draft {
  const pack = `${w} ${unit}s of ${stuff} are put into ${bags} that hold 1/${d} ${unit} each. How many ${bags} are filled?`;
  const splitUp = `1/${d} ${unit} of ${stuff} is split equally among ${w} ${pots}. What fraction of a ${unit} does each ${pot} get?`;
  const whole = first === "whole";
  const division = whole ? `${w} ÷ 1/${d}` : `1/${d} ÷ ${w}`;
  return {
    family: `story-${first}-${w}-${d}`,
    ...choice(at, [
      { label: whole ? pack : splitUp }, { label: whole ? splitUp : pack, code: "inverted-rate" },
      { label: `${w} ${pots} each get 1/${d} ${unit} of ${stuff}. How many ${unit}s is that in all?`, code: "multiplied-instead" },
      { label: `There are ${w} ${unit}s of ${stuff}, and 1/${d} ${unit} is used. How many ${unit}s are left?`, code: "subtracted-instead" },
    ]),
    prompt: `Which question can you answer with ${division}?`,
    explanation: whole
      ? `${division} starts with ${w} and counts how many groups of 1/${d} it makes. That matches filling ${bags} that hold 1/${d} ${unit} each.`
      : `${division} starts with 1/${d} and splits it into ${w} equal shares. That matches splitting 1/${d} ${unit} among ${w} ${pots}.`,
    hints: [
      "The first number in a division is the amount you start with. Which stories start with that amount?",
      whole ? "The second number can be the size of one group. Look for a story that counts groups." : "The second number can be the number of equal shares. Look for a story that asks for one share.",
    ],
    alternateExample: whole
      ? "5 ÷ 1/9 fits this story: 5 yards of ribbon are cut into 1/9-yard pieces. How many pieces are there?"
      : "1/9 ÷ 8 fits this story: 1/9 of a yard of ribbon is cut into 8 equal pieces. How long is each piece?",
  };
}
/** Judge a claim: the student divided by the denominator, or with `fair` is right. `w` is a multiple of `d`, and w ÷ d differs from d so the replies stay distinct. */
function errorWhole(name: string, w: number, d: number, at: number, fair = false): Draft {
  return {
    family: `error-whole-${w}-${d}`,
    ...choice(at, [
      { label: `${name} is ${fair ? "right" : "wrong"}. Each whole has ${d} ${PARTS[d]}, so the answer is ${w} × ${d} = ${w * d}.` },
      { label: `${name} is ${fair ? "wrong" : "right"}. Dividing by 1/${d} is the same as dividing by ${d}${fair ? `, so the answer is ${w / d}` : ""}.`, code: "divided-by-denominator" },
      { label: `${name} is wrong. You divide 1/${d} by ${w}, so the answer is 1/${w * d}.`, code: "inverted-rate" },
      { label: `${name} is wrong. There are ${d} ${PARTS[d]} in a whole, so the answer is ${d}.`, code: "counted-one-whole" },
    ]),
    prompt: `${name} says that ${w} ÷ 1/${d} = ${fair ? `${w * d}, because ${w} × ${d} = ${w * d}` : `${w / d}, because ${w} ÷ ${d} = ${w / d}`}. Which reply is correct?`,
    explanation: `${w} ÷ 1/${d} asks how many ${PARTS[d]} are in ${w} wholes. Each whole has ${d}, so there are ${w} × ${d} = ${w * d}. ${fair ? `${name} is right.` : `${name} divided by ${d} instead of by 1/${d}.`}`,
    hints: [`Say the problem as a question: how many ${PARTS[d]} are in ${w} wholes?`, `Even 1 whole has more than one piece of size 1/${d}. Should the answer be greater or less than ${w}?`],
    alternateExample: "For 14 ÷ 1/7, a student might answer 2 by working out 14 ÷ 7. But each whole has 7 sevenths, so 14 ÷ 1/7 = 14 × 7 = 98.",
  };
}
function errorUnit(name: string, d: number, w: number, at: number): Draft {
  return {
    family: `error-unit-${d}-${w}`,
    ...choice(at, [
      { label: `${name} is wrong. Each of the ${w} equal parts is 1/${d * w}, which is less than 1/${d}.` },
      { label: `${name} is right. To divide 1/${d} by ${w}, multiply the numerator by ${w}.`, code: "multiplied-instead" },
      { label: `${name} is wrong. There are ${w} equal parts, so each part is 1/${w}.`, code: "ignored-fraction" },
      { label: `${name} is wrong. ${d} × ${w} = ${d * w}, so the answer is ${d * w}.`, code: "gave-part-count" },
    ]),
    prompt: `${name} says that 1/${d} ÷ ${w} = ${w}/${d}. Which reply is correct?`,
    explanation: `Splitting 1/${d} into ${w} equal parts must give something smaller than 1/${d}. It takes ${d} × ${w} = ${d * w} of those parts to fill one whole, so each part is 1/${d * w}. ${name} multiplied by ${w} instead.`,
    hints: [`If you split 1/${d} into ${w} equal parts, is one part bigger or smaller than 1/${d}?`, "Think about how many parts that small would fill one whole."],
    alternateExample: "Someone might say 1/7 ÷ 4 = 4/7, but that is bigger than 1/7. Splitting 1/7 into 4 equal parts gives 1/28.",
  };
}
function checkBy(name: string, d: number, w: number, at: number): Draft {
  const p = d * w;
  return {
    family: `check-${d}-${w}`,
    ...choice(at, [
      { label: `1/${p} × ${w} = 1/${d}` }, { label: `1/${d} × ${w} = ${w}/${d}`, code: "multiplied-instead" },
      { label: `1/${p} × ${d} = 1/${w}`, code: "checked-wrong-number" }, { label: `${p} × ${w} = ${p * w}`, code: "gave-part-count" },
    ]),
    prompt: `${name} finds that 1/${d} ÷ ${w} = 1/${p}. To check, ${name} wants to multiply the answer by the number it was divided by. Which equation shows this check?`,
    explanation: `Multiplication undoes division. The answer is 1/${p} and the number ${name} divided by is ${w}. ${w} parts of size 1/${p} make ${w}/${p}, which equals 1/${d}, the amount at the start.`,
    hints: [`In 1/${d} ÷ ${w}, which number is the amount at the start, and which number is it divided by?`, "Multiply the answer by the number you divided by. You should get back the amount at the start."],
    alternateExample: "To check 1/5 ÷ 4 = 1/20, multiply the answer by 4: 1/20 × 4 = 4/20, which equals 1/5.",
  };
}
function twoStep(total: number, used: number, d: number, units: string, prompt: (total: number, used: number, piece: string) => string): Draft {
  const rest = total - used;
  return {
    family: `two-step-${total}-${used}-${d}`, responseType: "whole_number", answer: String(rest * d),
    prompt: prompt(total, used, `1/${d}`),
    explanation: `${total} − ${used} = ${rest} ${units} are left. Each one makes ${d} parts of size 1/${d}, so ${rest} ÷ 1/${d} = ${rest} × ${d} = ${rest * d}.`,
    misconceptions: wrong(rest * d, [[total * d, "skipped-first-step"], [rest, "stopped-before-last-step"], [used * d, "used-wrong-amount"], [d, "counted-one-whole"]]),
    hints: [`First find how many ${units} are left.`, `Then ask how many parts of size 1/${d} come from each one that is left.`],
    alternateExample: "A 7-foot board has 5 feet cut off. The other 2 feet are cut into 1/8-foot blocks. Each foot makes 8 blocks, so there are 2 × 8 = 16 blocks.",
  };
}

const items = buildItems("frac-divide-unit", 3, {
  practice: [
    groupsIn(4, 3, "A cook has", "cups of oats", "Each batch of bars uses", "cup", "How many batches can the cook make?"), size(8, 3, 1),
    expression("whole", 7, 6, 2), unitShare(4, 3, "a pan of lasagna", "friends share it equally", "does each friend get", "pan"),
    story("unit", 4, 5, "pound", "seeds", "bags", "gardeners", "gardener", 3), checkBy("Kai", 6, 2, 0), errorWhole("Priya", 8, 2, 1),
    twoStep(9, 2, 5, "feet", (t, u, p) => `A ribbon is ${t} feet long. ${u} feet are used for a bow. The rest is cut into pieces that are ${p} foot long. How many pieces are there?`),
  ],
  forms: {
    A: [
      groupsIn(5, 4, "A park has a path that is", "miles long", "It is marked off in parts that are each", "mile", "How many parts are there?"),
      unitShare(3, 5, "a tray of brownies", "classmates share it equally", "does each classmate get", "tray"),
      story("unit", 6, 2, "gallon", "paint", "jars", "artists", "artist", 0), errorWhole("Omar", 8, 4, 2), expression("unit", 4, 6, 3),
    ],
    B: [
      groupsIn(6, 3, "A roll has", "yards of tape", "Each poster needs", "yard", "How many posters can be taped?"),
      unitShare(4, 5, "a block of clay", "students share it equally", "does each student get", "block"),
      story("unit", 3, 7, "pound", "beads", "boxes", "campers", "camper", 1), errorWhole("Rosa", 12, 3, 3), expression("unit", 7, 5, 2),
    ],
    C: [
      groupsIn(4, 6, "A baker has", "pounds of butter", "Each loaf uses", "pound", "How many loaves can be made?"),
      unitShare(6, 3, "a jug of lemonade", "neighbors share it equally", "does each neighbor get", "jug"),
      story("unit", 8, 3, "liter", "juice", "glasses", "players", "player", 2), errorWhole("Ben", 10, 2, 0, true), expression("unit", 5, 8, 1),
    ],
  },
  retention: [
    groupsIn(7, 4, "A tank holds", "gallons of water", "Each watering can holds", "gallon", "How many cans can be filled from a full tank?"),
    unitShare(5, 6, "a roll of paper", "students share it equally", "does each student get", "roll"), errorUnit("Jin", 8, 3, 3),
  ],
  placement: [
    [3, bareWhole(9, 4)], [3, groupsIn(3, 5, "A jeweler has", "feet of wire", "Each earring uses", "foot", "How many earrings can be made?")],
    [3, unitShare(2, 7, "a watermelon", "people share it equally", "does each person get", "watermelon")], [3, size(5, 6, 0)],
    [4, story("whole", 8, 5, "quart", "soup", "bowls", "guests", "guest", 2)],
    [4, twoStep(10, 4, 2, "liters", (t, u, p) => `A cooler has ${t} liters of water. ${u} liters are poured out. The rest fills bottles that hold ${p} liter each. How many bottles are filled?`)],
  ],
  public: [
    bareUnit(8, 2), groupsIn(6, 5, "A runner covers", "miles", "Each lap is", "mile", "How many laps does the runner finish?"), size(4, 9, 3),
    twoStep(8, 3, 3, "pounds", (t, u, p) => `A cook has ${t} pounds of rice. ${u} pounds are used for dinner. The rest is packed in ${p}-pound bags. How many bags are filled?`),
    checkBy("Tess", 9, 2, 1),
  ],
});

export const fracDivideUnitPack: SkillPack = {
  skill: {
    id: "frac-divide-unit", order: 11, strand: "fractions", grade: 5, standard: "CCSS 5.NF.B.7", prerequisites: ["frac-times-whole", "frac-as-division"],
    title: "Divide with unit fractions",
    objective: "Divide a whole number by a unit fraction and a unit fraction by a whole number.",
    lesson: {
      intro: "A unit fraction, such as 1/4, has a numerator of 1. Dividing by a unit fraction counts how many small parts fit. Dividing a unit fraction splits it into even smaller parts.",
      workedExample: {
        problem: "Find 2 ÷ 1/4 and 1/4 ÷ 2.",
        steps: [
          "2 ÷ 1/4 asks how many fourths are in 2 wholes.",
          "Each whole has 4 fourths, so 2 wholes have 2 × 4 = 8.",
          "1/4 ÷ 2 asks for the size of one part when 1/4 is split into 2 equal parts.",
          "It takes 4 × 2 = 8 parts that small to fill one whole, so each part is 1/8.",
        ],
        answer: "2 ÷ 1/4 = 8 and 1/4 ÷ 2 = 1/8",
      },
      keyIdea: "Ask what the division means first: how many small parts fit, or how big is each share?",
    },
  },
  shortName: "dividing with unit fractions",
  miniLesson: "Use paper strips. First cut 3 strips into fourths and count the pieces. Then take a single fourth, fold it into 3 equal parts and ask how many parts that small would fill a whole strip. Compare the two divisions.",
  misconceptionLabels: {
    "counted-one-whole": "Counted the parts in one whole only",
    "treated-unit-as-one": "Treated the unit fraction as if it were 1",
    "added-instead": "Added the numbers instead of dividing",
    "ignored-fraction": "Ignored the fraction that was there at the start",
    "gave-part-count": "Gave the number of parts instead of the size of one part",
    "flipped-first": "Flipped the first number instead of the second",
    "flipped-both": "Flipped both numbers",
    "dividing-makes-smaller": "Thought dividing always makes a number smaller",
    "divided-by-denominator": "Divided by the denominator instead of by the unit fraction",
    "checked-wrong-number": "Checked with a number other than the one divided by",
    "skipped-first-step": "Skipped the first step of the problem",
    "stopped-before-last-step": "Stopped before the last step",
    "used-wrong-amount": "Used the amount taken away instead of the amount left",
  },
  items,
};
