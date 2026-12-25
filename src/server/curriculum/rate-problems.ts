import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";
import { safeExample } from "./ratio-table";

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-");
/** "The left tap" in the middle of a sentence. */
const mid = (name: string) => name.replace(/^The /, "the ");
/** [minutes shown, amount in one minute] */
type Pace = [minutes: number, rate: number];

/** Price for n, then the price for m. */
function newTotal(items: string, n: number, each: number, m: number): Draft {
  const answer = m * each;
  return {
    family: `new-total-${slug(items)}`, responseType: "whole_number", answer: String(answer),
    prompt: `${n} ${items} cost $${n * each}. Each costs the same. How many dollars do ${m} ${items} cost?`,
    explanation: `One costs $${n * each} ÷ ${n} = $${each}. Then ${m} cost ${m} × $${each} = $${answer}.`,
    misconceptions: wrong(answer, [[n * each + m - n, "added-same-amount"], [each, "stopped-at-unit-rate"], [n * each * m, "skipped-unit-rate"]]),
    hints: ["First find the cost of just one.", `Now you want the cost of ${m}. Use the cost of one that many times.`],
    alternateExample: safeExample(answer, ["If 3 combs cost $12, one costs $4, so 10 combs cost $40.", "If 2 locks cost $22, one costs $11, so 5 locks cost $55."]),
  };
}
/** The other direction: money to number of items. */
function budget(items: string, n: number, each: number, m: number): Draft {
  return {
    family: `budget-${slug(items)}`, responseType: "whole_number", answer: String(m),
    prompt: `${n} ${items} cost $${n * each}. Each costs the same. How many ${items} can you buy with $${m * each}?`,
    explanation: `One costs $${n * each} ÷ ${n} = $${each}. Then $${m * each} ÷ $${each} = ${m}.`,
    misconceptions: wrong(m, [[each, "stopped-at-unit-rate"], [n + m * each - n * each, "added-same-amount"], [m * each * each, "multiplied-by-rate"]]),
    hints: ["First find the cost of just one.", `Now ask how many times that cost fits into $${m * each}.`],
    alternateExample: safeExample(m, ["If 3 combs cost $12, one costs $4, so $44 buys 11 combs.", "If 2 locks cost $26, one costs $13, so $65 buys 5 locks."]),
  };
}
/** Three steps: unit price, total, change. */
function change(name: string, items: string, n: number, each: number, m: number, paid: number): Draft {
  const total = m * each;
  const answer = paid - total;
  return {
    family: `change-${slug(items)}`, responseType: "whole_number", answer: String(answer),
    prompt: `${n} ${items} cost $${n * each}. ${name} buys ${m} ${items} at the same price for each one and pays with $${paid}. How many dollars of change does ${name} get?`,
    explanation: `One costs $${n * each} ÷ ${n} = $${each}, so ${m} cost ${m} × $${each} = $${total}. The change is $${paid} − $${total} = $${answer}.`,
    misconceptions: wrong(answer, [[total, "missed-last-step"], [paid - (n * each + m - n), "added-same-amount"], [paid - n * each, "used-first-amount"]]),
    hints: ["Find the cost of one first.", `Use it to find the cost of ${m}. Then think about what is left from $${paid}.`],
    alternateExample: safeExample(answer, ["If 3 combs cost $12, one costs $4. Then 10 combs cost $40, and paying with $60 leaves $20.", "If 2 locks cost $22, one costs $11. Then 5 locks cost $55, and paying with $100 leaves $45."]),
  };
}
/** Speed, then time for the rest of the trip. */
function timeLeft(who: string, verb: string, unit: string, per: string, hours: number, speed: number, more: number): Draft {
  const [done, whole] = [hours * speed, (hours + more) * speed];
  return {
    family: `time-left-${slug(who)}`, responseType: "whole_number", answer: String(more),
    prompt: `A ${who} has to ${verb} ${whole} ${unit} in all. It covers the first ${done} ${unit} in ${hours} ${per}s. At the same speed, how many more ${per}s will the rest take?`,
    explanation: `The speed is ${done} ÷ ${hours} = ${speed} ${unit} per ${per}. There are ${whole} − ${done} = ${whole - done} ${unit} left, and ${whole - done} ÷ ${speed} = ${more} ${per}s.`,
    misconceptions: wrong(more, [[hours + more, "missed-last-step"], [speed, "stopped-at-unit-rate"], [whole - done, "missed-last-step"]]),
    hints: [`How many ${unit} does it cover in one ${per}?`, `Work out how many ${unit} are left. Then ask how many ${per}s that takes at the same speed.`],
    alternateExample: safeExample(more, [
      "A barge has 88 km to travel and covers 24 km in 3 hours. Its speed is 8 km per hour. The other 64 km take 8 hours.",
      "A canoe has 45 km to travel and covers 10 km in 2 hours. Its speed is 5 km per hour. The other 35 km take 7 hours.",
    ]),
  };
}
/** Two unit rates working at the same time. */
function together(one: string, two: string, verb: string, things: string, [t1, r1]: Pace, [t2, r2]: Pace, t: number): Draft {
  const answer = (r1 + r2) * t;
  return {
    family: `together-${slug(things)}`, responseType: "whole_number", answer: String(answer),
    prompt: `${one} ${verb} ${t1 * r1} ${things} in ${t1} minutes. ${two} ${verb} ${t2 * r2} ${things} in ${t2} minutes. Both start together and keep the same pace. How many ${things} do they finish altogether in ${t} minutes?`,
    explanation: `The rates are ${t1 * r1} ÷ ${t1} = ${r1} and ${t2 * r2} ÷ ${t2} = ${r2} per minute, which is ${r1 + r2} per minute together. In ${t} minutes that is ${r1 + r2} × ${t} = ${answer}.`,
    misconceptions: wrong(answer, [[r1 + r2, "stopped-at-unit-rate"], [r1 * t, "counted-one-worker"], [r2 * t, "counted-one-worker"], [t1 * r1 + t2 * r2, "used-first-amount"]]),
    hints: ["Find how many each one finishes in 1 minute.", `Put the two rates together to see what happens each minute. Then use all ${t} minutes.`],
    alternateExample: safeExample(answer, ["One press makes 12 tags in 3 minutes and another makes 10 tags in 2 minutes. That is 4 + 5 = 9 tags each minute, or 63 tags in 7 minutes."]),
  };
}
/** Two unit rates compared over the same time. */
function howManyMore(one: string, two: string, verb: string, things: string, [t1, r1]: Pace, [t2, r2]: Pace, t: number): Draft {
  const apart = Math.abs(r1 - r2);
  const [fast, slow] = r1 > r2 ? [one, two] : [two, one];
  return {
    family: `how-many-more-${slug(things)}`, responseType: "whole_number", answer: String(apart * t),
    prompt: `${one} ${verb} ${t1 * r1} ${things} in ${t1} minutes. ${two} ${verb} ${t2 * r2} ${things} in ${t2} minutes. Both keep the same pace. In ${t} minutes, how many more ${things} does ${mid(fast)} finish than ${mid(slow)}?`,
    explanation: `The rates are ${r1} and ${r2} per minute. That is a difference of ${apart} each minute, so in ${t} minutes the difference is ${apart} × ${t} = ${apart * t}.`,
    misconceptions: wrong(apart * t, [[apart, "stopped-at-unit-rate"], [Math.max(r1, r2) * t, "missed-last-step"], [Math.min(r1, r2) * t, "missed-last-step"], [Math.abs(t1 * r1 - t2 * r2), "used-first-amount"]]),
    hints: ["Find how many each one finishes in 1 minute.", `Find how many each one finishes in ${t} minutes, then compare those amounts.`],
    alternateExample: safeExample(apart * t, ["One press makes 12 tags in 3 minutes and another makes 14 tags in 2 minutes. That is 4 and 7 each minute. In 5 minutes they make 20 and 35 tags, a difference of 15."]),
  };
}
/** The unit rate and the answer are both fractions. */
function fractionUse(user: string, unit: string, stuff: string, things: string, amount: number, n: number, m: number): Draft {
  const g = gcd(amount * m, n);
  const answer = `${(amount * m) / g}/${n / g}`;
  return {
    family: `fraction-use-${slug(things)}`, responseType: "fraction", answer,
    prompt: `${user} uses ${amount} ${unit} of ${stuff} for ${n} ${things}. At the same rate, how many ${unit} of ${stuff} are needed for ${m} ${things}? Write a fraction.`,
    explanation: `One needs ${amount} ÷ ${n} = ${amount}/${n}. Then ${m} need ${m} × ${amount}/${n} = ${amount * m}/${n}${g > 1 ? `, which equals ${answer}` : ""}.`,
    misconceptions: wrong((amount * m) / n, [[`${amount}/${n}`, "stopped-at-unit-rate"], [`${n}/${amount}`, "inverted-rate"], [`${n * m}/${amount}`, "inverted-rate"]]),
    hints: [`Find the amount for one first. Share ${amount} ${unit} equally ${n} ways and write it as a fraction.`, `Now you need ${m} of those equal shares.`],
    alternateExample: safeExample(answer, ["If 3 liters fill 11 jars, one jar holds 3/11 liter, so 2 jars hold 6/11 liter."]),
  };
}
/** Choose the calculation, cost direction. */
function costExpression(at: number, stuff: string, n: number, each: number, m: number): Draft {
  const total = n * each;
  return {
    family: `cost-expression-${slug(stuff)}`,
    ...choice(at, [
      { label: `(${total} ÷ ${n}) × ${m}` }, { label: `(${n} ÷ ${total}) × ${m}`, code: "inverted-rate" },
      { label: `${total} + (${m} − ${n})`, code: "added-same-amount" }, { label: `${total} × ${m}`, code: "skipped-unit-rate" },
    ]),
    prompt: `${n} kilograms of ${stuff} cost $${total}. At the same rate, which calculation gives the cost in dollars of ${m} kilograms?`,
    explanation: `${total} ÷ ${n} = ${each} is the cost in dollars of one kilogram. Multiply it by ${m} to get the cost of ${m} kilograms: $${each * m}.`,
    hints: ["Look for the part of the calculation that gives the cost of one kilogram.", `Dollars per kilogram means dollars divided by kilograms. What do you do with that rate to pay for ${m} kilograms?`],
    alternateExample: "If 2 meters of rope cost $14, then 14 ÷ 2 = 7 dollars per meter. So 9 meters cost 7 × 9 = 63 dollars.",
  };
}
/** Choose the calculation, time direction. */
function timeExpression(at: number, who: string, hours: number, speed: number, needed: number): Draft {
  const [distance, goal] = [hours * speed, needed * speed];
  return {
    family: `time-expression-${slug(who)}`,
    ...choice(at, [
      { label: `${goal} ÷ (${distance} ÷ ${hours})` }, { label: `${goal} × (${distance} ÷ ${hours})`, code: "multiplied-by-rate" },
      { label: `${goal} ÷ (${hours} ÷ ${distance})`, code: "inverted-rate" }, { label: `${hours} + (${goal} − ${distance})`, code: "added-same-amount" },
    ]),
    prompt: `A ${who} travels ${distance} kilometers in ${hours} hours. At the same speed, which calculation gives the number of hours it needs to travel ${goal} kilometers?`,
    explanation: `${distance} ÷ ${hours} = ${speed} is the speed in kilometers per hour. Divide ${goal} by the speed to get the time: ${needed} hours.`,
    hints: ["Look for the part of the calculation that gives the kilometers in one hour.", `Once you know the kilometers in one hour, ask how many of those hours fit into ${goal} kilometers.`],
    alternateExample: "A cart rolls 18 meters in 6 seconds, which is 3 meters per second. To roll 33 meters it needs 33 ÷ 3 = 11 seconds.",
  };
}
/** What the student in the story does: nothing wrong, multiplies or adds in step 2, or divides numbers that do not go together in step 1. */
type Slip = "none" | "multiplied" | "added" | "mixed-pairs";
function fixStep(at: number, slip: Slip, name: string, thing: string, verb: string, unit: string, t: number, rate: number, needed: number): Draft {
  const [amount, goal] = [t * rate, needed * rate];
  const added = t + goal - amount;
  const first = `${amount} ÷ ${t} = ${rate}`;
  const multiplyFirst = { label: `Fix step 1. Multiply ${amount} by ${t} instead of dividing.`, code: "multiplied-instead" };
  const addSecond = { label: `Fix step 2. Add ${goal} − ${amount} = ${goal - amount} to ${t} to get ${added} minutes.`, code: "added-same-amount" };
  const multiplySecond = { label: `Fix step 2. Multiply ${goal} by ${rate} to get ${goal * rate} minutes.`, code: "multiplied-by-rate" };
  const divideSecond = { label: `Fix step 2. Divide ${goal} by ${rate} to get ${needed} minutes.` };
  const story = {
    none: { steps: [first, `${goal} ÷ ${rate} = ${needed}`], options: [{ label: `Change nothing. ${needed} minutes is correct.` }, multiplyFirst, addSecond, multiplySecond] },
    multiplied: { steps: [first, `${goal} × ${rate} = ${goal * rate}`], options: [divideSecond, multiplyFirst, addSecond, { label: `Change nothing. ${goal * rate} minutes is correct.`, code: "multiplied-by-rate" }] },
    added: { steps: [first, `${t} + (${goal} − ${amount}) = ${added}`], options: [divideSecond, multiplyFirst, multiplySecond, { label: `Change nothing. ${added} minutes is correct.`, code: "added-same-amount" }] },
    "mixed-pairs": {
      steps: [`${goal} ÷ ${t} = ${goal / t}`, `${goal} ÷ ${goal / t} = ${t}`],
      options: [
        { label: `Fix step 1. Divide ${amount} by ${t}, which leads to ${needed} minutes.` }, addSecond,
        { label: `Fix step 2. Multiply ${goal} by ${goal / t} to get ${(goal * goal) / t} minutes.`, code: "multiplied-by-rate" },
        { label: `Change nothing. ${t} minutes is correct.`, code: "mixed-up-pairs" },
      ],
    },
  }[slip];
  return {
    family: `fix-step-${slug(thing)}`,
    ...choice(at, story.options),
    prompt: `A ${thing} ${verb} ${amount} ${unit} in ${t} minutes. ${name} wants to find the time for ${goal} ${unit} at the same rate. Step 1: ${story.steps[0]}. Step 2: ${story.steps[1]} minutes. What should ${name} do?`,
    explanation: `${slip === "mixed-pairs"
      ? `Step 1 uses numbers that do not go together. ${amount} ${unit} goes with ${t} minutes, so the rate is ${amount} ÷ ${t} = ${rate} ${unit} per minute.`
      : `Step 1 is right: the rate is ${rate} ${unit} per minute.`} The time is the number of ${rate}s in ${goal}: ${goal} ÷ ${rate} = ${needed} minutes.${slip === "none" ? " Both steps are right." : ""}`,
    hints: [
      `Check whether ${name}'s answer makes sense. ${goal} is more than ${amount} but less than twice ${amount}, so how should the times compare?`,
      `How many ${unit} go with ${t} minutes? Use that pair to say what happens in 1 minute, then ask how many of those minutes make ${goal} ${unit}.`,
    ],
    alternateExample: "A fan uses 66 units of power in 11 hours, which is 6 units per hour. To use 78 units it runs for 78 ÷ 6 = 13 hours.",
  };
}

export const rateProblemsItems = buildItems("rate-problems", 4, {
  practice: [
    newTotal("sketchbooks", 5, 3, 8), costExpression(0, "apples", 5, 4, 8), budget("museum tickets", 4, 7, 9),
    timeLeft("delivery van", "drive", "miles", "hour", 2, 45, 3), together("Ana", "Ben", "folds", "napkins", [6, 7], [5, 6], 12),
    change("Priya", "cans of paint", 6, 8, 9, 100), fractionUse("A painter", "liters", "varnish", "chairs", 2, 9, 4),
    fixStep(1, "multiplied", "Sam", "pump", "moves", "liters", 5, 9, 8),
  ],
  forms: {
    A: [
      change("Marcus", "sandwiches", 4, 6, 7, 50), timeLeft("bus", "travel", "miles", "hour", 3, 40, 4),
      together("Machine A", "Machine B", "fills", "jars", [6, 7], [4, 9], 10), fractionUse("A baker", "cups", "sugar", "loaves", 2, 11, 5),
      fixStep(2, "none", "Nia", "copier", "prints", "pages", 4, 12, 7),
    ],
    B: [
      change("Rosa", "flower pots", 5, 7, 8, 60), timeLeft("cargo ship", "sail", "miles", "hour", 4, 20, 6),
      together("Theo", "Lily", "packs", "boxes", [7, 3], [9, 2], 20), fractionUse("A gardener", "liters", "plant food", "trees", 3, 13, 4),
      fixStep(3, "added", "Omar", "hose", "sprays", "liters", 3, 15, 5),
    ],
    C: [
      change("Kofi", "movie passes", 3, 9, 5, 60), timeLeft("freight train", "travel", "miles", "hour", 5, 30, 7),
      together("Robot A", "Robot B", "sorts", "parcels", [5, 8], [3, 12], 10), fractionUse("A tailor", "meters", "ribbon", "badges", 4, 15, 2),
      fixStep(0, "mixed-pairs", "Maya", "conveyor belt", "carries", "bricks", 6, 12, 9),
    ],
  },
  retention: [
    change("Ella", "basketballs", 3, 12, 5, 80), timeLeft("ferry", "travel", "kilometers", "hour", 2, 18, 3),
    together("The old printer", "The new printer", "prints", "posters", [8, 4], [5, 11], 6),
  ],
  placement: [
    [3, newTotal("bus passes", 4, 6, 9)], [3, budget("goldfish", 5, 3, 14)], [3, costExpression(2, "rice", 4, 3, 7)],
    [4, timeLeft("tractor", "drive", "kilometers", "hour", 3, 14, 2)],
    [4, howManyMore("The left tap", "The right tap", "fills", "bottles", [4, 5], [6, 8], 9)],
    [4, fractionUse("A cook", "cups", "oil", "salads", 3, 14, 3)],
  ],
  public: [
    timeExpression(3, "sailboat", 3, 15, 5), budget("baseball caps", 3, 11, 7),
    together("Ivy", "Jon", "seals", "envelopes", [4, 6], [3, 9], 8), howManyMore("The small oven", "The large oven", "bakes", "rolls", [10, 3], [8, 5], 30),
    change("Zoe", "lunch bowls", 4, 9, 6, 70),
  ],
});

export const rateProblemsPack: SkillPack = {
  skill: {
    id: "rate-problems", order: 18, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.3b", prerequisites: ["unit-rate"],
    title: "Solve multi-step unit rate problems",
    objective: "Use a unit rate to solve problems about price, speed and work, in either direction.",
    lesson: {
      intro: "Once you know the amount for one, you can find the amount for many. You can also work backward to find how many.",
      workedExample: {
        problem: "A tour boat covers 36 miles in 3 hours. The whole trip is 84 miles. At the same speed, how many more hours will the rest take?",
        steps: [
          "Find the unit rate: 36 ÷ 3 = 12 miles per hour.",
          "Find the distance left: 84 − 36 = 48 miles.",
          "Each hour covers 12 miles, so divide: 48 ÷ 12 = 4.",
          "Check the question. It asks for more hours, not the total time.",
        ],
        answer: "4 more hours",
      },
      keyIdea: "Find the amount for one first. Multiply when you know how many ones there are. Divide when you need to find how many ones there are.",
    },
  },
  shortName: "unit rate problems",
  miniLesson: "Put 36 miles in 3 hours on a double number line and mark 1 hour. Ask one group to find the miles in 5 hours and another to find the hours for 84 miles. Compare who multiplied, who divided, and why.",
  misconceptionLabels: {
    "missed-last-step": "Stopped before the last step",
    "used-first-amount": "Used the starting amounts without finding the new ones",
    "multiplied-by-rate": "Multiplied by the unit rate when dividing was needed",
    "mixed-up-pairs": "Divided numbers that do not go together",
    "skipped-unit-rate": "Multiplied without finding the unit rate first",
    "counted-one-worker": "Counted only one of the two rates",
  },
  items: rateProblemsItems,
};
