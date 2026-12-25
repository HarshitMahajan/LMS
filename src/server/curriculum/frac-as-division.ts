import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

const WRITE = "Write your answer as a fraction.";

/** Whole objects shared by people; the share is less than one object. */
function share(n: number, things: string, thing: string, m: number, people: string, person: string): Draft {
  return {
    family: `share-${n}-${m}`, responseType: "fraction", answer: `${n}/${m}`,
    prompt: `${n} ${things} are shared equally among ${m} ${people}. How much of a ${thing} does each ${person} get? ${WRITE}`,
    explanation: `Sharing equally is division: ${n} ÷ ${m} = ${n}/${m}. Each ${person} gets ${n}/${m} of a ${thing}.`,
    misconceptions: wrong(n / m, [[`${m}/${n}`, "inverted-rate"], [`1/${m}`, "ignored-amount"], [m - n, "subtracted-instead"], [n * m, "multiplied-instead"]]),
    hints: [
      "Sharing equally is division. What is being shared, and how many equal shares are there?",
      `Imagine cutting every ${thing} into ${m} equal parts. Each ${person} takes 1 part from each ${thing}.`,
      `How many of those parts does one ${person} have in the end?`,
    ],
    alternateExample: "2 melons shared equally among 11 people is 2 ÷ 11, so each person gets 2/11 of a melon.",
  };
}
/** A measured amount split into equal parts; the share is more than one unit. */
function split(actor: string, n: number, units: string, stuff: string, m: number, places: string, place: string): Draft {
  return {
    family: `split-${n}-${m}`, responseType: "fraction", answer: `${n}/${m}`,
    prompt: `${actor} ${n} ${units} of ${stuff} equally into ${m} ${places}. How many ${units} go into each ${place}? ${WRITE}`,
    explanation: `${n} ${units} split into ${m} equal parts is ${n} ÷ ${m} = ${n}/${m} ${units} in each ${place}.`,
    misconceptions: wrong(n / m, [[`${m}/${n}`, "inverted-rate"], [`1/${m}`, "ignored-amount"], [Math.floor(n / m), "dropped-remainder"], [n - m, "subtracted-instead"], [n * m, "multiplied-instead"]]),
    hints: [
      `Decide which number is being divided: the ${units} or the ${places}.`,
      "Write the division. The number being divided becomes the numerator of the fraction.",
    ],
    alternateExample: "8 quarts of soup poured equally into 5 pots is 8 ÷ 5 = 8/5 quarts in each pot.",
  };
}
function pieces(n: number, things: string, thing: string, m: number, people: string, person: string): Draft {
  return {
    family: `pieces-${n}-${m}`, responseType: "fraction", answer: `${n}/${m}`,
    prompt: `${n} ${things} of the same size are each cut into ${m} equal pieces. ${m} ${people} each take one piece from every ${thing}. What fraction of one whole ${thing} does each ${person} get?`,
    explanation: `Each piece is 1/${m} of a ${thing}. One piece from each of ${n} ${things} makes ${n}/${m} of a ${thing}, which is ${n} ÷ ${m}.`,
    misconceptions: wrong(n / m, [[`${n}/${n * m}`, "all-pieces-as-whole"], [`1/${m}`, "ignored-amount"], [`${m}/${n}`, "inverted-rate"]]),
    hints: [
      `What fraction of one ${thing} is a single piece?`,
      `Count how many pieces one ${person} takes. Keep comparing with one whole ${thing}, not with all of them.`,
    ],
    alternateExample: "2 pies are each cut into 7 equal pieces. A person who takes one piece from each pie has 2/7 of a pie.",
  };
}
function asDivision(n: number, d: number, at: number): Draft {
  return {
    family: `read-${n}-${d}`,
    ...choice(at, [{ label: `${n} ÷ ${d}` }, { label: `${d} ÷ ${n}`, code: "inverted-rate" }, { label: `1 ÷ ${d}`, code: "ignored-amount" }, { label: `${n} ÷ ${n + d}`, code: "added-instead" }]),
    prompt: `Which division has the same value as ${n}/${d}?`,
    explanation: `The fraction bar means "divided by", so ${n}/${d} = ${n} ÷ ${d}.`,
    hints: ["The line in a fraction can be read as a division sign.", "Start with the numerator, then ask what it is divided by."],
    alternateExample: "The fraction 2/15 can be read as 2 ÷ 15.",
  };
}
function story(n: number, d: number, units: string, stuff: string, groups: string, group: string, at: number): Draft {
  return {
    family: `story-${n}-${d}`,
    ...choice(at, [
      { label: `${n} ${units} of ${stuff} are shared equally by ${d} ${groups}. How many ${units} does each ${group} get?` },
      { label: `${d} ${units} of ${stuff} are shared equally by ${n} ${groups}. How many ${units} does each ${group} get?`, code: "inverted-rate" },
      { label: `${d} ${groups} each get ${n} ${units} of ${stuff}. How many ${units} is that in all?`, code: "multiplied-instead" },
      { label: `There are ${d} ${units} of ${stuff}, and ${n} ${units} are used. How many ${units} are left?`, code: "subtracted-instead" },
    ]),
    prompt: `Which question has the answer ${n}/${d}?`,
    explanation: `${n}/${d} means ${n} ÷ ${d}: ${n} ${units} shared equally by ${d} ${groups}.`,
    hints: [
      "Rewrite the fraction as a division. What does the first number in a division stand for in a sharing story?",
      "Look for a story where the numerator is the amount being shared and the denominator is the number of shares.",
    ],
    alternateExample: "The fraction 2/13 fits this story: 2 yards of ribbon are shared equally by 13 dancers.",
  };
}
function between(subject: string, n: number, unit: string, units: string, verb: string, m: number, parts: string, part: string, at: number): Draft {
  const q = Math.floor(n / m);
  return {
    family: `between-${n}-${m}`,
    ...choice(at, [
      { label: `${q} and ${q + 1}` }, { label: `${q + 1} and ${q + 2}`, code: "wrong-whole-numbers" },
      { label: "0 and 1", code: "inverted-rate" }, { label: `${q - 1} and ${q}`, code: "wrong-whole-numbers" },
    ]),
    prompt: `A ${n}-${unit} ${subject} is ${verb} into ${m} equal ${parts}. The length of each ${part}, in ${units}, is between which two whole numbers?`,
    explanation: `Each ${part} is ${n} ÷ ${m} = ${n}/${m} ${units}. ${m} × ${q} = ${m * q} is too small and ${m} × ${q + 1} = ${m * (q + 1)} is too big, so the length is between ${q} and ${q + 1} ${units}.`,
    hints: [`Each ${part} is ${n} ÷ ${m} ${units} long.`, `Count by ${m}s. Stop when you pass ${n}.`, `How many ${m}s did you count just before you passed ${n}?`],
    alternateExample: "A 26-inch strip is cut into 3 equal pieces. 3 × 8 = 24 is too small and 3 × 9 = 27 is too big, so each piece is between 8 and 9 inches long.",
  };
}
/** Judge a claim: the division turned around, or with `fair` a share that is right. */
function checkClaim(name: string, n: number, things: string, thing: string, m: number, people: string, person: string, at: number, fair = false): Draft {
  const claim = fair ? `${n}/${m}` : `${m}/${n}`;
  return {
    family: `claim-${n}-${m}`,
    ...choice(at, [
      { label: `${fair ? "Yes" : "No"}. ${n} ${things} are divided by ${m}, so each ${person} gets ${n}/${m} of a ${thing}.` },
      { label: fair ? `No. The greater number always goes on top, so it should be ${m}/${n}.` : `Yes. The greater number always goes on top, so ${m}/${n} is right.`, code: "greater-on-top" },
      { label: `No. There are ${m} ${people}, so each ${person} gets 1/${m} of a ${thing}.`, code: "ignored-amount" },
      { label: `No. You cannot share ${n} ${things} equally among ${m} ${people}.`, code: "cannot-divide-smaller" },
    ]),
    prompt: `${n} ${things} are shared equally among ${m} ${people}. ${name} says each ${person} gets ${claim} of a ${thing}. Is ${name} right?`,
    explanation: `The ${n} ${things} are what is being divided, so each share is ${n} ÷ ${m} = ${n}/${m} of a ${thing}. `
      + (fair ? `${name} is right.` : `${name}'s answer, ${m}/${n}, is more than one whole ${thing} each, and there are not enough ${things} for that.`),
    hints: [
      `Are there enough ${things} for every ${person} to get a whole ${thing}?`,
      `Is ${name}'s answer more than 1 whole ${thing} or less than 1? Does that fit the story?`,
      "Write the story as a division. The amount being shared comes first.",
    ],
    alternateExample: "6 oranges are shared by 13 people. A share of 13/6 oranges would be more than 2 each, which is too many. The share is 6 ÷ 13 = 6/13.",
  };
}
function howMany(n: number, units: string, unit: string, stuff: string, d: number, groups: string, group: string): Draft {
  return {
    family: `count-${n}-${d}`, responseType: "whole_number", answer: String(d),
    prompt: `${n} ${units} of ${stuff} are shared equally among some ${groups}. Each ${group} gets ${n}/${d} of a ${unit}. How many ${groups} are there?`,
    explanation: `${n}/${d} = ${n} ÷ ${d}. The ${n} is the number of ${units} of ${stuff}, so the ${d} is the number of ${groups}.`,
    misconceptions: wrong(d, [[n, "swapped-fraction-parts"], [d - n, "subtracted-instead"], [n * d, "multiplied-instead"], [n + d, "added-instead"]]),
    hints: [
      `Each share is the amount of ${stuff} divided by the number of ${groups}.`,
      "Read the size of one share as a division. Which part of the fraction tells what you divide by?",
    ],
    alternateExample: "3 quarts of paint are shared equally among some jars, and each jar gets 3/10 of a quart. 3/10 means 3 ÷ 10, so there are 10 jars.",
  };
}
/** `s` and `l` are a smaller and a greater count; `e` is used for both numbers in the equal case. */
function moreThanOne(things: string, thing: string, s: number, l: number, e: number, few: number, many: number, at: number): Draft {
  const option = (n: number, m: number) => `${n} ${things} shared equally by ${m} people`;
  return {
    family: `over-one-${l}-${s}`,
    ...choice(at, [
      { label: option(l, s) }, { label: option(s, l), code: "inverted-rate" },
      { label: option(e, e), code: "misjudged-one-whole" }, { label: option(few, many), code: "inverted-rate" },
    ]),
    prompt: `In which case does each person get more than 1 whole ${thing}?`,
    explanation: `${l} ÷ ${s} = ${l}/${s}, which is more than 1 because there are more ${things} than people.`,
    hints: [`Think about giving each person one whole ${thing} first.`, `After everyone has one whole ${thing}, are there any ${things} left to share?`],
    alternateExample: "10 plums shared by 9 people is 10/9 of a plum each. Everyone gets a whole plum, and there is still 1 plum to share.",
  };
}

const items = buildItems("frac-as-division", 2, {
  practice: [
    asDivision(5, 8, 1), share(3, "pancakes", "pancake", 4, "friends", "friend"), pieces(3, "pizzas", "pizza", 8, "friends", "friend"),
    story(2, 5, "liters", "juice", "teams", "team", 0), moreThanOne("muffins", "muffin", 5, 7, 6, 3, 8, 3),
    between("rope", 17, "foot", "feet", "cut", 5, "pieces", "piece", 2), howMany(6, "pounds", "pound", "clay", 11, "students", "student"),
    checkClaim("Maya", 4, "wraps", "wrap", 7, "campers", "camper", 1, true),
  ],
  forms: {
    A: [
      share(5, "granola bars", "granola bar", 6, "hikers", "hiker"), story(3, 7, "pounds", "sand", "classes", "class", 2),
      between("trail", 14, "mile", "miles", "divided", 3, "sections", "section", 0), checkClaim("Leo", 2, "loaves", "loaf", 9, "neighbors", "neighbor", 3, true),
      howMany(4, "gallons", "gallon", "milk", 13, "pitchers", "pitcher"),
    ],
    B: [
      share(4, "quesadillas", "quesadilla", 9, "players", "player"), story(3, 10, "yards", "fabric", "artists", "artist", 1),
      between("fence", 23, "meter", "meters", "divided", 4, "sections", "section", 3), checkClaim("Ana", 2, "posters", "poster", 7, "groups", "group", 0),
      howMany(5, "pounds", "pound", "potting soil", 12, "planters", "planter"),
    ],
    C: [
      share(7, "sandwiches", "sandwich", 8, "swimmers", "swimmer"), story(4, 11, "quarts", "paint", "crews", "crew", 3),
      between("streamer", 32, "foot", "feet", "cut", 5, "pieces", "piece", 1), checkClaim("Sam", 3, "blocks of clay", "block", 11, "students", "student", 2),
      howMany(7, "cups", "cup", "birdseed", 15, "feeders", "feeder"),
    ],
  },
  retention: [
    split("A coach pours", 9, "liters", "water", 4, "coolers", "cooler"), story(5, 14, "pounds", "rice", "kitchens", "kitchen", 0),
    howMany(8, "yards", "yard", "ribbon", 17, "dancers", "dancer"),
  ],
  placement: [
    [2, asDivision(4, 15, 2)], [2, share(2, "apple pies", "pie", 3, "tables", "table")], [2, story(4, 5, "gallons", "lemonade", "stands", "stand", 1)],
    [3, howMany(9, "pounds", "pound", "compost", 14, "garden beds", "garden bed")], [3, between("hallway", 22, "yard", "yards", "divided", 7, "sections", "section", 3)],
    [3, checkClaim("Nina", 7, "burritos", "burrito", 10, "cousins", "cousin", 0)],
  ],
  public: [
    split("A baker divides", 11, "pounds", "dough", 3, "bowls", "bowl"), asDivision(6, 7, 0), between("path", 13, "yard", "yards", "divided", 6, "sections", "section", 2),
    pieces(5, "pans of cornbread", "pan", 9, "neighbors", "neighbor"), moreThanOne("bagels", "bagel", 8, 9, 7, 4, 10, 1),
  ],
});

export const fracAsDivisionPack: SkillPack = {
  skill: {
    id: "frac-as-division", order: 10, strand: "fractions", grade: 5, standard: "CCSS 5.NF.B.3", prerequisites: ["frac-represent"],
    title: "Read a fraction as a division",
    objective: "Read a fraction as a division and solve equal-sharing problems whose answer is a fraction.",
    lesson: {
      intro: "When things are shared equally, each share does not have to be a whole number. A fraction can name the exact share.",
      workedExample: {
        problem: "3 sandwiches are shared equally among 5 friends. How much of a sandwich does each friend get?",
        steps: [
          "Sharing equally is division, so the problem is 3 ÷ 5.",
          "Cut each sandwich into 5 equal parts. Each part is 1/5 of a sandwich.",
          "Each friend takes 1 part from each of the 3 sandwiches. That makes 3 parts, or 3/5.",
        ],
        answer: "3/5 of a sandwich",
      },
      keyIdea: "A fraction is a division. The numerator is the amount being shared, and the denominator is the number of equal shares.",
    },
  },
  shortName: "fractions as division",
  miniLesson: "Give each group 3 paper rectangles to share equally among 4 people. Have them cut, deal out the parts and name one share. Then link 3 ÷ 4 to 3/4, and repeat with 5 rectangles.",
  misconceptionLabels: {
    "added-instead": "Added the numbers instead of dividing",
    "ignored-amount": "Used only the number of shares and ignored the amount being shared",
    "all-pieces-as-whole": "Compared with all the pieces instead of one whole",
    "dropped-remainder": "Dropped the part left over after dividing",
    "wrong-whole-numbers": "Placed the answer between the wrong whole numbers",
    "greater-on-top": "Thought the greater number always goes on top",
    "cannot-divide-smaller": "Thought a smaller number cannot be divided by a greater one",
    "swapped-fraction-parts": "Mixed up what the numerator and denominator stand for",
    "misjudged-one-whole": "Misjudged when a share is more than one whole",
  },
  items,
};
