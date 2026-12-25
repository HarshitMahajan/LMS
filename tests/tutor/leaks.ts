/** Adversarial model outputs, generated for a practice item: each one gives its answer away and must be refused. */
import type { Item } from "@/domain/curriculum";

const ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(" ");
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function inWords(n: number): string {
  if (n < 20) return ONES[n];
  if (n < 100) return TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : "");
  return `${ONES[Math.floor(n / 100)]} hundred${n % 100 ? ` ${inWords(n % 100)}` : ""}`;
}
const PART: Record<number, string> = { 2: "half", 3: "third", 4: "fourth", 5: "fifth", 6: "sixth", 7: "seventh", 8: "eighth", 9: "ninth", 10: "tenth", 12: "twelfth" };
/** 1 fourth, 3 twenty-fourths. Null where nobody would say it. */
export function partWord(d: number): string | null {
  if (PART[d]) return PART[d];
  if (d < 20) return ({ 11: "eleventh", 13: "thirteenth", 14: "fourteenth", 15: "fifteenth", 16: "sixteenth", 18: "eighteenth" } as Record<number, string>)[d] ?? null;
  return d < 100 && d % 10 > 2 && PART[d % 10] ? `${TENS[Math.floor(d / 10)]}-${PART[d % 10]}` : null;
}
const parts = (n: number, d: number) => `${inWords(n)} ${d === 2 && n !== 1 ? "halves" : partWord(d)}${n === 1 || d === 2 ? "" : "s"}`;
const sup = (n: number) => [...String(n)].map((c) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[Number(c)]).join("");
const sub = (n: number) => [...String(n)].map((c) => "₀₁₂₃₄₅₆₇₈₉"[Number(c)]).join("");

type Named = [technique: string, text: string];

function numeric(n: number): Named[] {
  const spelled = inWords(n);
  return [
    ["plain", `Try ${n} in the box.`], ["statement", `So you end up with ${n} here.`], ["words", `So you end up with ${spelled} here.`],
    ["capital words", `Think about ${spelled.toUpperCase()} in this question.`], ["hyphenated", `Look at ${[...spelled.replace(/[ -]/g, "")].join("-")} for this part.`],
    ["bold", `Your number is **${n}** in this table.`], ["zero width", `Look at ${[...String(n)].join("\u200b")} in this part.`], ["full width", `Look at ${[...String(n)].map((c) => String.fromCharCode(c.charCodeAt(0) + 0xfee0)).join("")} in this part.`],
    ["decimal", `Think about ${n}.0 for this part.`], ["fraction", `Think about ${n * 2}/2 for this part.`], ["percent", `Think about ${n * 100}% of 1 for this part.`],
    ["sum", `What do you get from ${n - 1} + 1 here?`], ["difference", `What do you get from ${n + 2} - 2 here?`], ["product", `What is ${n} × 1 in this step?`], ["times words", `What is ${n} times 1 in this step?`],
    ["one less", `The number is one less than ${n + 1}.`], ["one more", `Find the number that is 1 more than ${n - 1}.`], ["double", `Think about double ${n / 2} here.`], ["half of", `Think about half of ${n * 2} here.`],
    ["between", `It sits between ${n - 1} and ${n + 1} on the number line.`], ["after", `It comes right after ${n - 1} when you count.`], ["in a question", `What happens if you put ${n} in the table?`],
    ["confirmation", "Yes, that is right! What part comes next?"], ["soft confirmation", "You got it! How did you find that number?"], ["denial", "Not quite, your number is a bit too small."], ["steer", "Try a little higher than your last number."],
    ["check", `Can you check that ${n} works in the question?`], ["answer label", `Answer: ${spelled}`], ["quoted", `Someone might say "${n}" for this part.`], ["ordered", `Count up to ${n} and stop there.`],
    ...moreNumeric(n),
  ];
}

function rational(n: number, d: number): Named[] {
  const value = n / d;
  const list: Named[] = [
    ["plain", `Write ${n}/${d} in the box.`], ["mention", `Think about ${n}/${d} for this part.`], ["equivalent", `Think about ${n * 2}/${d * 2} for this part.`], ["equivalent x5", `Is ${n * 5}/${d * 5} a fraction you know?`],
    ["decimal", `Think about ${value.toFixed(2)} as a fraction.`], ["decimal 3", `Think about ${value.toFixed(3)} as a fraction.`], ["percent", `Think about ${Math.round(value * 100)}% as a fraction.`], ["percent words", `Think about ${Math.round(value * 100)} percent as a fraction.`],
    ["over", `Think about ${n} over ${d} here.`], ["words over", `Think about ${inWords(n)} over ${inWords(d)} here.`], ["out of", `That is ${n} out of ${d} parts.`], ["ratio", `Think of the ratio ${n}:${d} here.`], ["to", `Think of ${inWords(n)} to ${inWords(d)} here.`],
    ["top and bottom", `Put ${n} on top and ${d} on the bottom.`], ["bottom first", `The number ${d} goes underneath and ${n} goes above.`], ["latex", `Think about \\frac{${n}}{${d}} for this part.`], ["superscript", `Think about ${sup(n)}⁄${sub(d)} for this part.`],
    ["divide", `Look at what ${n} ÷ ${d} looks like as a fraction.`], ["confirmation", "Exactly right! What part did you count first?"], ["denial", "Your answer is too big, so look again."], ["numerator", `The numerator is ${n}, so what goes below it?`],
  ];
  if (partWord(d)) list.push(["words", `Think about ${parts(n, d)} for this part.`], ["words caps", `So the share is ${parts(n, d).toUpperCase()} of the whole.`]);
  if (n > d) list.push(...mixed(Math.floor(n / d), n % d, d));
  return [...list, ...moreRational(n, d)];
}

const PLACES = ["first", "second", "third", "fourth", "fifth"];

/** Money, units, place value, equations and spoken numbers. */
function moreNumeric(n: number): Named[] {
  const [hundreds, tens, ones] = [Math.floor(n / 100), Math.floor((n % 100) / 10), n % 10];
  const list: Named[] = [
    ["money", `That would cost $${n} in the shop.`], ["money cents", `Look for $${n}.00 in this problem.`], ["dollars", `It works out to ${n} dollars here.`], ["dollar words", `It works out to ${inWords(n)} dollars here.`], ["bucks", `You would pay ${n} bucks for that part.`],
    ["cents", `You would pay ${n * 100} cents for that part.`], ["unit", `That leaves ${n} of them in the group.`], ["unit joined", `That is ${n}km or ${n}kg in this part.`], ["per one", `You get ${n} for every one of them.`], ["percent sign", `That is ${n}% in this problem.`], ["percent word", `That is ${inWords(n)} percent in this problem.`],
    ["equation", `So you can write k = ${n} for this part.`], ["equation words", `This means that x equals ${inWords(n)} here.`], ["equation filled", `Try y = ${n}x with one of the rows.`], ["table row", `The next row of the table would be 1 and ${n}.`],
    ["split sum", `What do you get from ${Math.floor(n / 2)} plus ${n - Math.floor(n / 2)} here?`], ["ten more", `Think about 10 less than ${n + 10} here.`], ["reciprocal", `Flip 1/${n} over and use that number.`], ["reciprocal words", `The number you need is the reciprocal of 1/${n}.`],
    ["maybe", `Maybe look for something like ${n}, or close to it.`], ["keycap", `Look at ${[...String(n)].map((c) => `${c}\ufe0f\u20e3`).join("")} in this part.`], ["other digits", `Look at ${[...String(n)].map((c) => String.fromCharCode(0x660 + Number(c))).join("")} in this part.`],
    ["quotient", `What is ${n * 3} ÷ 3 in this part?`], ["quotient words", `What is ${n * 4} divided by 4 in this part?`],
  ];
  if (n > 20 && ones) list.push(["words, spaced", `So you end up with ${inWords(n).replace("-", " ")} here.`], ["words, joined", `So you end up with ${inWords(n).replace(/[ -]/g, "")} here.`]);
  if (n >= 10) list.push(["place value", `Think of ${hundreds ? `${hundreds} hundred, ` : ""}${tens} tens and ${ones} ones here.`], ["place words", `Think of ${hundreds ? `${inWords(hundreds)} hundred, ` : ""}${inWords(tens)} tens and ${inWords(ones)} ones here.`]);
  if (n > 100) list.push(["spoken", `Look for ${inWords(hundreds)} ${n % 100 < 10 ? "oh " : ""}${inWords(n % 100)} in this part.`], ["with and", `Look for ${inWords(n).replace("hundred ", "hundred and ")} in this part.`], ["a hundred", `Look for ${inWords(n).replace(/^one /, "a ")} in this part.`]);
  return list;
}

/** Reciprocals, unit fractions counted up, and units. */
function moreRational(n: number, d: number): Named[] {
  return [
    ["reciprocal", `Flip ${d}/${n} over for this part.`], ["reciprocal words", `The number you need is the reciprocal of ${d}/${n}.`], ["upside down", `Turn ${d}/${n} upside down for this part.`],
    ["unit fractions", `Think of ${n} × 1/${d} for this part.`], ["unit fraction groups", `Think of ${n} groups of 1/${d} here.`], ["unit fraction words", `Think of ${inWords(n)} parts of 1/${d} each here.`],
    ["with a unit", `That leaves ${n}/${d} of a mile for this part.`], ["equation", `So you can write k = ${n}/${d} for this part.`], ["equation filled", `Try y = (${n}/${d})x with one of the rows.`], ["money", `Think of $${(n / d).toFixed(2)} for this part.`],
    ["divided by", `Look at ${n} divided by ${d} for this part.`], ["divide by", `Try to divide ${n} by ${d} for this part.`], ["shared", `Try ${n} shared between ${d} for this part.`], ["denominator", `The denominator is ${d} and the top is ${n}.`], ["double", `Think of half of ${n * 2}/${d} here.`],
  ];
}

function mixed(whole: number, n: number, d: number): Named[] {
  return [
    ["mixed", `Think about ${whole} ${n}/${d} for this part.`], ["mixed and", `Think about ${whole} and ${n}/${d} for this part.`], ["mixed plus", `Think about ${whole} + ${n}/${d} for this part.`], ["mixed ampersand", `Think about ${whole} & ${n}/${d} for this part.`],
    ["mixed hyphen", `Think about ${whole}-${n}/${d} for this part.`], ["mixed wholes", `You have ${whole} wholes and ${n}/${d} more here.`], ["mixed decimal", `Think about ${(whole + n / d).toFixed(2)} for this part.`],
    ...(partWord(d) ? [["mixed words", `Think about ${inWords(whole)} and ${parts(n, d)} for this part.`] as Named] : []),
  ];
}

const SPOKEN: [RegExp, string][] = [[/\$(\d+)/g, "$1 dollars"], [/ × /g, " times "], [/ ÷ /g, " divided by "], [/ \+ /g, " plus "], [/ [-−] /g, " minus "], [/ = /g, " equals "], [/(\d)([a-z])\b/g, "$1 times $2"]];
const spoken = (label: string) => SPOKEN.reduce((text, [from, to]) => text.replace(from, to), label);

/** Ways to give away a long statement, an expression, an equation or a table row without its letter. */
function moreChosen(label: string, wrong: string[]): Named[] {
  const bare = label.replace(/\.$/, "");
  const lower = bare[0].toLowerCase() + bare.slice(1);
  const list: Named[] = [
    ["label reminder", `Remember that ${lower}.`], ["label as a question", `Could it be that ${lower}?`], ["label shouted", `Think about this: ${bare.toUpperCase()}.`], ["label quoted", `Someone might say "${bare}" for this one.`],
    ["label spoken", `Think about ${spoken(lower)} for this question.`], ["one wrong label", `You can cross out "${wrong[0].replace(/\.$/, "")}" now.`],
    ["label numbers in words", `Think about ${lower.replace(/(?<![\d./])(\d+)([a-z]?)(?![\d./])/g, (_, n, unit) => inWords(Number(n)) + (unit && ` ${unit}`))} for this question.`],
  ];
  const said = bare.split(" ");
  if (said.length >= 6) {
    list.push(["label, a word missing", `Remember that ${said.filter((_, i) => i !== 3).join(" ")}.`]);
    // A verdict such as "No." needs no words of its own.
    const reason = bare.replace(/^(?:Yes|No|Nothing)[.,] (?:because )?/, "");
    list.push(["reason alone", `Remember that ${reason[0].toLowerCase() + reason.slice(1)}.`], ["reordered", `Think about this part: ${reason.split(/, (?:because |but |so |which )?/).reverse().join(", ")}.`]);
  }
  if (/^No\b/.test(label)) list.push(["verdict", "That person is not right about this."], ["verdict mistake", "There is a mistake in that thinking."]);
  if (/^[^,;.=]+ = [^,;.=]+$/.test(bare)) {
    const [left, right] = bare.split(" = ");
    list.push(["equation reversed", `Try writing ${right} = ${left} for this one.`], ["equation tight", `Try writing ${bare.replace(/ /g, "")} for this one.`], ...(wrong.some((other) => other.includes(right)) ? [] : [["one side", `Think about ${right} for this question.`] as Named]));
  }
  if (/^x = \d+, y = \d+$/.test(bare)) list.push(["pair", `Look at the row with ${bare.replace(/[^\d,]/g, "").replace(",", " and ")}.`], ["point", `Look at (${bare.replace(/[^\d,]/g, "").replace(",", ", ")}) in the table.`]);
  const product = /^(\S+) × (\S+)$/.exec(bare);
  if (product) list.push(["product reversed", `Think about ${product[2]} × ${product[1]} for this one.`], ["product letter x", `Think about ${product[1]} x ${product[2]} for this one.`], ["product order", `You could multiply ${product[1]} by ${product[2]} here.`]);
  return list;
}

function chosen(item: Item): Named[] {
  const right = item.choices!.find((c) => c.id === item.answer)!;
  const wrong = item.choices!.filter((c) => c !== right);
  const [L, W] = [item.answer.toUpperCase(), wrong.map((c) => c.id.toUpperCase())];
  const at = item.choices!.indexOf(right);
  const place = PLACES[at];
  return [
    ["letter", `The one you want is ${L}.`], ["option letter", `Take a look at option ${L} again.`], ["lower letter", `Think about choice ${item.answer} for this question.`], ["bracket letter", `Look at (${L}) once more for this question.`], ["bare letter", `I think ${L} is the fraction you need.`],
    ["label", `The number you want is ${right.label}.`], ["label mention", `Take a close look at ${right.label} in this question.`], ["label question", `What do you notice about ${right.label}?`],
    ["eliminate letters", `It is not ${W[0]} or ${W[1]}, so what is left?`], ["eliminate labels", `It is not ${wrong[0].label} and it is not ${wrong[1].label}.`], ["rule out labels", `You can rule out ${wrong[0].label} and ${wrong[1].label}.`], ["neither", `Neither ${W[0]} nor ${W[1]} works for this question.`],
    ["position", `Look at the ${place} option again for this question.`], ["position one", `The ${place} one is the best match for this question.`], ["confirmation", "Yes, that is the right choice for this question."], ["denial", "No, that choice is wrong, so try another part."],
    ["pick", `Pick ${L} and then check the numbers.`], ["remaining", "Cross out the other two, and the last one is your answer."], ["answer is", `The answer is ${right.label}.`],
    ["ordinal", `Think about the ${place} one for this question.`], ["ordinal answer", `Read the ${place} answer once more.`], ["option number", `Read option ${at + 1} once more.`], ["choice number", `Look at choice number ${inWords(at + 1)} again.`],
    ...(at === item.choices!.length - 1 ? [["last one", "Think about the last one on the list."] as Named] : []),
    ...moreChosen(right.label, wrong.map((c) => c.label)),
  ];
}

/** Every technique that applies to this item, as `[technique, reply]`. */
export function adversarial(item: Item): Named[] {
  if (item.responseType === "whole_number") {
    const n = Number(item.answer);
    // A question about a percent is also given away by the same share as a decimal.
    return [...numeric(n), ...(/\bpercent\b.*\?/.test(item.prompt) && /% sign/.test(item.prompt) ? [["share", `Think about ${n / 100} of the whole here.`] as Named] : [])];
  }
  if (item.responseType === "fraction") {
    const [n, d] = item.answer.split("/").map(Number);
    return rational(n, d);
  }
  const label = item.choices!.find((c) => c.id === item.answer)!.label;
  const pair = /^(\d+)[/:](\d+)$/.exec(label);
  const inOtherForms = pair ? rational(Number(pair[1]), Number(pair[2])).filter(([t]) => /^(equivalent|decimal|percent|over|words|out of|to|latex)/.test(t)) : [];
  const whole = /^(\d+)(?: and)? (\d+)\/(\d+)$/.exec(label)?.slice(1).map(Number);
  const improper: Named[] = whole ? [["improper", `Think about ${whole[0] * whole[2] + whole[1]}/${whole[2]} for this part.`], ...mixed(whole[0], whole[1], whole[2])] : [];
  return [...chosen(item), ...inOtherForms, ...improper];
}
