import { buildItems, choice, wrong, type Draft, type SkillPack } from "./build";
import { pickExample } from "./proportion-equation";

const decimal = (percent: number) => (percent / 100).toFixed(2);

/** One amount goes up or down by a percent. */
function newAmount(family: string, start: number, percent: number, up: boolean, prompt: string, show: (n: number) => string): Draft {
  const change = (start * percent) / 100;
  const answer = up ? start + change : start - change;
  return {
    family, prompt, responseType: "whole_number", answer: String(answer),
    explanation: `${percent}% of ${start} is ${decimal(percent)} × ${start} = ${change}. ${up ? "Add" : "Subtract"} the change: ${start} ${up ? "+" : "−"} ${change} = ${answer}. The answer is ${show(answer)}.`,
    misconceptions: wrong(answer, [
      [change, "stopped-at-change"], [up ? start + percent : start - percent, "percent-as-amount"], [up ? start - change : start + change, "wrong-direction"],
    ]),
    hints: [`Find ${percent}% of ${start} first.`, "That is only the change. Decide whether the new amount should be more or less than the starting amount."],
    alternateExample: pickExample(prompt, String(answer), up
      ? ["$20 raised by 5%: 5% of $20 is $1, and $20 + $1 = $21.", "$200 raised by 7%: 7% of $200 is $14, and $200 + $14 = $214."]
      : ["$20 reduced by 5%: 5% of $20 is $1, and $20 − $1 = $19.", "$200 reduced by 7%: 7% of $200 is $14, and $200 − $14 = $186."]),
  };
}
const dollars = (n: number) => `$${n}`;
const discount = (slug: string, item: string, price: number, percent: number) =>
  newAmount(`discount-${slug}`, price, percent, false, `The regular price of ${item} is $${price}. Today it is ${percent}% off. What is the sale price in dollars?`, dollars);
const tip = (slug: string, bill: string, amount: number, percent: number) =>
  newAmount(`tip-${slug}`, amount, percent, true, `${bill} costs $${amount}. The customer adds a ${percent}% tip. How many dollars does the customer pay in all?`, dollars);
const tax = (slug: string, item: string, price: number, percent: number) =>
  newAmount(`tax-${slug}`, price, percent, true, `The price of ${item} is $${price} before tax. The sales tax is ${percent}%. What is the total cost in dollars with tax?`, dollars);

function findPercent(slug: string, from: number, to: number, facts: string): Draft {
  const change = Math.abs(to - from);
  const answer = (change * 100) / from;
  const word = to > from ? "increase" : "decrease";
  const prompt = `${facts} What is the percent ${word}? Enter just the number, without the % sign.`;
  return {
    family: `find-percent-${slug}`, prompt, responseType: "whole_number", answer: String(answer),
    explanation: `The change is ${Math.max(from, to)} − ${Math.min(from, to)} = ${change}. Compare it with the starting amount: ${change} ÷ ${from} = ${decimal(answer)}, which is ${answer}%.`,
    misconceptions: wrong(answer, [
      [change, "change-as-percent"], [(change * 100) / to, "used-new-as-base"], [(to * 100) / from, "new-as-percent-of-start"],
    ]),
    hints: ["Find how much the amount changed.", `Which amount came first? Find what percent of ${from} the change is.`],
    alternateExample: pickExample(prompt, String(answer), to < from ? [
      "From 10 to 4 the change is 6. Compared with the starting 10, that is 6 ÷ 10 = 0.60, a 60% decrease.",
      "From 500 to 490 the change is 10. Compared with the starting 500, that is 10 ÷ 500 = 0.02, a 2% decrease.",
    ] : [
      "From 10 to 14 the change is 4. Compared with the starting 10, that is 4 ÷ 10 = 0.40, a 40% increase.",
      "From 300 to 303 the change is 3. Compared with the starting 300, that is 3 ÷ 300 = 0.01, a 1% increase.",
    ]),
  };
}

function multiplier(at: number, slug: string, price: number, percent: number, up: boolean, facts: string): Draft {
  const right = up ? 100 + percent : 100 - percent;
  return {
    family: `multiplier-${slug}`,
    prompt: `${facts} Which expression gives the new price in dollars?`,
    ...choice(at, [
      { label: `${price} × ${decimal(right)}` }, { label: `${price} × ${decimal(percent)}`, code: "stopped-at-change" },
      { label: `${price} ${up ? "+" : "−"} ${percent}`, code: "percent-as-amount" },
      { label: `${price} × ${decimal(up ? 100 - percent : 100 + percent)}`, code: "wrong-direction" },
    ]),
    explanation: `The starting price is 100%. After ${up ? "an increase" : "a decrease"} of ${percent}%, the new price is ${right}% of the starting price. ${right}% is ${decimal(right)}, so multiply by ${decimal(right)}.`,
    hints: ["Think of the starting price as 100%. What percent of it is the new price?", "Write that percent as a decimal. Multiplying by it gives the new price in one step."],
    alternateExample: up
      ? "A $25 price that goes up 8% becomes 108% of the old price, so the new price is 25 × 1.08 = $27."
      : "A $25 price that goes down 8% becomes 92% of the old price, so the new price is 25 × 0.92 = $23.",
  };
}

function upThenDown(at: number, slug: string, item: string, price: number, percent: number): Draft {
  const high = price + (price * percent) / 100;
  const end = high - (high * percent) / 100;
  return {
    family: `up-then-down-${slug}`,
    prompt: `${item} costs $${price}. The price goes up ${percent}%. Later, the new price goes down ${percent}%. How does the final price compare with $${price}?`,
    ...choice(at, [
      { label: `It is less, because ${percent}% of the raised price is more` },
      { label: "It is the same, because the two percents cancel out", code: "percents-cancel" },
      { label: `It is the same, because both changes are ${percent}% of $${price}`, code: "percents-cancel" },
      { label: "It is more, because the price went up first", code: "percents-cancel" },
    ]),
    explanation: `The price rises to $${high}. Then it falls by ${percent}% of $${high}, which is $${high - end}, to $${end}. The decrease is bigger than the $${high - price} increase, so the final price is less than $${price}.`,
    hints: ["Find the price after the increase.", "The decrease is a percent of which price: the first one or the raised one?"],
    alternateExample: "Start at $400. Up 25% is $500, because 25% of $400 is $100. A drop of 25% from $500 is $125, which takes the price to $375.",
  };
}

function finalPrice(slug: string, item: string, price: number, percent: number): Draft {
  const high = price + (price * percent) / 100;
  const answer = high - (high * percent) / 100;
  return {
    family: `final-price-${slug}`, responseType: "whole_number", answer: String(answer),
    prompt: `${item} costs $${price}. The price goes up ${percent}%. Later, the new price goes down ${percent}%. What is the final price in dollars?`,
    explanation: `${percent}% of $${price} is $${high - price}, so the price rises to $${high}. Then ${percent}% of $${high} is $${high - answer}, and $${high} − $${high - answer} = $${answer}. The two changes do not cancel because they are percents of different prices.`,
    misconceptions: wrong(answer, [[price, "percents-cancel"], [high, "stopped-at-first-change"], [high - percent, "percent-as-amount"], [high + (high * percent) / 100, "wrong-direction"]]),
    hints: ["Work in order. Find the price after the increase.", "The decrease is a percent of the raised price, not of the first price."],
    alternateExample: "Start at $400. Up 25% is $500, because 25% of $400 is $100. A drop of 25% from $500 is $125, which takes the price to $375.",
  };
}

function compareDeals(at: number, slug: string, item: string, price: number, percent: number, off: number): Draft {
  const saved = (price * percent) / 100;
  const deals = [`${percent}% off`, `$${off} off`];
  const [best, other] = saved > off ? deals : [deals[1], deals[0]];
  const code = "compared-percent-with-dollars";
  return {
    family: `compare-deals-${slug}`,
    prompt: `The price of ${item} is $${price}. One coupon takes ${percent}% off. Another takes $${off} off. You can use only one. Which gives the lower price?`,
    ...choice(at, [
      { label: best }, { label: other, code }, { label: "Both give the same price", code }, { label: "There is not enough information to tell", code },
    ]),
    explanation: `${percent}% of $${price} is $${saved}. Taking off $${Math.max(saved, off)} is better than taking off $${Math.min(saved, off)}, so the coupon for ${best} gives the lower price.`,
    hints: ["You cannot compare a percent with dollars until both are in dollars.", `Find how many dollars ${percent}% of $${price} is.`],
    alternateExample: "On a $10 toy, a coupon for 50% takes off $5. A coupon for $7 takes off more, even though 7 is less than 50.",
  };
}

const wrongBase: Draft = {
  family: "wrong-base-fans",
  prompt: "A team had 20 fans at its first game and 25 at its second. Ana says, \"The increase is 5 fans, and 5 ÷ 25 = 0.20, so that is a 20% increase.\" What should Ana change?",
  ...choice(3, [
    { label: "She should divide 5 by 20, the starting number" },
    { label: "Nothing, because a 20% increase is correct", code: "used-new-as-base" },
    { label: "She should divide 25 by 20 and call that the increase", code: "new-as-percent-of-start" },
    { label: "She should say 5%, because the increase is 5 fans", code: "change-as-percent" },
  ]),
  explanation: "A percent increase compares the change with the starting amount. 5 ÷ 20 = 0.25, so the increase is 25%. Check: 25% of 20 is 5, and 20 + 5 = 25.",
  hints: ["Check Ana's answer: what is 20% of the number of fans at the first game?", "Percent change always compares the change with the amount you started with. Look at which amount Ana used."],
  alternateExample: "From 50 to 80 the change is 30. Compare 30 with 50, where it started: 30 ÷ 50 = 0.60, a 60% increase.",
};

function discountThenTax(slug: string, item: string, price: number, percent: number, rate: number): Draft {
  const sale = price - (price * percent) / 100;
  const answer = sale + (sale * rate) / 100;
  return {
    family: `discount-tax-${slug}`, responseType: "whole_number", answer: String(answer),
    prompt: `The regular price of ${item} is $${price}. It is ${percent}% off, and then ${rate}% sales tax is added to the sale price. What is the final cost in dollars?`,
    explanation: `${percent}% of $${price} is $${price - sale}, so the sale price is $${sale}. ${rate}% of $${sale} is $${answer - sale}, and $${sale} + $${answer - sale} = $${answer}.`,
    misconceptions: wrong(answer, [
      [sale, "stopped-at-first-change"], [price - (price * (percent - rate)) / 100, "percents-cancel"], [sale + rate, "percent-as-amount"], [sale - (sale * rate) / 100, "wrong-direction"],
    ]),
    hints: ["Work in order. Find the sale price first.", "The tax is a percent of the sale price, not of the regular price."],
    alternateExample: "A $200 desk is 50% off, so it costs $100. Then 6% tax on $100 is $6, and the final cost is $106.",
  };
}

const items = buildItems("percent-change", 4, {
  practice: [
    discount("jacket", "a jacket", 40, 15), tax("game", "a board game", 50, 8),
    findPercent("chess", 40, 50, "A chess club grew from 40 members to 50 members."),
    findPercent("speaker", 75, 60, "The price of a speaker dropped from $75 to $60."),
    multiplier(1, "coat", 80, 30, false, "A coat costs $80. Its price goes down 30%."),
    wrongBase, upThenDown(0, "ticket", "A concert ticket", 50, 20), discountThenTax("tent", "a tent", 80, 25, 10),
  ],
  forms: {
    A: [
      discount("backpack", "a backpack", 60, 35), tip("haircut", "A haircut", 35, 20),
      findPercent("frogs", 60, 45, "A pond had 60 frogs in spring and 45 frogs in fall."),
      multiplier(2, "pass", 60, 10, true, "A monthly bus pass costs $60. Its price goes up 10%."),
      finalPrice("phone", "A phone", 300, 10),
    ],
    B: [
      discount("lamp", "a desk lamp", 80, 35), tip("dinner", "A restaurant meal", 55, 20),
      findPercent("paper", 50, 35, "A class used 50 sheets of paper last week and 35 sheets this week."),
      multiplier(0, "lessons", 70, 20, true, "A month of swim lessons costs $70. The price goes up 20%."),
      finalPrice("chair", "An office chair", 150, 20),
    ],
    C: [
      discount("skates", "a pair of skates", 60, 45), tip("taxi", "A taxi ride", 45, 20),
      findPercent("umbrellas", 80, 52, "A shop sold 80 umbrellas in April and 52 umbrellas in May."),
      multiplier(3, "museum", 90, 30, true, "A family museum pass costs $90. Its price goes up 30%."),
      finalPrice("jacket", "A winter jacket", 200, 30),
    ],
  },
  retention: [
    newAmount("quantity-ducks", 250, 12, false, "A lake had 250 ducks in summer. In winter there were 12% fewer. How many ducks were there in winter?", (n) => `${n} ducks`),
    findPercent("puppy", 25, 32, "A puppy's weight went from 25 pounds to 32 pounds."),
    multiplier(2, "scooter", 120, 40, false, "A scooter costs $120. Its price goes down 40%."),
  ],
  placement: [
    [3, discount("sweater", "a sweater", 50, 20)],
    [3, tip("pizza", "A pizza order", 30, 20)],
    [4, findPercent("points", 20, 27, "A team scored 20 points in its first game and 27 points in its second game.")],
    [4, newAmount("quantity-students", 150, 8, true, "A school had 150 students last year. This year it has 8% more. How many students does it have this year?", (n) => `${n} students`)],
    [4, multiplier(1, "play", 40, 5, true, "A ticket to a play costs $40. Its price goes up 5%.")],
    [4, compareDeals(2, "shoes", "a pair of shoes", 60, 20, 15)],
  ],
  public: [
    discount("keyboard", "a keyboard", 90, 30), tax("boots", "a pair of boots", 75, 8),
    findPercent("tomatoes", 50, 62, "A school garden grew 50 tomatoes last year and 62 tomatoes this year."),
    compareDeals(0, "bike", "a bike", 150, 20, 25), upThenDown(1, "table", "A table", 80, 50),
  ],
});

export const percentChangePack: SkillPack = {
  shortName: "percent increase and decrease",
  miniLesson: "Draw a bar for 100% of a price. Mark a discount by shading part of it, then draw a second bar for the sale price and add tax to that one. Ask each time which bar the percent belongs to.",
  skill: {
    id: "percent-change", order: 25, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.3", prerequisites: ["percent-of", "constant-proportionality"],
    title: "Find a percent increase or decrease",
    objective: "Find a new amount after a percent increase or decrease, including discounts, tips and tax, and find the percent change between two amounts.",
    lesson: {
      intro: "Sales, tips and tax all change an amount by a percent of what you started with. The starting amount is always 100%.",
      workedExample: {
        problem: "A $150 desk goes on sale for $90. What is the percent decrease?",
        steps: ["Find the change: 150 − 90 = 60 dollars.", "Compare the change with the starting price: 60 ÷ 150 = 0.40.", "Write the decimal as a percent: 0.40 = 40%.", "Check: 40% of 150 is 60, and 150 − 60 = 90."],
        answer: "40% decrease",
      },
      keyIdea: "The percent is always a percent of the starting amount. Find the change, then add it for an increase or subtract it for a decrease.",
    },
  },
  misconceptionLabels: {
    "stopped-at-change": "Found the amount of change but not the new amount",
    "stopped-at-first-change": "Made the first change but not the second",
    "percent-as-amount": "Added or subtracted the percent number itself",
    "wrong-direction": "Increased when the amount should decrease, or the reverse",
    "change-as-percent": "Gave the amount of change as the percent",
    "used-new-as-base": "Compared the change with the new amount instead of the starting amount",
    "new-as-percent-of-start": "Gave the new amount as a percent of the starting amount instead of the change",
    "percents-cancel": "Combined percents of different amounts as if they were percents of the same amount",
    "compared-percent-with-dollars": "Compared a percent with a dollar amount without changing the percent to dollars",
  },
  items,
};
