import { buildItems, choice, wrong, type Draft } from "./build";

const hints = (from: number, to: number) => [`What number multiplies ${from} to make ${to}?`, "Apply the same multiplier to the other quantity."];
// These numbers appear in no item, so an example never shows a key.
const example = "If a mix uses 11 parts green and 13 parts yellow, doubling the batch gives 22 parts green and 26 parts yellow.";
const smallerExample = "If a mix uses 22 parts green and 26 parts yellow, half a batch uses 11 parts green and 13 parts yellow.";

function mix(maker: string, unit: string, a: number, x: string, b: number, y: string, k: number): Draft {
  const c = a * k;
  return {
    family: `mix-${x.replace(/\s+/g, "-")}-${a}-${b}-${k}`, responseType: "whole_number", answer: String(b * k),
    prompt: `A ${maker} mixes ${a} ${unit} of ${x} with ${b} ${unit} of ${y}. If it uses ${c} ${unit} of ${x}, how many ${unit} of ${y} keep the same ratio?`,
    explanation: `${a} × ${k} = ${c}, so the ${y} is ${b} × ${k} = ${b * k} ${unit}.`,
    misconceptions: wrong(b * k, [[b + (c - a), "added-same-amount"], [b, "scaled-one-quantity"]]),
    hints: hints(a, c), alternateExample: example,
  };
}
function reduce(maker: string, unit: string, a: number, x: string, b: number, y: string, k: number): Draft {
  return {
    family: `down-${x.replace(/\s+/g, "-")}-${a}-${b}-${k}`, responseType: "whole_number", answer: String(a),
    prompt: `A ${maker} uses ${a * k} ${unit} of ${x} for every ${b * k} ${unit} of ${y}. To make a smaller batch with ${b} ${unit} of ${y}, how many ${unit} of ${x} keep the same ratio?`,
    explanation: `${b * k} ÷ ${k} = ${b}, so divide the ${x} by ${k} too: ${a * k} ÷ ${k} = ${a}.`,
    misconceptions: wrong(a, [[a * k - (b * k - b), "added-same-amount"], [a * k, "scaled-one-quantity"]]),
    hints: [`What do you divide ${b * k} by to get ${b}?`, "Divide the other quantity by the same number."], alternateExample: smallerExample,
  };
}
function equivalent(a: number, b: number, k: number, at: number): Draft {
  return {
    family: `eq-${a}-${b}-${k}`,
    ...choice(at, [{ label: `${a * k}:${b * k}` }, { label: `${a * k}:${b + a * k - a}`, code: "added-same-amount" }, { label: `${a * k}:${b}`, code: "scaled-one-quantity" }, { label: `${b * k}:${a * k}`, code: "reversed-order" }]),
    prompt: `Which ratio is equivalent to ${a}:${b}?`,
    explanation: `Multiplying both quantities by ${k} gives ${a * k}:${b * k}.`,
    hints: ["Equivalent ratios multiply both quantities by the same number.", `Test a choice. What multiplies ${a} to give its first number? Does the same number multiply ${b} to give its second number?`], alternateExample: example,
  };
}
function table(label: string, a: number, x: string, b: number, y: string, k: number): Draft {
  return {
    family: `table-${x}-${a}-${b}-${k}`, responseType: "whole_number", answer: String(b * k),
    prompt: `A ${label} table keeps one ratio. Row 1: ${a} ${x}, ${b} ${y}. Row 2: ${a * k} ${x}, ? ${y}. What is the missing number?`,
    explanation: `Row 2 is ${k} times row 1, so the missing number is ${b} × ${k} = ${b * k}.`,
    misconceptions: wrong(b * k, [[b + a * k - a, "added-same-amount"], [b, "scaled-one-quantity"]]),
    hints: hints(a, a * k), alternateExample: example,
  };
}

export const ratioScaleItems = buildItems("ratio-scale", 2, {
  practice: [
    mix("print shop", "scoops", 2, "blue ink", 5, "white ink", 3), mix("bakery", "cups", 3, "oats", 4, "raisins", 2), equivalent(2, 7, 3, 1),
    table("recipe", 4, "eggs", 6, "muffins", 3), reduce("florist", "handfuls", 2, "moss", 3, "gravel", 4), mix("garden center", "buckets", 5, "soil", 2, "sand", 4),
    equivalent(5, 3, 4, 2), table("practice", 3, "laps", 8, "minutes", 4),
  ],
  forms: {
    A: [mix("paint studio", "jars", 3, "red paint", 8, "white paint", 3), equivalent(4, 9, 2, 0), table("ticket", 2, "adults", 9, "children", 5), reduce("kitchen", "spoons", 4, "cocoa", 7, "sugar", 3), mix("juice stand", "liters", 4, "mango juice", 5, "soda water", 3)],
    B: [mix("candle maker", "blocks", 2, "beeswax", 7, "soy wax", 4), equivalent(3, 5, 3, 1), table("hiking", 5, "miles", 9, "stops", 3), reduce("clay studio", "scoops", 3, "red clay", 5, "gray clay", 4), mix("tea shop", "tins", 5, "mint", 6, "ginger", 3)],
    C: [mix("soap workshop", "cups", 4, "coconut oil", 9, "olive oil", 2), equivalent(7, 2, 4, 2), table("reading", 3, "chapters", 7, "days", 5), reduce("feed store", "sacks", 5, "corn", 8, "barley", 3), mix("smoothie bar", "cups", 2, "berries", 9, "yogurt", 4)],
  },
  retention: [mix("dye house", "flasks", 3, "green dye", 7, "water", 5), equivalent(5, 8, 3, 0), table("shipping", 4, "boxes", 7, "kilograms", 4)],
  placement: [
    [2, mix("concrete crew", "bags", 2, "cement", 3, "gravel", 4)], [2, table("seating", 3, "tables", 8, "chairs", 3)], [2, equivalent(3, 4, 5, 3)],
    [2, mix("snack stand", "scoops", 3, "peanuts", 5, "pretzels", 4)], [2, reduce("garden crew", "buckets", 2, "compost", 5, "mulch", 3)], [2, table("craft", 5, "beads", 2, "knots", 6)],
  ],
  public: [mix("lemonade stand", "cups", 2, "lemon juice", 7, "water", 3), equivalent(1, 6, 4, 3), table("music", 3, "songs", 10, "minutes", 3), reduce("paint class", "drops", 3, "black paint", 4, "white paint", 5), mix("trail mix maker", "cups", 4, "almonds", 3, "cherries", 3)],
});
