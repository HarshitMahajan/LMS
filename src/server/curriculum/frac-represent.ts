import type { Skill } from "@/domain/curriculum";
import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

/*
 * Grade 3 limits denominators to 2, 3, 4, 6 and 8, so every fraction here does too.
 * The answer box shows 3/4 as its format sample, so no typed answer in this skill equals 3/4.
 */

const key = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const numbers = (text: string): string[] => text.match(/\d+/g) ?? [];

/** Picks the example that shares the fewest numbers with the item and never shows its answer. */
export function exampleFor(prompt: string, answer: string, examples: string[]): string {
  const used = new Set(numbers(prompt));
  const value = (f: string) => {
    const [n, d] = f.split("/").map(Number);
    return n / d;
  };
  const shows = (text: string) => {
    if (/^\d+$/.test(answer)) return numbers(text).includes(answer);
    if (/^\d+\/\d+$/.test(answer)) return (text.match(/\d+\/\d+/g) ?? []).some((f) => value(f) === value(answer));
    return text.includes(answer);
  };
  const shared = (text: string) => numbers(text).filter((n) => used.has(n)).length;
  const [best] = examples.filter((e) => !shows(e)).sort((a, b) => shared(a) - shared(b));
  if (!best) throw new Error(`No safe example for: ${prompt}`);
  return best;
}

const PARTS: Record<number, string> = { 3: "thirds", 4: "fourths", 6: "sixths", 8: "eighths" };

/** One whole cut into equal parts, with some of them counted. */
function share(whole: string, short: string, parts: string, d: number, action: string, n: number, ask: string): Draft {
  const prompt = `A ${whole} is split into ${d} equal ${parts}. ${action} ${n} of the ${parts}. What fraction of the ${short} ${ask}?`;
  const answer = `${n}/${d}`;
  return {
    family: `share-${key(whole)}`, responseType: "fraction", answer, prompt,
    explanation: `The whole ${short} has ${d} equal ${parts}, so ${d} goes on the bottom. The question asks about ${n} of them, so ${n} goes on top: ${answer}.`,
    misconceptions: wrong(n / d, [[`${n}/${d - n}`, "part-to-part"], [`${d - n}/${d}`, "wrong-part"], [`${d}/${n}`, "flipped-fraction"]]),
    hints: [`How many equal ${parts} make the whole ${short}? That number goes on the bottom.`, `Now count only the ${parts} the question asks about. That number goes on top.`],
    alternateExample: exampleFor(prompt, answer, [
      "A window has 6 equal panes and 1 is cracked. Then 1/6 of the window is cracked.",
      "A flag has 3 equal stripes and 2 are orange. Then 2/3 of the flag is orange.",
      "A mat has 4 equal squares and 1 is wet. Then 1/4 of the mat is wet.",
    ]),
  };
}

/** The prompt gives the parts taken; the question asks about the parts still there. */
function left(whole: string, short: string, parts: string, d: number, action: string, n: number): Draft {
  const rest = d - n;
  const prompt = `A ${whole} is cut into ${d} equal ${parts}. ${action} ${n} of the ${parts}. What fraction of the ${short} is left?`;
  const answer = `${rest}/${d}`;
  return {
    family: `left-${key(whole)}`, responseType: "fraction", answer, prompt,
    explanation: `${d} − ${n} = ${rest}, so ${rest} of the ${d} equal ${parts} ${rest === 1 ? "is" : "are"} left. That is ${answer} of the ${short}.`,
    misconceptions: wrong(rest / d, [[`${n}/${d}`, "wrong-part"], [`${rest}/${n}`, "part-to-part"], [`${d}/${rest}`, "flipped-fraction"]]),
    hints: [`The question asks about the ${parts} that are left. Work out how many that is.`, `Write that number on top. On the bottom, write how many equal ${parts} there were at the start.`],
    alternateExample: exampleFor(prompt, answer, [
      "A log is cut into 3 equal pieces and 1 is burned. There are 2 pieces left, so 2/3 of the log is left.",
      "A cake is cut into 4 equal pieces and 3 are eaten. There is 1 piece left, so 1/4 of the cake is left.",
    ]),
  };
}

/** A set made of two groups. The total is not given. */
function group(holder: string, things: string, n: number, kind: string, other: number, otherKind: string): Draft {
  const total = n + other;
  const some = (count: number, sort: string) => `${count} ${sort} ${count === 1 ? things.slice(0, -1) : things}`;
  const prompt = `${holder} ${some(n, kind)} and ${some(other, otherKind)}, and no other ${things}. What fraction of all the ${things} are ${kind}?`;
  const answer = `${n}/${total}`;
  return {
    family: `group-${key(holder)}-${things}`, responseType: "fraction", answer, prompt,
    explanation: `There are ${n} + ${other} = ${total} ${things} altogether, and ${n} of them ${n === 1 ? "is" : "are"} ${kind}. The fraction is ${answer}.`,
    misconceptions: wrong(n / total, [[`${n}/${other}`, "part-to-part"], [`${other}/${total}`, "wrong-part"], [`${total}/${n}`, "flipped-fraction"]]),
    hints: [`Find how many ${things} there are altogether.`, `The total goes on the bottom. The number of ${kind} ${things} goes on top.`],
    alternateExample: exampleFor(prompt, answer, [
      "A shelf has 1 tall vase and 2 short vases. There are 3 vases in all, so 1/3 of the vases are tall.",
      "A drawer has 3 wooden spoons and 1 metal spoon. There are 4 spoons in all, so 3/4 of the spoons are wooden.",
    ]),
  };
}

/** Builds a fraction by counting copies of a unit fraction. */
function copies(setup: string, part: string, whole: string, d: number, action: string, n: number, ask: string): Draft {
  const prompt = `${setup}. Each ${part} is 1/${d} of the ${whole}. ${action} ${n} ${part}s. What fraction of the ${whole} ${ask}?`;
  const answer = `${n}/${d}`;
  return {
    family: `copies-${key(whole)}-${part}`, responseType: "fraction", answer, prompt,
    explanation: `Each ${part} is 1/${d}, and ${n} copies of 1/${d} make ${answer}.`,
    misconceptions: wrong(n / d, [[`1/${n}`, "count-on-bottom"], [`${d}/${n}`, "flipped-fraction"], [n, "count-only"]]),
    hints: [`The size of each ${part} tells you what kind of parts you are counting.`, `Count up one ${part} at a time, using parts of that same size. The kind of part does not change as you count.`],
    alternateExample: exampleFor(prompt, answer, [
      "If each tile is 1/3 of a path, then 2 tiles are 2/3 of the path.",
      "If each card is 1/4 of a stack, then 3 cards are 3/4 of the stack.",
    ]),
  };
}

/** How many unit fractions make the whole. */
function wholeFrom(piece: string, whole: string, d: number): Draft {
  const prompt = `One ${piece} is 1/${d} of a whole ${whole}. How many ${piece}s of this size make the whole ${whole}?`;
  const answer = String(d);
  return {
    family: `whole-from-${key(piece)}`, responseType: "whole_number", answer, prompt,
    explanation: `The bottom number in 1/${d} says that ${d} equal parts make the whole, so it takes ${d} ${piece}s.`,
    misconceptions: wrong(d, [[1, "swapped-parts"], [d - 1, "missed-a-part"], [d + 1, "extra-part"]]),
    hints: [`Picture putting equal ${piece}s together until they make the whole ${whole}.`, "One number in the fraction tells how many equal parts make the whole. Decide whether it is the top or the bottom."],
    alternateExample: "If one block is 1/3 of a tower, then 3 blocks make the whole tower.",
  };
}

/** The missing amount that completes one whole. */
function toWhole(name: string, sentence: (fraction: string) => string, ask: (parts: string) => string, n: number, d: number): Draft {
  const prompt = `${sentence(`${n}/${d}`)} ${ask(PARTS[d])}`;
  const answer = String(d - n);
  return {
    family: `to-whole-${name}`, responseType: "whole_number", answer, prompt,
    explanation: `The whole is ${d} ${PARTS[d]}, and the story starts with ${n}/${d}. ${d} − ${n} = ${d - n}, so ${d - n} more ${PARTS[d]} are needed.`,
    misconceptions: wrong(d - n, [[n, "wrong-part"], [d, "counted-whole"]]),
    hints: [`How many ${PARTS[d]} make one whole?`, "Take away the part the story starts with."],
    alternateExample: exampleFor(prompt, answer, [
      "A path is 1/3 swept. The whole path is 3 thirds, so 2 more thirds need sweeping.",
      "A fence is 3/4 built. The whole fence is 4 fourths, so 1 more fourth needs building.",
    ]),
  };
}

/** What the bottom number stands for. */
function meaning(at: number, who: string, food: string, plural: string, parts: string, n: number, d: number): Draft {
  const right = `The whole ${food} was cut into ${d} equal ${parts}`;
  return {
    family: `meaning-${key(food)}`,
    prompt: `${who} cuts one ${food} into equal ${parts} and eats ${n} of them. ${who} writes ${n}/${d} for the part of the ${food} eaten. What does the ${d} tell you?`,
    ...choice(at, [
      { label: right }, { label: `${who} ate ${d} ${parts} of the ${food}`, code: "swapped-parts" },
      { label: `There were ${d} ${parts} of ${food} left over`, code: "wrong-part" }, { label: `There were ${d} whole ${plural} at the start`, code: "parts-as-wholes" },
    ]),
    explanation: `The bottom number counts all the equal ${parts} in the whole ${food}. The top number, ${n}, counts the ${parts} eaten.`,
    hints: ["Match the top number to something in the story first.", `Ask what the story has not told you yet. Was it how many ${parts} were eaten, or something about the whole ${food}?`],
    alternateExample: "In 1/2 of an orange, the 1 counts the part you have and the 2 counts the equal parts in the whole orange.",
  };
}

/** Parts must be equal before a unit fraction can name each one. With `odd` null the parts match and the claim is right. */
function unequal(at: number, who: string, verb: string, whole: string, parts: string, part: string, d: number, odd: string | null): Draft {
  const fair = odd === null;
  return {
    family: `unequal-${key(whole)}`,
    prompt: `${who} ${verb} a ${whole} into ${d} ${parts}. ${fair ? `Each ${part} fits exactly on top of the others` : `One ${part} is much ${odd} than the others`}. ${who} says each ${part} is 1/${d} of the ${whole}. Is ${who} right?`,
    ...choice(at, fair
      ? [
          { label: `Yes, because the ${parts} are all the same size` }, { label: `No, because ${d} ${parts} make ${d} wholes`, code: "parts-as-wholes" },
          { label: `Yes, because ${parts} of any size can be called 1/${d}`, code: "unequal-parts" }, { label: `No, because each ${part} is 1/${d - 1} of the ${whole}`, code: "part-to-part" },
        ]
      : [
          { label: `No, because the ${parts} are not all the same size` }, { label: `Yes, because there are ${d} ${parts}`, code: "unequal-parts" },
          { label: `Yes, because every ${part} comes from the same ${whole}`, code: "unequal-parts" }, { label: `No, because each ${part} is 1/${d - 1} of the ${whole}`, code: "part-to-part" },
        ]),
    explanation: fair
      ? `1/${d} means 1 of ${d} equal parts. The ${parts} match exactly, so the ${whole} has ${d} equal ${parts} and each one is 1/${d}.`
      : `1/${d} means 1 of ${d} equal parts. These ${parts} are different sizes, so they cannot all be 1/${d} of the ${whole}.`,
    hints: [`Think about what must be true about the ${parts} before you can call each one 1/${d}.`, `Now read the second sentence again and picture the ${parts} side by side.`],
    alternateExample: "A string is cut into 2 pieces, one long and one short. Neither piece is 1/2 of the string, because halves must match in length.",
  };
}

/** Judge a claim: a part compared with the other part, or with `fair` a claim that is right. */
function mistake(at: number, who: string, holder: string, things: string, n: number, kind: string, other: number, otherKind: string, fair = false): Draft {
  const total = n + other;
  const claim = `${n}/${fair ? total : other}`;
  return {
    family: `mistake-${key(holder)}`,
    prompt: `${holder} has ${n} ${kind} ${n === 1 ? things.slice(0, -1) : things} and ${other} ${otherKind} ${things}, and no others. ${who} says ${claim} of the ${things} are ${kind}. What should ${who} fix, if anything?`,
    ...choice(at, [
      { label: fair ? `Nothing, because ${claim} is correct` : `The bottom number should count all ${total} ${things}` },
      { label: `The top number should count the ${otherKind} ${things}`, code: "wrong-part" },
      { label: "The two numbers should trade places", code: "flipped-fraction" },
      { label: fair ? `The bottom number should count only the ${other} ${otherKind} ${things}` : `Nothing, because ${claim} is correct`, code: "part-to-part" },
    ]),
    explanation: `The whole group is ${n} + ${other} = ${total} ${things}. So ${n}/${total} of the ${things} are ${kind}${fair ? `, just as ${who} says` : `, not ${claim}`}.`,
    hints: [`Find what each number in ${claim} is counting.`, "The question is about a fraction of the whole group. Check whether either number counts the whole group."],
    alternateExample: "A jar has 1 brass button and 2 silver buttons. Saying 1/2 are brass compares brass with silver. Out of all the buttons, 1/3 are brass.",
  };
}

/** Choose the description that must show a given fraction. */
function situation(at: number, food: string, parts: string, n: number, d: number): Draft {
  const rest = d - n;
  return {
    family: `situation-${key(food)}`,
    prompt: `Which story tells you for sure that ${n}/${d} of a ${food} was eaten?`,
    ...choice(at, [
      { label: `It is cut into ${d} equal ${parts}. ${n} are eaten.` }, { label: `It is cut into ${n + d} equal ${parts}. ${n} are eaten and ${d} are not.`, code: "part-to-part" },
      { label: `It is cut into ${d} ${parts} of different sizes. ${n} are eaten.`, code: "unequal-parts" }, { label: `It is cut into ${d} equal ${parts}. ${rest} ${rest === 1 ? "is" : "are"} eaten.`, code: "wrong-part" },
    ]),
    explanation: `${n}/${d} means ${n} of ${d} equal parts. The ${food} must be cut into ${d} equal ${parts}, and ${n} of them must be eaten.`,
    hints: [`Use the bottom number to decide how many equal ${parts} the whole ${food} needs.`, `Cross out any story where the ${parts} may be different sizes. Then check how many are eaten in the others.`],
    alternateExample: "Folding a towel into 2 equal parts and dyeing 1 shows 1/2. Folding it into 2 unequal parts and dyeing 1 does not.",
  };
}

const skill: Skill = {
  id: "frac-represent", order: 1, strand: "fractions", grade: 3, standard: "CCSS 3.NF.A.1", prerequisites: [],
  title: "Name a fraction of a whole or a group",
  objective: "Given a whole split into equal parts, or a group of things, name the fraction that some of it makes.",
  lesson: {
    intro: "A fraction names part of a whole. A whole can be one thing split into equal parts, or a group of things.",
    workedExample: {
      problem: "A wall is split into 6 equal panels. Ben paints 1 panel. What fraction of the wall is painted?",
      steps: ["Check that the panels are equal. They are.", "Count all the panels in the whole wall. There are 6, so 6 goes on the bottom.", "Count the painted panels. There is 1, so 1 goes on top."],
      answer: "1/6",
    },
    keyIdea: "The bottom number counts all the equal parts in the whole. The top number counts the parts you are talking about.",
  },
};

export const fracRepresentPack: SkillPack = {
  skill,
  shortName: "naming fractions",
  miniLesson: "Give each student a paper strip to fold into four equal parts, and one strip already cut into four unequal parts. Ask which parts can be called 1/4 and why, then name 2 and 3 parts of the folded strip.",
  misconceptionLabels: {
    "flipped-fraction": "Wrote the fraction upside down",
    "swapped-parts": "Mixed up what the top and bottom numbers count",
    "count-on-bottom": "Put the number of parts counted on the bottom",
    "count-only": "Gave a count of parts instead of a fraction",
    "missed-a-part": "Left out one of the equal parts",
    "extra-part": "Counted one part too many",
    "counted-whole": "Counted every part instead of only the missing ones",
    "unequal-parts": "Named a fraction even though the parts were not equal",
    "parts-as-wholes": "Treated the parts as separate wholes",
  },
  items: buildItems("frac-represent", 1, {
    practice: [
      share("vegetable garden", "garden", "sections", 8, "Carrots grow in", 3, "has carrots"),
      copies("A hiking trail is marked into equal sections", "section", "trail", 6, "Dev has walked", 5, "has Dev walked"),
      meaning(1, "Lia", "sandwich", "sandwiches", "pieces", 3, 4),
      group("A cup holds", "pens", 4, "red", 2, "blue"),
      unequal(2, "Rosa", "cuts", "paper strip", "pieces", "piece", 4, "longer"),
      wholeFrom("strip", "ribbon", 6),
      left("pan of cornbread", "cornbread", "pieces", 8, "A family eats", 3),
      mistake(3, "Theo", "A bag", "marbles", 3, "green", 5, "yellow"),
    ],
    forms: {
      A: [
        left("block of cheese", "cheese", "slices", 8, "Friends eat", 5), group("A shelf holds", "books", 2, "thick", 4, "thin"),
        copies("A fence is built from equal panels", "panel", "fence", 8, "Workers have painted", 7, "is painted"),
        unequal(0, "Omar", "divides", "garden bed", "sections", "section", 6, "wider"), mistake(2, "Nina", "A vase", "flowers", 1, "pink", 3, "white", true),
      ],
      B: [
        left("loaf of banana bread", "loaf", "slices", 6, "Friends eat", 4), group("A bin holds", "balls", 5, "small", 3, "large"),
        copies("A mural is made of equal squares", "square", "mural", 6, "Students have finished", 4, "is finished"),
        unequal(3, "Priya", "folds", "sheet of paper", "parts", "part", 4, null), mistake(1, "Cole", "A basket", "apples", 2, "ripe", 6, "unripe"),
      ],
      C: [
        left("tray of fudge", "fudge", "squares", 8, "Visitors eat", 6), group("A rack holds", "hats", 1, "striped", 5, "plain"),
        copies("A race track is marked into equal parts", "part", "track", 6, "A runner has finished", 5, "has the runner finished"),
        unequal(1, "Jada", "splits", "piece of clay", "lumps", "lump", 4, "smaller"), mistake(0, "Eli", "A box", "crayons", 2, "new", 4, "old", true),
      ],
    },
    retention: [
      share("bulletin board", "board", "spaces", 6, "Photos fill", 2, "has photos"), situation(3, "melon", "wedges", 5, 6),
      toWhole("fish-tank", (f) => `Water fills ${f} of a fish tank.`, (p) => `How many more ${p} of the tank must be filled to make it full?`, 3, 8),
    ],
    placement: [
      [1, share("parking lot", "lot", "rows", 4, "Buses use", 1, "do buses use")], [1, group("A drawer holds", "socks", 3, "gray", 5, "black")],
      [1, wholeFrom("brick", "row", 8)], [1, meaning(0, "Sam", "pear", "pears", "slices", 5, 8)],
      [1, copies("A flag is made of equal stripes", "stripe", "flag", 3, "Ana has colored", 2, "has Ana colored")], [1, left("sheet of stickers", "sheet", "strips", 6, "Ravi uses", 5)],
    ],
    public: [
      share("bookcase", "bookcase", "shelves", 3, "Games fill", 1, "holds games"),
      toWhole("book", (f) => `Mia has read ${f} of a book.`, (p) => `How many more ${p} of the book does she have to read to finish it?`, 1, 6),
      situation(2, "pizza", "slices", 3, 4), group("A pond has", "ducks", 5, "brown", 1, "white"),
      unequal(3, "Max", "cuts", "string", "pieces", "piece", 6, "shorter"),
    ],
  }),
};
