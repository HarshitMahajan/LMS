import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";

/** A positive fraction [numerator, denominator]. Mixed numbers are stored as improper fractions. */
type Frac = [number, number];
type Say = (a: string, b: string) => string;

const reduce = ([n, d]: Frac): Frac => [n / gcd(n, d), d / gcd(n, d)];
const divide = (a: Frac, b: Frac) => reduce([a[0] * b[1], a[1] * b[0]]);
const multiply = (a: Frac, b: Frac) => reduce([a[0] * b[0], a[1] * b[1]]);
const add = (a: Frac, b: Frac) => reduce([a[0] * b[1] + b[0] * a[1], a[1] * b[1]]);
const text = ([n, d]: Frac) => (d === 1 ? String(n) : `${n}/${d}`);
const mixed = ([n, d]: Frac) => (n > d && d > 1 ? `${Math.floor(n / d)} ${n % d}/${d}` : text([n, d]));
const flip = ([n, d]: Frac): Frac => [d, n];
const slug = (a: Frac, b: Frac) => `${a.join("-")}-${b.join("-")}`;
const asFraction = "Write your answer as a fraction, not a mixed number.";

/** `things` per one `unit`. An amount greater than 1 is printed as a mixed number. */
function rate(context: string, amount: Frac, per: Frac, things: string, unit: string, say: Say): Draft {
  const answer = divide(amount, per);
  const isMixed = amount[0] > amount[1];
  const misconceptions: [string, string][] = [[text(divide(per, amount)), "inverted-rate"], [text(multiply(amount, per)), "multiplied-instead"]];
  if (isMixed) misconceptions.push([text(divide([amount[0] % amount[1], amount[1]], per)), "dropped-whole-part"]);
  return {
    family: `${isMixed ? "mixed" : "fraction"}-rate-${context}-${slug(amount, per)}`, responseType: "fraction", answer: text(answer),
    prompt: `${say(mixed(amount), text(per))} ${asFraction}`,
    explanation: `${isMixed ? `${mixed(amount)} = ${text(amount)}. ` : ""}${text(amount)} ÷ ${text(per)} = ${text(amount)} × ${text(flip(per))} = ${text(answer)} ${things} per ${unit}.`,
    misconceptions: wrong(answer[0] / answer[1], misconceptions),
    hints: [
      `You want the number of ${things} for 1 whole ${unit}.`,
      ...(isMixed ? [`Write ${mixed(amount)} as one fraction. How many pieces of size 1/${amount[1]} does it have?`] : []),
      `Divide the ${things} by ${text(per)}. To divide by a fraction, multiply by its reciprocal.`,
    ],
    alternateExample: isMixed
      ? "A cart that goes 1 1/3 miles in 2/7 hour goes 4/3 ÷ 2/7 = 4/3 × 7/2 = 14/3 miles per hour."
      : "A pump that moves 1/2 gallon in 1/5 minute moves 1/2 ÷ 1/5 = 1/2 × 5 = 5/2 gallons per minute.",
  };
}
/** A whole amount in a fraction of a unit, with a whole-number rate. */
function wholeRate(context: string, amount: number, per: Frac, things: string, unit: string, say: Say): Draft {
  const [n, d] = per;
  const piece = amount / n;
  return {
    family: `whole-rate-${context}-${amount}-${n}-${d}`, responseType: "whole_number", answer: String(piece * d),
    prompt: say(String(amount), text(per)),
    explanation: `${text(per)} ${unit} is ${n} pieces of 1/${d} ${unit}. Each piece gives ${amount} ÷ ${n} = ${piece} ${things}. One whole ${unit} has ${d} pieces, so the rate is ${piece} × ${d} = ${piece * d} ${things} per ${unit}.`,
    misconceptions: wrong(piece * d, [[piece, "stopped-at-one-piece"], [amount * d, "ignored-numerator"], [amount, "ignored-other-quantity"]]),
    hints: [
      `Think of ${text(per)} ${unit} as ${n} equal pieces. Each piece is 1/${d} ${unit}.`, `Share the ${amount} ${things} equally among those ${n} pieces.`,
      `How many of those pieces make 1 whole ${unit}?`,
    ],
    alternateExample: "If a machine cuts 14 parts in 2/5 hour, it cuts 7 parts in each 1/5 hour. That is 7 × 5 = 35 parts per hour.",
  };
}
/** Both amounts belong to the same batch. The question asks for the second quantity for one of the first. */
function chooseOrder(first: string, a: Frac, second: string, b: Frac, who: string): Draft {
  const answer = divide(b, a);
  return {
    family: `order-${first}-${second}-${slug(a, b)}`.replace(/\s+/g, "-"), responseType: "fraction", answer: text(answer),
    prompt: `${who} mixes ${text(a)} cup of ${first} with ${text(b)} cup of ${second}. To keep the same mix, how many cups of ${second} go with 1 cup of ${first}? ${asFraction}`,
    explanation: `The question asks for ${second} per cup of ${first}, so divide the ${second} by the ${first}: ${text(b)} ÷ ${text(a)} = ${text(b)} × ${text(flip(a))} = ${text(answer)}.`,
    misconceptions: wrong(answer[0] / answer[1], [[text(divide(a, b)), "inverted-rate"], [text(multiply(a, b)), "multiplied-instead"], [text(b), "scaled-one-quantity"]]),
    hints: ["Which ingredient do you want exactly 1 cup of?", `Divide by the amount of ${first}, because the answer is for each cup of ${first}.`, "To divide by a fraction, multiply by its reciprocal."],
    alternateExample: "A mix has 1/4 cup of salt and 5/7 cup of sand. For 1 cup of salt, the sand is 5/7 ÷ 1/4 = 20/7 cups.",
  };
}
function expression(at: number, context: string, amount: Frac, per: Frac, things: string, unit: string, say: Say): Draft {
  const [a, b] = [text(amount), text(per)];
  return {
    family: `expression-${context}-${slug(amount, per)}`,
    ...choice(at, [
      { label: `${a} ÷ ${b}` }, { label: `${b} ÷ ${a}`, code: "inverted-rate" },
      { label: `${a} × ${b}`, code: "multiplied-instead" }, { label: `${a} − ${b}`, code: "subtracted-instead" },
    ]),
    prompt: `${say(a, b)} Which expression gives the rate in ${things} per ${unit}?`,
    explanation: `To find ${things} per ${unit}, divide the ${things} by the ${unit}s: ${a} ÷ ${b}.`,
    hints: [`Try easier numbers. If it were 10 ${things} in 2 ${unit}s, what would you do to find the amount for 1 ${unit}?`, "Do the same operation, in the same order, with the fractions."],
    alternateExample: "If 1/3 gallon drains in 1/9 minute, the rate in gallons per minute is 1/3 ÷ 1/9.",
  };
}
/** Reason about size without calculating. */
function sense(at: number, context: string, amount: Frac, per: Frac, things: string, unit: string, say: Say): Draft {
  const a = mixed(amount);
  const b = mixed(per);
  const short = per[0] < per[1];
  const time = `${b} ${unit}${short ? "" : "s"}`;
  const same = { label: `It is exactly ${a}, because the rate is steady`, code: "ignored-other-quantity" };
  return {
    family: `sense-${context}-${slug(amount, per)}`,
    ...choice(at, short ? [
      { label: `It is more than ${a}, because 1 ${unit} is longer than ${time}` },
      { label: `It is less than ${a}, because dividing always gives a smaller number`, code: "division-size-rule" },
      { label: `It is less than ${a}, because ${b} is less than 1`, code: "division-size-rule" }, same,
    ] : [
      { label: `It is less than ${a}, because 1 ${unit} is shorter than ${time}` },
      { label: `It is more than ${a}, because dividing by a fraction always gives a larger number`, code: "division-size-rule" },
      { label: `It is more than ${a}, because ${b} is more than 1`, code: "division-size-rule" }, same,
    ]),
    prompt: `${say(a, b)} Without finding the exact rate, what must be true about the number of ${things} per ${unit}?`,
    explanation: `The rate is for 1 whole ${unit}. That is ${short ? "more" : "less"} time than ${time}, so the number of ${things} is ${short ? "more" : "less"} than ${a}.`,
    hints: [`The rate tells how much happens in 1 whole ${unit}.`, `Compare 1 ${unit} with ${time}. Which is more time?`],
    alternateExample: short
      ? "If 2 cups drip out in 1/4 hour, then more than 2 cups drip out in 1 full hour at the same rate."
      : "If 5 cups drip out in 1 1/4 hours, then fewer than 5 cups drip out in 1 hour at the same rate.",
  };
}
interface Entry { name: string; amount: Frac; time: Frac }
function compare(at: number, one: Entry, two: Entry, did: string, things: string, unit: string, setting: string, question: string): Draft {
  const [r1, r2] = [divide(one.amount, one.time), divide(two.amount, two.time)];
  const gap = r1[0] * r2[1] - r2[0] * r1[1];
  const labels = [one.name, two.name, "They are the same"];
  const right = labels[gap > 0 ? 0 : gap < 0 ? 1 : 2];
  const line = (r: Entry) => `${r.name} ${did} ${text(r.amount)} ${things} in ${text(r.time)} ${unit}.`;
  return {
    family: `compare-${one.name}-${two.name}-${slug(one.amount, one.time)}`.replace(/\s+/g, "-"),
    ...choice(at, [{ label: right }, ...labels.filter((label) => label !== right).map((label) => ({ label, code: "ignored-other-quantity" }))]),
    prompt: `${setting} ${line(one)} ${line(two)} ${question}`,
    explanation: `${one.name}: ${text(one.amount)} ÷ ${text(one.time)} = ${text(r1)} ${things}s per ${unit}. ${two.name}: ${text(two.amount)} ÷ ${text(two.time)} = ${text(r2)} ${things}s per ${unit}. ${gap === 0 ? "The rates are the same." : `${right} has the greater rate.`}`,
    hints: ["The times are different, so comparing only the amounts does not answer the question.", `Find the amount for 1 whole ${unit} for each one, then compare.`],
    alternateExample: "Snail P goes 2/7 foot in 1/3 minute, or 6/7 foot per minute. Snail Q goes 1/7 foot in 1/9 minute, or 9/7 feet per minute. Snail Q is faster.",
  };
}
/** The student either divides (right) or multiplies. */
function multiplyError(at: number, isRight: boolean, context: string, name: string, amount: Frac, per: Frac, things: string, unit: string, say: Say): Draft {
  const [a, b] = [text(amount), text(per)];
  return {
    family: `multiply-error-${context}-${slug(amount, per)}`,
    ...choice(at, [
      { label: `${isRight ? "Yes" : "No"}. The rate is ${a} ÷ ${b} = ${text(divide(amount, per))}.` },
      { label: `${isRight ? "No" : "Yes"}. The rate is ${a} × ${b} = ${text(multiply(amount, per))}.`, code: "multiplied-instead" },
      { label: `No. The rate is ${b} ÷ ${a} = ${text(divide(per, amount))}.`, code: "inverted-rate" },
      { label: `No. The rate is ${a} + ${b} = ${text(add(amount, per))}.`, code: "added-quantities" },
    ]),
    prompt: `${say(a, b)} ${name} says the rate, in ${things} per ${unit}, is ${text(isRight ? divide(amount, per) : multiply(amount, per))}. Is ${name} right?`,
    explanation: `To find ${things} per ${unit}, divide the ${things} by the ${unit}s: ${a} ÷ ${b} = ${text(divide(amount, per))}. ${isRight ? `The answer makes sense, because 1 whole ${unit} gives more than ${b} ${unit}.` : `${name} multiplied instead, and got less for 1 whole ${unit} than for ${b} ${unit}.`}`,
    hints: [`Is 1 whole ${unit} more or less time than ${b} ${unit}?`, `Should the amount for 1 ${unit} be more or less than ${a}? Check whether ${name}'s number fits.`, "Which operation finds the amount for one?"],
    alternateExample: "If 2/7 inch of rain falls in 1/3 hour, the rate is 2/7 ÷ 1/3 = 6/7 inch per hour, not 2/7 × 1/3.",
  };
}

export const unitRateFractionsPack: SkillPack = {
  skill: {
    id: "unit-rate-fractions", order: 20, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.1", prerequisites: ["unit-rate", "frac-divide-frac"],
    title: "Find unit rates with fractions",
    objective: "Find the amount for one whole unit when one or both quantities in a rate are fractions.",
    lesson: {
      intro: "Sometimes you know what happens in part of an hour or with part of a cup. A unit rate still answers the same question: how much for one whole?",
      workedExample: {
        problem: "Lena walks 3/5 mile in 1/6 hour at a steady pace. What is her speed in miles per hour?",
        steps: ["Miles per hour means the number of miles in 1 whole hour, so divide miles by hours.", "Write the division: 3/5 ÷ 1/6.", "Multiply by the reciprocal: 3/5 × 6 = 18/5.", "Check the size: 1 hour is longer than 1/6 hour, so the answer should be more than 3/5. It is."],
        answer: "18/5 miles per hour",
      },
      keyIdea: "Divide by the quantity named after the word per, even when it is a fraction. Then check the size of your answer.",
    },
  },
  shortName: "unit rates with fractions",
  miniLesson: "Draw a double number line for 3/4 mile in 1/4 hour. Mark 1/4, 2/4, 3/4 and 1 hour and fill in the miles above each mark. Then show that 3/4 ÷ 1/4 gives the same value. Repeat with 3/4 mile in 2/3 hour, and ask students to find the value at 1/3 hour first.",
  misconceptionLabels: {
    "dropped-whole-part": "Used only the fraction part of a mixed number",
    "stopped-at-one-piece": "Found the amount for one piece of the unit and stopped",
    "ignored-numerator": "Multiplied by the denominator without dividing by the numerator",
    "ignored-other-quantity": "Looked at one quantity and ignored the other",
    "division-size-rule": "Used a rule about division and size that is not always true",
    "added-quantities": "Added the two quantities instead of dividing",
  },
  items: buildItems("unit-rate-fractions", 4, {
    practice: [
      wholeRate("pool", 8, [2, 5], "gallons", "minute", (a, b) => `A hose puts ${a} gallons of water in a pool in ${b} minute. At that rate, how many gallons does it put in per minute?`),
      expression(0, "trail", [5, 8], [1, 4], "miles", "hour", (a, b) => `A hiker covers ${a} mile in ${b} hour at a steady pace.`),
      rate("hill", [2, 3], [1, 4], "miles", "hour", (a, b) => `Maya walks ${a} mile up a hill in ${b} hour at a steady pace. What is her speed in miles per hour?`),
      sense(1, "snail", [5, 6], [1, 3], "feet", "minute", (a, b) => `A snail crawls ${a} foot in ${b} minute at a steady pace.`),
      rate("drone", [5, 4], [2, 5], "acres", "hour", (a, b) => `A drone waters ${a} acres of a field in ${b} hour. At that rate, how many acres does it water per hour?`),
      multiplyError(2, false, "faucet", "Omar", [4, 5], [1, 2], "cups", "hour", (a, b) => `A faucet leaks ${a} cup of water in ${b} hour.`),
      chooseOrder("blue paint", [2, 3], "white paint", [3, 5], "An artist"),
      compare(0, { name: "The gray mower", amount: [5, 8], time: [1, 2] }, { name: "The green mower", amount: [2, 3], time: [3, 4] }, "cuts", "acre", "hour", "Two robot mowers work at steady rates.", "Which mower cuts more grass in 1 hour?"),
    ],
    forms: {
      A: [
        rate("lake", [3, 4], [1, 3], "miles", "hour", (a, b) => `Jo walks ${a} mile around a lake in ${b} hour at a steady pace. What is her speed in miles per hour?`),
        wholeRate("tank", 6, [3, 4], "gallons", "minute", (a, b) => `A pump moves ${a} gallons of water in ${b} minute. At that rate, how many gallons does it move per minute?`),
        rate("kayak", [5, 2], [3, 4], "miles", "hour", (a, b) => `A kayaker paddles ${a} miles in ${b} hour at a steady pace. What is the kayaker's speed in miles per hour?`),
        compare(1, { name: "Ana", amount: [3, 4], time: [1, 6] }, { name: "Ben", amount: [1, 2], time: [1, 10] }, "runs", "mile", "hour", "Two friends run at steady speeds.", "Who runs faster?"),
        multiplyError(3, false, "candle", "Priya", [3, 4], [1, 2], "inches", "hour", (a, b) => `A candle burns down ${a} inch in ${b} hour.`),
      ],
      B: [
        rate("tractor", [2, 5], [1, 4], "acres", "hour", (a, b) => `A tractor plows ${a} acre in ${b} hour at a steady rate. How many acres does it plow per hour?`),
        wholeRate("posters", 10, [2, 3], "posters", "hour", (a, b) => `A shop prints ${a} posters in ${b} hour. At that rate, how many posters does it print per hour?`),
        rate("crates", [7, 2], [2, 3], "crates", "hour", (a, b) => `A crew fills ${a} crates with pears in ${b} hour at a steady rate. How many crates does the crew fill per hour?`),
        compare(2, { name: "The blue pump", amount: [1, 2], time: [1, 6] }, { name: "The red pump", amount: [2, 3], time: [1, 4] }, "fills", "tank", "hour", "Two pumps fill tanks of the same size at steady rates.", "Which pump is faster?"),
        multiplyError(1, false, "snow", "Leo", [2, 3], [1, 4], "inches", "hour", (a, b) => `During a storm, ${a} inch of snow falls in ${b} hour.`),
      ],
      C: [
        rate("jam", [5, 6], [1, 2], "cups", "pound", (a, b) => `A cook uses ${a} cup of sugar for ${b} pound of berries. At that rate, how many cups of sugar does the cook use per pound of berries?`),
        wholeRate("boxes", 12, [3, 5], "boxes", "minute", (a, b) => `A conveyor belt carries ${a} boxes in ${b} minute. At that rate, how many boxes does it carry per minute?`),
        rate("sweeper", [7, 3], [3, 4], "miles", "hour", (a, b) => `A street sweeper cleans ${a} miles of road in ${b} hour at a steady rate. How many miles does it clean per hour?`),
        compare(0, { name: "Cleo", amount: [4, 5], time: [1, 8] }, { name: "Dev", amount: [1, 2], time: [1, 12] }, "rides", "mile", "hour", "Two friends ride bikes at steady speeds.", "Who rides faster?"),
        multiplyError(0, true, "soap", "Mina", [5, 6], [1, 3], "ounces", "minute", (a, b) => `A soap machine uses ${a} ounce of oil in ${b} minute.`),
      ],
    },
    retention: [
      rate("rowing", [7, 8], [1, 5], "miles", "hour", (a, b) => `A rowing team covers ${a} mile in ${b} hour at a steady pace. What is the team's speed in miles per hour?`),
      rate("raft", [10, 3], [4, 5], "miles", "hour", (a, b) => `A raft floats ${a} miles down a river in ${b} hour at a steady pace. What is its speed in miles per hour?`),
      multiplyError(2, false, "ribbon", "Gus", [3, 5], [1, 4], "yards", "minute", (a, b) => `A machine rolls up ${a} yard of ribbon in ${b} minute.`),
    ],
    placement: [
      [3, wholeRate("copies", 9, [3, 4], "pages", "minute", (a, b) => `A scanner copies ${a} pages in ${b} minute. At that rate, how many pages does it copy per minute?`)],
      [3, rate("vine", [3, 5], [1, 2], "inches", "day", (a, b) => `A vine grows ${a} inch in ${b} day at a steady rate. How many inches does it grow per day?`)],
      [3, expression(3, "barrel", [7, 8], [2, 3], "gallons", "minute", (a, b) => `A barrel drains ${a} gallon in ${b} minute at a steady rate.`)],
      [4, rate("walker", [9, 4], [3, 5], "miles", "hour", (a, b) => `A mail carrier walks ${a} miles in ${b} hour at a steady pace. What is the mail carrier's speed in miles per hour?`)],
      [4, chooseOrder("honey", [3, 4], "lemon juice", [2, 5], "A tea shop")],
      [4, multiplyError(1, true, "paper", "Rosa", [5, 8], [1, 2], "pounds", "hour", (a, b) => `A shredder cuts up ${a} pound of paper in ${b} hour.`)],
    ],
    public: [
      rate("leak", [4, 5], [1, 3], "gallons", "hour", (a, b) => `A tank leaks ${a} gallon in ${b} hour at a steady rate. How many gallons does it leak per hour?`),
      wholeRate("bread", 6, [2, 3], "loaves", "hour", (a, b) => `A baker shapes ${a} loaves of bread in ${b} hour. At that rate, how many loaves does the baker shape per hour?`),
      sense(3, "fence", [19, 4], [3, 2], "yards", "hour", (a, b) => `A crew paints ${a} yards of fence in ${b} hours at a steady rate.`),
      chooseOrder("vinegar", [3, 8], "oil", [5, 6], "A cook"),
      compare(2, { name: "Kim", amount: [5, 6], time: [1, 4] }, { name: "Lee", amount: [2, 3], time: [1, 5] }, "reads", "chapter", "hour", "Two students read the same book at steady rates. All the chapters are the same length.", "Who reads faster?"),
    ],
  }),
};
