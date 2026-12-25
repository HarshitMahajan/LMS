import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";

/** Sentences are functions of the numbers, so the prompt and the key always use the same values. */
type Say = (a: number, b: number) => string;

function meaning(at: number, p: number, place: string, plural: string, singular: string, trait: string): Draft {
  return {
    family: `meaning-${plural}-${p}`,
    ...choice(at, [
      { label: `${p} of every 100 ${plural} are ${trait}` },
      { label: `Exactly ${p} ${plural} are ${trait}`, code: "percent-as-count" },
      { label: `${p} ${plural} are ${trait} for every 100 that are not`, code: "part-whole-mixup" },
      { label: `1 of every ${p} ${plural} is ${trait}`, code: "percent-as-divisor" },
    ]),
    prompt: `${place}, ${p}% of the ${plural} are ${trait}. Which sentence says the same thing?`,
    explanation: `Percent means for every 100. The 100 counts every ${singular}, so ${p}% is ${p} of every 100 ${plural}.`,
    hints: ["The word percent means for every 100.", `Does the 100 count every ${singular}, or only the ones that are not ${trait}?`],
    alternateExample: "If 7% of the pages in a book have a picture, then 7 of every 100 pages have a picture.",
  };
}
/** p is a multiple of 5, so 10% pieces and half pieces are enough to reach the answer. */
function percentOf(context: string, w: number, p: number, say: Say): Draft {
  const part = (w * p) / 100;
  return {
    family: `percent-of-${context}-${w}-${p}`, responseType: "whole_number", answer: String(part), prompt: say(w, p),
    explanation: `${p}% is ${p} for every 100, so multiply: ${p}/100 × ${w} = ${part}.`,
    misconceptions: wrong(part, [[p, "percent-as-count"], [w - p, "percent-as-count"], [w - part, "wrong-part"], [w / p, "percent-as-divisor"], [w * p, "forgot-per-100"]]),
    hints: [
      `${p}% means ${p} for every 100. The whole here is ${w}.`,
      `Find 10% first by dividing ${w} by 10.`,
      p % 10 ? `Now build ${p}% from 10% pieces and half of one 10% piece.` : `Now build ${p}% from 10% pieces.`,
    ],
    alternateExample: "To find 15% of 40, take 10%, which is 4, and half of that, which is 2. Together, 15% of 40 is 6.",
  };
}
function remaining(context: string, w: number, p: number, say: Say): Draft {
  const part = (w * p) / 100;
  return {
    family: `remaining-${context}-${w}-${p}`, responseType: "whole_number", answer: String(w - part), prompt: say(w, p),
    explanation: `${p}% of ${w} is ${part}. That leaves ${w} − ${part} = ${w - part}. You can also find ${100 - p}% of ${w}.`,
    misconceptions: wrong(w - part, [[part, "wrong-part"], [w - p, "percent-as-count"], [100 - p, "percent-as-count"]]),
    hints: ["Read the last sentence again. Which part of the group is it asking about?", `The whole is 100%. If ${p}% is one part, what percent is the other part?`, `Find 10% of ${w}, then build the percent you need.`],
    alternateExample: "If 20% of 50 lights are off, then 80% are on. 80% of 50 is 40 lights.",
  };
}
/** p is a multiple of 10. */
function whole(context: string, part: number, p: number, say: Say): Draft {
  const all = (part * 100) / p;
  const ten = all / 10;
  return {
    family: `whole-${context}-${part}-${p}`, responseType: "whole_number", answer: String(all), prompt: say(part, p),
    explanation: `${p}% is ${part}, so 10% is ${part} ÷ ${p / 10} = ${ten}. The whole is 100%, so it is ${ten} × 10 = ${all}.`,
    misconceptions: wrong(all, [[(part * p) / 100, "percent-of-part"], [part + p, "percent-as-count"], [part + 100 - p, "added-same-amount"], [all - part, "wrong-part"], [100, "assumed-whole-is-100"], [part * p, "forgot-per-100"]]),
    hints: [`Is ${part} the whole group or a part of it?`, `${p}% is ${p / 10} pieces of 10%. Divide ${part} by ${p / 10} to find one piece.`, "The whole is 100%. How many pieces of 10% make 100%?"],
    alternateExample: "If 6 is 20% of a number, then 10% of the number is 3, and the number is 3 × 10 = 30.",
  };
}
function outOf(context: string, a: number, b: number, say: Say): Draft {
  const k = 100 / b;
  return {
    family: `out-of-${context}-${a}-${b}`, responseType: "whole_number", answer: String(a * k),
    prompt: `${say(a, b)} Type the number without the % sign.`,
    explanation: `${b} × ${k} = 100 and ${a} × ${k} = ${a * k}, so the rate is ${a * k} for every 100, or ${a * k}%.`,
    misconceptions: wrong(a * k, [[a, "count-as-percent"], [a + 100 - b, "added-same-amount"], [(b - a) * k, "wrong-part"]]),
    hints: ["A percent is a rate for every 100.", `What number multiplies ${b} to make 100?`, `Multiply ${a} by the same number.`],
    alternateExample: "If 3 of every 10 cars are red, then 30 of every 100 cars are red. That is 30%.",
  };
}
/** Given 10% of a quantity, find p%. p is a multiple of 10. */
function benchmark(context: string, ten: number, p: number, say: Say): Draft {
  const answer = (ten * p) / 10;
  return {
    family: `benchmark-${context}-${ten}-${p}`, responseType: "whole_number", answer: String(answer), prompt: say(ten, p),
    explanation: `${p}% is ${p / 10} pieces of 10%. Each piece is ${ten}, so the amount is ${p / 10} × ${ten} = ${answer}.`,
    misconceptions: wrong(answer, [[ten + p - 10, "added-same-amount"], [ten, "scaled-one-quantity"], [ten * p, "forgot-per-100"], [p, "percent-as-count"]]),
    hints: [`How many pieces of 10% fit in ${p}%?`, `Each piece of 10% is worth ${ten}. Use that many pieces.`],
    alternateExample: "If 10% of a number is 5, then 30% is three pieces of 5, which is 15.",
  };
}
function sameRate(at: number, p: number, small: string, a: number, large: string, b: number, group: string, trait: string, counted: string): Draft {
  return {
    family: `same-rate-${group}-${a}-${b}-${p}`,
    ...choice(at, [
      { label: `${large}, because ${p}% of a larger group is a larger number` },
      { label: `They have the same number, because both are ${p}%`, code: "same-percent-same-amount" },
      { label: `${small}, because ${p} is a bigger part of ${a} than of ${b}`, code: "percent-as-count" },
      { label: `You cannot tell without counting the ${counted}`, code: "percent-needs-count" },
    ]),
    prompt: `${small} has ${a} ${group} and ${large} has ${b} ${group}. At each one, ${p}% of the ${group} ${trait}. Which has more ${counted}?`,
    explanation: `${p}% of ${a} is ${(a * p) / 100}, and ${p}% of ${b} is ${(b * p) / 100}. ${large} has more ${counted}.`,
    hints: [`Think of ${p} for every 100. How many hundreds are in each group?`, `Find ${p}% of each group and compare the two results.`],
    alternateExample: "10% of 50 is 5, but 10% of 90 is 9. The percent is the same and the amounts are different.",
  };
}
/** The size hint assumes p is a little below 50. */
function expression(at: number, w: number, p: number, say: Say): Draft {
  return {
    family: `expression-${w}-${p}`,
    ...choice(at, [
      { label: `${p}/100 × ${w}` }, { label: `${w}/${p} × 100`, code: "percent-as-divisor" },
      { label: `${w} − ${p}`, code: "percent-as-count" }, { label: `${p} × ${w}`, code: "forgot-per-100" },
    ]),
    prompt: say(w, p),
    explanation: `${p}% means ${p} for every 100, or ${p}/100 of the whole. That is ${p}/100 × ${w} = ${(w * p) / 100}.`,
    hints: [`Write ${p}% as a rate for every 100.`, `The amount should be a little less than half of ${w}. Which calculations give far too much or far too little?`],
    alternateExample: "To find 25% of 40, write 25% as 25/100 and multiply by 40 to get 10.",
  };
}
/** p divides w, so dividing by p gives a tempting whole number. When the student is right, p is a multiple of 10. */
function divideError(at: number, isRight: boolean, name: string, w: number, p: number): Draft {
  const right = (w * p) / 100;
  const of = `${p}% of ${w} is`;
  return {
    family: `divide-error-${w}-${p}`,
    ...choice(at, [
      { label: `${isRight ? "Yes" : "No"}. ${of} ${p}/100 × ${w} = ${right}.` }, { label: `${isRight ? "No" : "Yes"}. ${of} ${w} ÷ ${p} = ${w / p}.`, code: "percent-as-divisor" },
      { label: `No. ${of} ${w} − ${p} = ${w - p}.`, code: "percent-as-count" }, { label: `No. ${of} ${p} × ${w} = ${p * w}.`, code: "forgot-per-100" },
    ]),
    prompt: `${name} says ${p}% of ${w} is ${isRight ? `${right}, because 10% of ${w} is ${w / 10} and ${p / 10} × ${w / 10} = ${right}` : `${w / p}, because ${w} ÷ ${p} = ${w / p}`}. Is ${name} right?`,
    explanation: `${p}% means ${p} for every 100, not one part out of ${p}.${isRight ? ` ${name} built it from pieces of 10%, which gives the same result.` : ""} So ${of} ${p}/100 × ${w} = ${right}.`,
    hints: [`Find 10% of ${w} by dividing by 10.`, `${p}% must be more than 10%. Does ${name}'s answer fit?`],
    alternateExample: "5% of 200 is not 200 ÷ 5. It is 5 for each of the 2 hundreds, which is 10.",
  };
}
function wholeError(at: number, name: string, part: number, p: number, group: string, members: string, trait: string): Draft {
  const all = (part * 100) / p;
  const ofPart = (part * p) / 100;
  return {
    family: `whole-error-${group}-${part}-${p}`,
    ...choice(at, [
      { label: `No. The ${group} has ${all} ${members}, because ${p}% of ${all} is ${part}.` },
      { label: `Yes. The ${group} has ${ofPart} ${members}, because ${p}% of ${part} is ${ofPart}.`, code: "percent-of-part" },
      { label: `No. The ${group} has ${part + p} ${members}, because ${part} + ${p} = ${part + p}.`, code: "percent-as-count" },
      { label: `No. The ${group} has ${part * p} ${members}, because ${part} × ${p} = ${part * p}.`, code: "forgot-per-100" },
    ]),
    prompt: `In a ${group}, ${part} ${members} ${trait}. That is ${p}% of the ${group}. ${name} finds ${p}% of ${part} and says the ${group} has ${ofPart} ${members} in all. Is ${name} right?`,
    explanation: `The ${part} ${members} are only a part, so the whole ${group} must be larger than ${part}. ${p}% of ${all} is ${part}, so there are ${all} ${members}.`,
    hints: [`Can the whole ${group} have fewer than ${part} ${members}?`, `If ${p}% is ${part} ${members}, how many ${members} are in each 10%?`],
    alternateExample: "If 8 players are 40% of a team, each 10% is 2 players, so the team has 20 players.",
  };
}

export const percentOfPack: SkillPack = {
  skill: {
    id: "percent-of", order: 19, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.3c", prerequisites: ["ratio-scale"],
    title: "Work with percents as rates per 100",
    objective: "Read a percent as a rate per 100, find a percent of a quantity, and find the whole from a part and its percent.",
    lesson: {
      intro: "Percent means for every 100. If 30% of the seats in a hall are taken, that is 30 of every 100 seats. A hall with 200 seats has 60 taken, and a hall with 50 seats has 15 taken.",
      workedExample: {
        problem: "A choir has 70 singers, and 30% of them are new. How many singers are new? Then work backward from the part to the whole.",
        steps: [
          "30% means 30 for every 100, so it is 3 pieces of 10%.", "10% of 70 is 70 ÷ 10 = 7 singers.", "30% is 3 × 7 = 21 singers.",
          "To work backward, start with 21 as 30%. Then 10% is 21 ÷ 3 = 7, and the whole is 10 × 7 = 70 singers.",
        ],
        answer: "21 new singers",
      },
      keyIdea: "A percent is a rate for every 100. Before you calculate, decide whether you know the whole or only a part.",
    },
  },
  shortName: "percents",
  miniLesson: "Draw a bar split into ten equal pieces and label the ends 0% and 100%. Put 80 at the end and find 30%. Then erase the 80, write 12 at the 30% mark, and ask students to find the new whole.",
  misconceptionLabels: {
    "percent-as-count": "Used the percent as a number of things",
    "percent-as-divisor": "Divided by the percent",
    "forgot-per-100": "Multiplied by the percent without dividing by 100",
    "percent-of-part": "Took the percent of the part instead of finding the whole",
    "assumed-whole-is-100": "Assumed the whole is always 100",
    "count-as-percent": "Read a count as a percent without changing it to a rate per 100",
    "same-percent-same-amount": "Thought equal percents always give equal amounts",
    "percent-needs-count": "Did not use the percent to find the amount",
  },
  items: buildItems("percent-of", 3, {
    practice: [
      meaning(0, 24, "At a bike shop", "helmets", "helmet", "blue"),
      percentOf("chess", 140, 25, (w, p) => `A chess tournament has ${w} players. ${p}% of the players are in grade 6. How many players are in grade 6?`),
      benchmark("trail", 3, 70, (t, p) => `Dana is hiking a long trail. 10% of the trail is ${t} miles. How many miles is ${p}% of the trail?`),
      outOf("tiles", 7, 20, (a, b) => `In a floor pattern, ${a} of every ${b} tiles are gray. What percent of the tiles are gray?`),
      whole("bus", 27, 30, (a, p) => `${a} students in a school club ride the bus. They are ${p}% of the club. How many students are in the club?`),
      sameRate(1, 40, "North School", 200, "South School", 300, "students", "ride the bus", "bus riders"),
      remaining("parking", 120, 35, (w, p) => `A parking lot has ${w} spaces, and ${p}% of them are taken. How many spaces are empty?`),
      wholeError(2, "Theo", 30, 20, "band", "students", "play the trumpet"),
    ],
    forms: {
      A: [
        meaning(3, 36, "At a garden center", "plants", "plant", "on sale"),
        percentOf("theater", 240, 35, (w, p) => `A theater has ${w} seats. On Friday, ${p}% of the seats are filled. How many seats are filled?`),
        whole("puzzle", 18, 30, (a, p) => `Rey has placed ${a} pieces of a puzzle. That is ${p}% of the pieces. How many pieces does the whole puzzle have?`),
        outOf("pens", 9, 25, (a, b) => `In a supply box, ${a} of every ${b} pens are red. What percent of the pens are red?`),
        divideError(1, false, "Noor", 60, 15),
      ],
      B: [
        meaning(0, 42, "At a library", "books", "book", "checked out"),
        percentOf("orchard", 160, 45, (w, p) => `An orchard has ${w} trees. ${p}% of the trees are apple trees. How many apple trees are there?`),
        whole("trip", 28, 40, (a, p) => `Kai has saved $${a} for a trip. That is ${p}% of the cost. How many dollars does the trip cost?`),
        outOf("shirts", 13, 20, (a, b) => `At a school store, ${a} of every ${b} shirts sold are green. What percent of the shirts sold are green?`),
        divideError(2, true, "Eli", 80, 20),
      ],
      C: [
        meaning(1, 28, "In a parking garage", "cars", "car", "electric"),
        percentOf("farm", 180, 55, (w, p) => `A farm stand has ${w} pumpkins. ${p}% of the pumpkins are sold by noon. How many pumpkins are sold by noon?`),
        whole("reading", 48, 60, (a, p) => `Tia has read ${a} pages of a book. That is ${p}% of the pages. How many pages does the whole book have?`),
        outOf("stickers", 17, 25, (a, b) => `In a sticker set, ${a} of every ${b} stickers show animals. What percent of the stickers show animals?`),
        divideError(3, false, "Ines", 90, 30),
      ],
    },
    retention: [
      percentOf("camp", 120, 65, (w, p) => `A summer camp has ${w} campers. ${p}% of the campers sign up for swimming. How many campers sign up for swimming?`),
      whole("tank", 32, 80, (a, p) => `A water tank has ${a} gallons in it right now. It is ${p}% full. How many gallons does it hold when it is completely full?`),
      outOf("shells", 11, 25, (a, b) => `In a shell collection, ${a} of every ${b} shells are white. What percent of the shells are white?`),
    ],
    placement: [
      [2, meaning(2, 18, "In a photo show", "photos", "photo", "black and white")],
      [2, outOf("beads", 7, 10, (a, b) => `In a necklace, ${a} of every ${b} beads are glass. What percent of the beads are glass?`)],
      [3, percentOf("museum", 90, 30, (w, p) => `A museum tour has ${w} visitors. ${p}% of the visitors are children. How many visitors are children?`)],
      [3, whole("race", 16, 20, (a, p) => `${a} runners in a race wear a hat. They are ${p}% of the runners. How many runners are in the race?`)],
      [3, divideError(0, true, "Sam", 40, 20)],
      [4, remaining("cans", 260, 15, (w, p) => `A class collects ${w} cans for a food drive. ${p}% of the cans are soup. How many cans are not soup?`)],
    ],
    public: [
      meaning(3, 16, "At an animal shelter", "dogs", "dog", "brown"),
      percentOf("cookies", 80, 45, (w, p) => `A bakery makes ${w} cookies, and ${p}% of them have nuts. How many cookies have nuts?`),
      outOf("songs", 16, 25, (a, b) => `On a playlist, ${a} of every ${b} songs are shorter than four minutes. What percent of the songs are shorter than four minutes?`),
      whole("garden", 42, 70, (a, p) => `Mr. Diaz has watered ${a} plants. That is ${p}% of his plants. How many plants does he have?`),
      expression(1, 60, 45, (w, p) => `A cook opens a bag with ${w} ounces of rice and uses ${p}% of the rice. Which calculation gives the number of ounces used?`),
    ],
  }),
};
