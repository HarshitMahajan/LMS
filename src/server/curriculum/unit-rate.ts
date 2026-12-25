import { buildItems, choice, gcd, wrong, type Draft } from "./build";

const example = "If 10 identical tickets cost $130, one ticket costs 130 ÷ 10 = 13 dollars.";

function price(n: number, items: string, each: number): Draft {
  const cost = n * each;
  return {
    family: `price-${items.replace(/\s+/g, "-")}-${n}-${each}`, responseType: "whole_number", answer: String(each),
    prompt: `${n} ${items} cost $${cost} in total. Each costs the same. What is the price in dollars for one?`,
    explanation: `$${cost} ÷ ${n} = $${each} for one.`,
    misconceptions: wrong(each, [[cost - n, "subtracted-instead"], [cost * n, "multiplied-instead"]]),
    hints: ["A unit rate tells the amount for exactly one.", `Share the $${cost} equally among ${n}.`], alternateExample: example,
  };
}
function speed(who: string, distance: string, per: string, time: number, rate: number): Draft {
  const d = time * rate;
  return {
    family: `speed-${who.replace(/\s+/g, "-")}-${time}-${rate}`, responseType: "whole_number", answer: String(rate),
    prompt: `A ${who} covers ${d} ${distance} in ${time} ${per}s at a steady pace. How many ${distance} is that per ${per}?`,
    explanation: `${d} ÷ ${time} = ${rate} ${distance} per ${per}.`,
    misconceptions: wrong(rate, [[d - time, "subtracted-instead"], [d * time, "multiplied-instead"]]),
    hints: [`You want the distance for 1 ${per}.`, `Divide the ${distance} by the number of ${per}s.`], alternateExample: "A cart that rolls 110 meters in 10 seconds rolls 11 meters per second.",
  };
}
function fractional(amount: number, unit: string, stuff: string, n: number, per: string): Draft {
  const g = gcd(amount, n);
  return {
    family: `frac-${stuff.replace(/\s+/g, "-")}-${amount}-${n}`, responseType: "fraction", answer: `${amount / g}/${n / g}`,
    prompt: `${amount} ${unit} of ${stuff} are shared equally to make ${n} ${per}s. How many ${unit} is that per ${per}? Write a fraction.`,
    explanation: `${amount} ÷ ${n} = ${amount}/${n} ${unit} per ${per}.`,
    misconceptions: wrong(amount / n, [[`${n}/${amount}`, "inverted-rate"]]),
    hints: [`You want the amount for 1 ${per}.`, `Picture ${amount} ${unit} shared equally ${n} ways. Which division shows that? Write it as a fraction.`], alternateExample: "6 liters shared among 11 jugs is 6/11 liter per jug.",
  };
}
function atRate(machine: string, things: string, time: number, rate: number, later: number): Draft {
  return {
    family: `rate-${machine.replace(/\s+/g, "-")}-${time}-${rate}-${later}`, responseType: "whole_number", answer: String(rate * later),
    prompt: `A ${machine} gets through ${time * rate} ${things} in ${time} minutes. At the same rate, how many ${things} does it get through in ${later} minutes?`,
    explanation: `The unit rate is ${time * rate} ÷ ${time} = ${rate} per minute, so ${later} minutes gives ${rate} × ${later} = ${rate * later}.`,
    misconceptions: wrong(rate * later, [[time * rate + (later - time), "added-same-amount"], [rate, "stopped-at-unit-rate"]]),
    hints: ["First find how many it gets through in 1 minute.", "Then multiply that rate by the new number of minutes."], alternateExample: "A press that stamps 12 cards in 3 minutes stamps 4 per minute, so 20 cards in 5 minutes.",
  };
}
function better(item: string, n1: number, each1: number, n2: number, each2: number, at: number): Draft {
  const first = `${n1} for $${n1 * each1}`;
  const second = `${n2} for $${n2 * each2}`;
  const [low, high] = each1 < each2 ? [first, second] : [second, first];
  // The dearer offer tempts either by its smaller total or, when its total is larger, by its larger count.
  const lure = Math.max(each1, each2) * (each1 < each2 ? n2 : n1) < Math.min(each1, each2) * (each1 < each2 ? n1 : n2) ? "compared-totals" : "compared-one-quantity";
  return {
    family: `better-${item.replace(/\s+/g, "-")}-${n1}-${n2}`,
    ...choice(at, [{ label: low }, { label: high, code: lure }, { label: "Both cost the same for one" }]),
    prompt: `A store sells ${item} two ways: ${first} or ${second}. Which has the lower price for one?`,
    explanation: `${first} is $${each1} each and ${second} is $${each2} each, so ${low} is lower.`,
    hints: ["Find the price of one for each offer.", "Divide each total price by how many you get."], alternateExample: example,
  };
}

export const unitRateItems = buildItems("unit-rate", 3, {
  practice: [
    price(6, "notebooks", 3), speed("cyclist", "miles", "hour", 3, 12), fractional(3, "cups", "rice", 4, "serving"), atRate("label machine", "bottles", 4, 15, 7),
    better("glue sticks", 4, 2, 6, 3, 0), price(8, "bus passes", 5), speed("delivery drone", "blocks", "minute", 6, 7), fractional(5, "meters", "ribbon", 8, "bow"),
  ],
  forms: {
    A: [price(7, "paint brushes", 4), speed("ferry", "miles", "hour", 4, 14), fractional(5, "liters", "juice", 6, "bottle"), atRate("juicer", "cups", 3, 8, 10), better("batteries", 5, 3, 8, 2, 1)],
    B: [price(9, "lab goggles", 6), speed("freight train", "miles", "hour", 5, 46), fractional(7, "pounds", "clay", 10, "figure"), atRate("copier", "pages", 6, 35, 4), better("folders", 3, 4, 5, 5, 2)],
    C: [price(12, "seed packets", 2), speed("kayak", "kilometers", "hour", 6, 5), fractional(4, "cups", "flour", 9, "biscuit"), atRate("bottling line", "jars", 8, 25, 3), better("markers", 10, 1, 4, 2, 0)],
  },
  retention: [price(11, "museum tickets", 7), fractional(2, "gallons", "paint", 5, "panel"), atRate("sorter", "envelopes", 5, 18, 9)],
  placement: [
    [3, price(5, "water bottles", 4)], [3, speed("hiker", "miles", "hour", 4, 3)], [3, atRate("pump", "buckets", 3, 6, 8)],
    [3, fractional(2, "cups", "beans", 3, "bowl")], [3, better("apples", 8, 1, 3, 2, 1)], [3, price(4, "soccer balls", 9)],
  ],
  public: [price(9, "sketch pads", 8), speed("skater", "meters", "second", 8, 6), fractional(3, "liters", "soup", 8, "cup"), atRate("soda fountain", "pitchers", 2, 4, 9), better("pencils", 12, 1, 5, 2, 2)],
});
