import { buildItems, choice, gcd, wrong, type Draft, type SkillPack } from "./build";
import { pickExample } from "./proportion-equation";

/** a goes with b, so c goes with what? The steps go through the greatest number that divides both a and c. */
function missing(slug: string, a: number, b: number, c: number, things: string, facts: string, ask: string, measure: (n: number) => string): Draft {
  const g = gcd(a, c);
  const part = (b * g) / a;
  const answer = part * (c / g);
  const prompt = `${facts} ${ask}`;
  return {
    family: `missing-${slug}`, prompt, responseType: "whole_number", answer: String(answer),
    explanation: `Divide ${a} and ${b} by ${a / g}: ${g} ${things} go with ${measure(part)}. Then multiply both by ${c / g}: ${c} ${things} go with ${measure(answer)}.`,
    misconceptions: wrong(answer, [[b + c - a, "added-same-amount"], [b, "scaled-one-quantity"], [b * c, "scale-for-one"]]),
    hints: [`${a} ${things} go with ${measure(b)}. Both numbers must change by the same multiplier.`, `Find the amount for a smaller number of ${things} that divides evenly into both ${a} and ${c}.`],
    alternateExample: pickExample(prompt, String(answer), [
      "4 pears weigh 22 ounces. Then 2 pears weigh 11 ounces, so 10 pears weigh 5 × 11 = 55 ounces.",
      "6 shells weigh 26 grams. Then 3 shells weigh 13 grams, so 15 shells weigh 5 × 13 = 65 grams.",
    ]),
  };
}

function scaleToReal(slug: string, a: number, small: string, b: number, big: string, times: number, intro: string, ask: (length: number) => string): Draft {
  const c = a * times;
  return {
    family: `scale-real-${slug}`, responseType: "whole_number", answer: String(b * times),
    prompt: `${intro}, ${a} ${small} stand for ${b} ${big}. ${ask(c)}`,
    explanation: `${c} ÷ ${a} = ${times}, so there are ${times} groups of ${a} ${small}. Each group stands for ${b} ${big}: ${times} × ${b} = ${b * times} ${big}.`,
    misconceptions: wrong(b * times, [[b + c - a, "added-same-amount"], [b * c, "scale-for-one"], [times, "stopped-at-multiplier"]]),
    hints: [`How many groups of ${a} ${small} fit in ${c} ${small}?`, `Each of those groups stands for ${b} ${big}.`],
    alternateExample: "On a plan, 3 inches stand for 10 feet. A 21-inch line is 7 groups of 3 inches, so it stands for 7 × 10 = 70 feet.",
  };
}

function scaleToDrawing(slug: string, a: number, small: string, b: number, big: string, times: number, intro: string, ask: (length: number) => string): Draft {
  const real = b * times;
  return {
    family: `scale-drawing-${slug}`, responseType: "whole_number", answer: String(a * times),
    prompt: `${intro} uses ${a} ${small} for every ${b} ${big}. ${ask(real)}`,
    explanation: `${real} ÷ ${b} = ${times}, so the real length is ${times} groups of ${b} ${big}. Each group is ${a} ${small}: ${times} × ${a} = ${a * times} ${small}.`,
    misconceptions: wrong(a * times, [[(real * b) / a, "flipped-scale"], [a + real - b, "added-same-amount"], [a * real, "scale-for-one"], [times, "stopped-at-multiplier"]]),
    hints: [`How many groups of ${b} ${big} fit in ${real} ${big}?`, `Each of those groups is shown as ${a} ${small}.`],
    alternateExample: "A plan uses 3 inches for every 10 feet. A real length of 70 feet is 7 groups of 10 feet, so it is drawn as 7 × 3 = 21 inches.",
  };
}

/** The total of the mix is known; the question asks for the first part. */
function mixture(slug: string, a: number, first: string, b: number, second: string, batches: number, unit: string, mix: string, share: string): Draft {
  const total = (a + b) * batches;
  const answer = a * batches;
  return {
    family: `mixture-${slug}`, responseType: "whole_number", answer: String(answer),
    prompt: `${mix} is made with ${a} ${unit} of ${first} for every ${b} ${unit} of ${second}, and nothing else. How many ${unit} of ${first} are in ${total} ${unit} of ${share}?`,
    explanation: `One batch is ${a} + ${b} = ${a + b} ${unit}. ${total} ÷ ${a + b} = ${batches} batches, so there are ${a} × ${batches} = ${answer} ${unit} of ${first}.`,
    misconceptions: wrong(answer, [[(total * a) / b, "part-whole-mixup"], [b * batches, "wrong-part"], [batches, "stopped-at-multiplier"]]),
    hints: [
      `The ${total} ${unit} are everything mixed together, not just the ${second}.`,
      `Find how many ${unit} one small batch of ${first} and ${second} makes together.`,
      `Find how many of those small batches make ${total} ${unit}.`,
    ],
    alternateExample: "A road mix has 1 scoop of salt for every 3 scoops of sand, so one batch is 4 scoops. In 44 scoops there are 11 batches, which means 11 scoops of salt.",
  };
}

/** a goes with b, and c goes with x. `top` names the quantity on top: the kind a and c count, or the other kind when `flip` is set. */
function setUp(at: number, slug: string, a: number, b: number, c: number, facts: string, x: string, top: string, flip = false): Draft {
  const label = flip ? `${b}/${a} = x/${c}` : `${a}/${b} = ${c}/x`;
  return {
    family: `set-up-${slug}`,
    prompt: `${facts} Let x be ${x}. Which proportion is correct?`,
    ...choice(at, [
      { label }, { label: `${a}/${b} = x/${c}`, code: "mismatched-units" },
      { label: `${a}/${c} = x/${b}`, code: "mismatched-units" }, { label: `${b}/${a} = ${c}/x`, code: "mismatched-units" },
    ]),
    explanation: `In ${label}, the ${top} are on top on both sides, and each fraction uses numbers that go together. Solving it gives x = ${(b * c) / a}.`,
    hints: ["Find the two numbers that go together, and use them in one fraction.", `If the ${top} are on top on one side, they must be on top on the other side too.`],
    alternateExample: "7 bags hold 9 kilograms, and x is the kilograms in 13 bags. Bags over kilograms on both sides gives 7/9 = 13/x.",
  };
}

function startingFee(slug: string, fee: number, rate: number, n: number, times: number, facts: string, ask: (hours: number) => string): Draft {
  const m = n * times;
  const answer = fee + rate * m;
  const known = fee + rate * n;
  return {
    family: `starting-fee-${slug}`, responseType: "whole_number", answer: String(answer),
    prompt: `${facts} The total for ${n} hours is $${known}. ${ask(m)}`,
    explanation: `The $${fee} is charged only once, so the total is not proportional to the hours. The hours cost ${m} × $${rate} = $${rate * m}, and $${rate * m} + $${fee} = $${answer}.`,
    misconceptions: wrong(answer, [[known * times, "treated-as-proportional"], [rate * m, "left-out-starting-amount"], [known + m - n, "added-same-amount"]]),
    hints: ["Which part of the cost changes with the hours, and which part is paid only once?", `Find the cost of the ${m} hours by themselves. Then think about the one-time charge.`],
    alternateExample: "A class costs $10 to join plus $7 a visit. 5 visits cost 5 × $7 + $10 = $45. 10 visits cost 10 × $7 + $10 = $80, which is not double.",
  };
}

/** options: the proportional problem first, then one with a fixed difference, one with a fixed time, one with a starting amount. */
function recognise(at: number, slug: string, who: string, options: [string, string, string, string]): Draft {
  return {
    family: `recognise-${slug}`,
    prompt: `${who} is sorting word problems. Which one can be solved with a proportion?`,
    ...choice(at, options.map((label, i) => (i === 0 ? { label } : { label, code: "treated-as-proportional" }))),
    explanation: `The correct choice is: ${options[0]} In that problem, doubling one quantity doubles the other. The other problems have a difference that stays the same, a time that stays the same, or a starting amount.`,
    hints: ["For each problem ask: if one number doubles, does the other number have to double too?", "Watch for a starting amount, a difference that never changes, or a time that does not depend on how many there are."],
    alternateExample: "If each bag holds the same number of apples, twice as many bags means twice as many apples. That is proportional. The gap between two people's ages never changes, so doubling one age does not double the other.",
  };
}

/** The student either adds the same amount or scales both amounts (right). */
function addedInstead(at: number, isRight: boolean, slug: string, who: string, a: number, b: number, times: number, recipe: string, first: string, second: string): Draft {
  const c = a * times;
  const extra = c - a;
  return {
    family: `added-instead-${slug}`,
    prompt: `${recipe} uses ${a} ${first} for every ${b} ${second}. ${who} uses ${c} ${first} and says, "${isRight
      ? `I multiplied ${a} by ${times}, so I need ${b} × ${times} = ${b * times} ${second}.`
      : `I added ${extra} to ${a}, so I need ${b} + ${extra} = ${b + extra} ${second}.`}" How many ${second} keep the recipe the same?`,
    ...choice(at, [
      { label: `${b * times} ${second}, because both amounts are multiplied by ${times}` },
      { label: `${b + extra} ${second}, because both amounts go up by ${extra}`, code: "added-same-amount" },
      { label: `${b} ${second}, because only the first amount changes`, code: "scaled-one-quantity" },
      { label: `${b * c} ${second}, because ${b} × ${c} = ${b * c}`, code: "scale-for-one" },
    ]),
    explanation: `${a} × ${times} = ${c}, so ${who} is making ${times} batches. ${times} batches need ${b} × ${times} = ${b * times} ${second}. Adding ${extra} to both amounts changes the recipe.`,
    hints: ["Think about how many full batches are being made.", `What do you multiply ${a} by to get ${c}?`],
    alternateExample: "A tea uses 1 cup of mint for 10 cups of water. With 5 cups of mint there are 5 batches, so the water is 5 × 10 = 50 cups.",
  };
}

const items = buildItems("solve-proportion", 4, {
  practice: [
    setUp(1, "oranges", 6, 4, 15, "6 oranges make 4 cups of juice, and all the oranges are alike.", "the number of cups of juice from 15 oranges", "oranges"),
    missing("notebooks", 6, 15, 14, "notebooks", "6 identical notebooks cost $15.", "How many dollars do 14 of these notebooks cost?", (n) => `$${n}`),
    scaleToReal("towns", 2, "centimeters", 15, "kilometers", 4, "On a map", (c) => `Two towns are ${c} centimeters apart on the map. How many kilometers apart are they really?`),
    scaleToDrawing("classroom", 2, "inches", 5, "feet", 6, "A scale drawing of a classroom", (r) => `One wall is really ${r} feet long. How many inches long is it in the drawing?`),
    mixture("purple", 3, "red paint", 5, "blue paint", 5, "liters", "A purple paint", "the purple paint"),
    recognise(0, "pens", "Hana", [
      "4 pens cost $6, and every pen costs the same. What do 10 pens cost?",
      "Ava is 6 years old and Ben is 10. How old will Ben be when Ava is 12?",
      "1 towel dries on a clothesline in 3 hours. How long do 5 towels take if they all hang at once?",
      "A taxi charges $4 to start plus $2 a mile. A 3-mile ride costs $10. What does a 9-mile ride cost?",
    ]),
    startingFee("bike", 5, 3, 2, 3, "Renting a bike costs $5 to start, plus $3 for each hour.", (h) => `How many dollars does a ${h}-hour rental cost?`),
    addedInstead(3, false, "cocoa", "Omar", 3, 8, 3, "A cocoa recipe", "scoops of cocoa", "cups of milk"),
  ],
  // In every form the first item puts the unknown on top, so the forms ask for the same thinking.
  forms: {
    A: [
      setUp(0, "paint", 4, 90, 10, "4 cans of paint cover 90 square meters, and every can covers the same area.", "the number of square meters that 10 cans cover", "square meters", true),
      missing("bricks", 8, 20, 18, "bricks", "8 identical bricks weigh 20 kilograms.", "How many kilograms do 18 of these bricks weigh?", (n) => `${n} kilograms`),
      scaleToReal("hallway", 3, "inches", 8, "feet", 4, "On a floor plan", (c) => `A hallway is ${c} inches long on the plan. How many feet long is the real hallway?`),
      mixture("punch", 2, "cranberry juice", 3, "apple juice", 6, "cups", "A fruit punch", "the punch"),
      recognise(2, "rice", "Jonah", [
        "3 equal bags of rice weigh 12 pounds. What do 7 of these bags weigh?",
        "Mia is 5 years old and Leo is 9. How old will Leo be when Mia is 10?",
        "2 friends watch a movie together in 90 minutes. How long does the movie take if 6 friends watch it together?",
        "A gym charges $20 to join plus $10 a month. The first 2 months cost $40. What do the first 6 months cost?",
      ]),
    ],
    B: [
      setUp(2, "grass", 6, 80, 15, "6 ounces of grass seed cover 80 square feet.", "the number of square feet that 15 ounces cover at the same rate", "square feet", true),
      missing("jars", 6, 33, 10, "jars", "6 identical full jars hold 33 cups of soup.", "How many cups do 10 of these jars hold?", (n) => `${n} cups`),
      scaleToReal("trail", 4, "centimeters", 7, "kilometers", 5, "On a trail map", (c) => `A trail is ${c} centimeters long on the map. How many kilometers long is the real trail?`),
      mixture("snack", 3, "raisins", 4, "nuts", 8, "cups", "A snack mix", "the snack mix"),
      recognise(1, "tiles", "Priya", [
        "5 identical tiles cover 10 square feet. What area do 12 of these tiles cover?",
        "One tree is 4 feet tall and another is 7 feet tall. Both grow 1 foot a year. How tall is the taller tree when the shorter one is 8 feet tall?",
        "1 singer sings a song in 3 minutes. How long does the same song take if 4 singers sing it together?",
        "A phone plan costs $15 plus $5 for each gigabyte. Using 2 gigabytes costs $25. What does using 8 gigabytes cost?",
      ]),
    ],
    C: [
      setUp(3, "pancakes", 8, 20, 12, "8 scoops of flour make 20 pancakes, and all the pancakes are alike.", "the number of pancakes that 12 scoops make", "pancakes", true),
      missing("panels", 9, 24, 15, "panels", "9 identical fence panels are 24 meters long in all.", "How many meters long are 15 of these panels in all?", (n) => `${n} meters`),
      scaleToReal("garden", 2, "inches", 9, "feet", 6, "On a plan of a garden", (c) => `A path is ${c} inches long on the plan. How many feet long is the real path?`),
      mixture("potting", 2, "sand", 5, "soil", 5, "buckets", "A potting mix", "the potting mix"),
      recognise(3, "seed", "Caleb", [
        "6 equal scoops of birdseed fill 2 feeders. How many scoops fill 9 feeders of the same size?",
        "Sam has 8 stickers and Rita has 12. Each gets 1 more sticker a day. How many will Rita have when Sam has 16?",
        "1 egg boils in 10 minutes. How long do 3 eggs take if they boil in the same pot at the same time?",
        "A shop charges $6 to set up a poster order plus $1 a poster. An order of 4 posters costs $10. What does an order of 12 cost?",
      ]),
    ],
  },
  retention: [
    scaleToReal("pond", 3, "centimeters", 40, "meters", 6, "On a park map", (c) => `A pond is ${c} centimeters wide on the map. How many meters wide is the real pond?`),
    mixture("green", 4, "yellow paint", 5, "blue paint", 5, "cups", "A green paint", "the green paint"),
    recognise(0, "bottles", "Tess", [
      "A machine fills 8 bottles in 5 seconds and keeps the same speed. How many bottles does it fill in 20 seconds?",
      "Nia is 3 laps ahead of Theo, and both run at the same speed. How many laps has Nia run when Theo has run 10?",
      "1 bus takes 40 minutes to drive to school. How long do 2 buses take if they drive the same route together?",
      "A pool holds 50 gallons. A hose adds 10 gallons a minute, so the pool holds 80 gallons after 3 minutes. How much does it hold after 9 minutes?",
    ]),
  ],
  placement: [
    [3, missing("pumpkins", 4, 18, 10, "pumpkins", "4 identical pumpkins cost $18.", "How many dollars do 10 of these pumpkins cost?", (n) => `$${n}`)],
    [3, scaleToReal("lake", 2, "inches", 5, "miles", 6, "On a lake map", (c) => `Two docks are ${c} inches apart on the map. How many miles apart are they really?`)],
    [4, setUp(2, "pump", 5, 18, 20, "A pump fills 18 buckets in 5 minutes and keeps the same speed.", "the number of buckets it fills in 20 minutes", "buckets", true)],
    [4, mixture("granola", 2, "seeds", 7, "oats", 8, "cups", "A granola", "the granola")],
    [4, startingFee("skating", 4, 2, 3, 3, "A skating rink charges $4 for skates, plus $2 for each hour on the ice.", (h) => `How many dollars is the total for ${h} hours?`)],
    [4, scaleToDrawing("bridge", 3, "centimeters", 4, "meters", 9, "A scale model of a bridge", (r) => `The real bridge is ${r} meters long. How many centimeters long is the model?`)],
  ],
  public: [
    missing("juice", 10, 4, 35, "lemons", "10 lemons make 4 cups of juice, and all the lemons are alike.", "How many cups of juice do 35 lemons make?", (n) => `${n} cups of juice`),
    scaleToReal("boat", 5, "centimeters", 4, "meters", 6, "On a scale drawing of a boat", (c) => `The boat is ${c} centimeters long in the drawing. How many meters long is the real boat?`),
    mixture("syrup", 3, "berry syrup", 7, "water", 7, "cups", "A berry drink", "the berry drink"),
    recognise(1, "stew", "Diego", [
      "3 cups of rice serve 8 people. How many cups serve 24 people if everyone gets the same amount?",
      "Zoe is 2 years old and her sister is 7. How old will her sister be when Zoe is 8?",
      "1 shirt dries in the sun in 2 hours. How long do 6 shirts take if they are all spread out at once?",
      "A plant is 4 centimeters tall and grows 2 centimeters a week. It is 10 centimeters tall after 3 weeks. How tall is it after 12 weeks?",
    ]),
    addedInstead(0, true, "dye", "Priya", 2, 5, 4, "A dye recipe", "spoons of powder", "cups of water"),
  ],
});

export const solveProportionPack: SkillPack = {
  shortName: "proportion problems",
  miniLesson: "Put four short problems on cards: a price, a map scale, two ages and a rental with a starting charge. Have students double one quantity in each and decide whether the other doubles. Solve only the ones that pass the test, using a ratio table.",
  skill: {
    id: "solve-proportion", order: 24, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.3", prerequisites: ["constant-proportionality"],
    title: "Solve proportion problems",
    objective: "Find a missing value in a proportional situation, and recognize when a situation is not proportional.",
    lesson: {
      intro: "Maps, recipes and prices often keep the same ratio, so you can use one pair of numbers to find another. First check that the two quantities really are proportional: when one doubles, the other must double too.",
      workedExample: {
        problem: "A light blue paint uses 3 cups of blue for every 8 cups of white. How many cups of blue are in 66 cups of light blue paint?",
        steps: ["Doubling the blue and the white doubles the paint, so this is proportional.", "One batch is 3 + 8 = 11 cups of paint.", "66 ÷ 11 = 6, so 66 cups is 6 batches.", "Each batch has 3 cups of blue: 6 × 3 = 18."],
        answer: "18 cups of blue",
      },
      keyIdea: "Match the numbers that go together, then multiply or divide both by the same number. If there is a starting amount or a difference that never changes, the situation is not proportional.",
    },
  },
  misconceptionLabels: {
    "mismatched-units": "Put unlike quantities in matching places in a proportion",
    "scale-for-one": "Treated the amount for a group as if it were the amount for one",
    "flipped-scale": "Used the scale in the wrong direction",
    "stopped-at-multiplier": "Found the multiplier but did not use it",
    "treated-as-proportional": "Treated a relationship that is not proportional as proportional",
    "left-out-starting-amount": "Left out the starting amount",
  },
  items,
};
