import { buildItems, choice, wrong, type Draft } from "./build";

const hints = (first: string, second: string) => [
  "The order of the words matters. In the last sentence, which kind is named first?",
  `Write the number of ${first} before the number of ${second}.`,
];
// Numbers this large appear in no item, so an example never shows a key.
const example = "With 20 cats and 31 dogs, the ratio of dogs to cats is 31 to 20, or 31/20.";
const wholeExample = "With 20 cats and 31 dogs, there are 51 pets. The ratio of cats to all the pets is 20 to 51, or 20/51.";

function order(holder: string, a: number, x: string, b: number, y: string, at: number): Draft {
  return {
    family: `order-${x}-${y}-${a}-${b}`,
    ...choice(at, [{ label: `${b}:${a}` }, { label: `${a}:${b}`, code: "reversed-order" }, { label: `${b}:${a + b}`, code: "part-whole-mixup" }]),
    prompt: `A ${holder} has ${a} ${x} and ${b} ${y}. Which ratio compares ${y} to ${x}?`,
    explanation: `The ${y} come first, so the ratio is ${b}:${a}.`,
    hints: hints(y, x), alternateExample: example,
  };
}
function partToPart(holder: string, a: number, x: string, b: number, y: string): Draft {
  return {
    family: `ptp-${x}-${y}-${a}-${b}`, responseType: "fraction", answer: `${a}/${b}`,
    prompt: `A ${holder} has ${a} ${x} and ${b} ${y}. Write the ratio of ${x} to ${y} as a fraction.`,
    explanation: `${x} to ${y} is ${a} to ${b}, written ${a}/${b}.`,
    misconceptions: wrong(a / b, [[`${b}/${a}`, "reversed-order"], [`${a}/${a + b}`, "part-whole-mixup"]]),
    hints: hints(x, y), alternateExample: example,
  };
}
function partToWhole(holder: string, a: number, x: string, b: number, y: string): Draft {
  return {
    family: `ptw-${x}-${y}-${a}-${b}`, responseType: "fraction", answer: `${a}/${a + b}`,
    prompt: `A ${holder} has ${a} ${x} and ${b} ${y}, and nothing else. Write the ratio of ${x} to all the items as a fraction.`,
    explanation: `There are ${a} + ${b} = ${a + b} items, so the ratio is ${a}/${a + b}.`,
    misconceptions: wrong(a / (a + b), [[`${a}/${b}`, "part-whole-mixup"], [`${b}/${a + b}`, "wrong-part"], [`${a + b}/${a}`, "reversed-order"]]),
    hints: ["First find how many items there are altogether.", `Compare the number of ${x} with that total.`], alternateExample: wholeExample,
  };
}
function total(holder: string, a: number, x: string, b: number, y: string): Draft {
  return {
    family: `total-${x}-${y}-${a}-${b}`, responseType: "whole_number", answer: String(a + b),
    prompt: `A ${holder} has ${a} ${x} and ${b} ${y}, and nothing else. In the ratio of ${y} to all the items, ${b} to ?, what is the missing number?`,
    explanation: `All the items together number ${a} + ${b} = ${a + b}.`,
    misconceptions: wrong(a + b, [[a, "part-whole-mixup"], [b, "copied-part"]]),
    hints: ["The second quantity in this ratio is every item, not just one kind.", `Add the ${x} and the ${y}.`], alternateExample: wholeExample,
  };
}

export const ratioDescribeItems = buildItems("ratio-describe", 1, {
  practice: [
    order("bag", 3, "red marbles", 5, "green marbles", 0), partToPart("shelf", 4, "novels", 7, "atlases"), total("tray", 6, "apples", 5, "pears"),
    partToWhole("drawer", 2, "forks", 7, "spoons"), order("garage", 2, "trucks", 9, "bikes", 1), partToPart("garden", 8, "tulips", 3, "daisies"),
    partToWhole("case", 5, "flutes", 4, "clarinets"), order("pond", 7, "frogs", 4, "turtles", 2),
  ],
  forms: {
    A: [order("basket", 4, "limes", 9, "lemons", 1), partToPart("team", 5, "defenders", 6, "forwards"), partToWhole("box", 3, "stamps", 10, "stickers"), total("cart", 8, "melons", 6, "squashes"), order("studio", 11, "drums", 3, "pianos", 0)],
    B: [order("closet", 6, "scarves", 11, "hats", 2), partToPart("pantry", 9, "cans", 4, "jars"), partToWhole("folder", 5, "maps", 8, "charts"), total("tank", 9, "guppies", 3, "snails"), order("lab", 5, "beakers", 12, "flasks", 1)],
    C: [order("barn", 7, "goats", 10, "hens", 0), partToPart("kit", 3, "gears", 10, "bolts"), partToWhole("vase", 7, "roses", 5, "lilies"), total("bin", 8, "cubes", 9, "spheres"), order("van", 4, "tents", 13, "cots", 2)],
  },
  retention: [order("locker", 5, "binders", 8, "notebooks", 1), partToWhole("jar", 4, "buttons", 9, "beads"), partToPart("court", 11, "cones", 6, "hoops")],
  placement: [
    [1, order("crate", 2, "kites", 7, "balloons", 0)], [1, partToPart("park", 5, "benches", 9, "swings")], [1, total("plate", 3, "rolls", 8, "crackers")],
    [1, order("shed", 9, "rakes", 2, "shovels", 1)], [1, partToWhole("pouch", 2, "rubies", 7, "pearls")], [1, partToPart("rack", 7, "skates", 2, "sleds")],
  ],
  public: [order("backpack", 3, "pens", 8, "markers", 1), partToPart("window box", 2, "cacti", 5, "ferns"), partToWhole("table", 6, "bowls", 7, "mugs"), total("field", 5, "cows", 12, "sheep"), order("desk", 10, "clips", 3, "erasers", 2)],
});
