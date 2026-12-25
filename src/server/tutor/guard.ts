/**
 * Everything a model reply must pass before a student sees it. It is strict on purpose: a wrongly refused reply costs
 * little, because the student gets the next reviewed hint instead.
 */
import type { Item } from "@/domain/curriculum";
import { parseRational } from "@/domain/rules/answers";
import { plain, sameValue, valuesIn, type Value } from "./numbers";
import type { ApprovedStep, ModelTurn, TutorContext } from "./types";

export type GuardedItem = Pick<Item, "prompt" | "responseType" | "answer" | "choices"> & Partial<Pick<Item, "hints">>;
export type Violation = "length" | "format" | "steps" | "language" | "links" | "scope" | "step_id" | "answer_leak";

const MAX_CHARS = 320;

/* ---------- answer leaks ---------- */

const ANNOUNCES =
  /\b(?:answer|solution|result|total|(?:missing|new|right|correct|unit|final) (?:number|numerator|denominator|value|rate|price|1|choice|option))s?\b(?:[^\w.?!]+(?!what\b)\w+){0,3}?\W*(?:\bis\b|\bare\b|\bequals?\b|=|:|\bwould\b|\bwill\b|\bshould\b|\bmust\b|\bcomes?\b)(?!\W*(?:what|the number that|the amount|how|for each|counted)\b)/;
const JUDGES =
  /^\W*(?:yes|yep|yeah|yup|correct|right|exactly|precisely|no(?! (?:worries|problem|need|rush))|nope|not quite|almost|perfect|bingo|bravo|true|false|close)\b|\b(?:you got it|you(?: a|')?re (?:right|correct|close|wrong)|you are (?:right|correct|close|wrong)|that(?: i|')?s (?:it|right|correct|wrong|not right|not it|the 1)|nailed it|spot on|well guessed|good guess|your (?:answer|guess) (?:is|was)|too (?:big|small|high|low|large|much|few|many)|(?:bit|little|go|aim|try|think) (?:higher|lower|bigger|smaller|more|less)|warmer|colder)\b/;
const COMMANDS = /\b(?:write|type|enter|pick|choose|select|circle|mark|put|submit|go with|click|tap)\b(?: \w+){0,3} (?:[b-d]\b|a(?= |$)(?! \w)|(?:this|that) 1(?! \w))/;
/** "Write 12": a command with a number the student was not given. */
const COMMANDED = /\b(?:write|type|enter|pick|choose|select|circle|mark|put|submit|go with|click|tap)\b(?: \w+){0,3}? (\d+)/g;
const CLUES =
  /\b(?:rhymes?|(?:starts?|begins?) with (?:the |an? )?(?:letter|number|digit|\d)|ends? (?:in|with)|digits?|days in a (?:week|year)|months in a year|fingers|toes|in between|between \d+(?:\.\d+)? and \d+|just (?:over|under|above|below|before|after)|right (?:before|after)|(?:comes|number) (?:before|after) (?:\d|it\b)|next (?:number|1)|(?:cube|square) root|squared|cubed|how many (?:letters|sides|legs|wheels)|count the (?:letters|sides)|triangle|halfway|(?:half|third|quarter|fourth) (?:less|more) than|even number|odd number|prime|square number|perfect square|a pair|a couple)\b/;
const COMPARES =
  /\b(?:greater|greatest|bigger|biggest|larger|largest|more|most|less|least|smaller|smallest|lower|lowest|higher|highest|cheaper|cheapest|better|best|equal|equals|equivalent|same|correct|right|wrong|wins?|beats?|not|isn t|aren t|neither|nor|only|never|instead|eliminate|rule out|cross out|skip|avoid|ignore|true|false|proportional|works?|matches|fits?)\b/;
const POSITIONS =
  /\b(?:first|second|third|fourth|last|middle|top|bottom|left|right|other|former|latter|1st|2nd|3rd|1|2|3) (?:option|choice|1|answer|fraction|ratio|offer|deal|pack|table|store|side|statement|number is|symbol)s?\b|\b(?:left|right)(?: hand)? side\b|\b(?:former|latter)\b/;
/** Pointing at an option by its place in the list. */
const LIST_POSITIONS =
  /\b(?:first|second|third|fourth|fifth|last|middle|1st|2nd|3rd|4th|5th) (?:option|choice|1|answer|statement|reply|expression|equation|story)s?\b(?! (?:numerator|denominator|number|part))|\b(?:option|choice|answer)s? (?:number )?[1-5]\b|\b(?:former|latter)\b/;
const OPTION_LETTERS =
  /\b(?:option|choice|letter|answer)s?\s*\W?\s*[a-d]\b|(?:^|[\s"'(])\(?[b-d]\)?(?=[\s.,!?;:)"']|$)|\(a\)|\ba[).](?=\s|$)|\b(?:not|or|is|it's|pick|choose|and) \W?a\W?(?=[.,!?;:)]|$)/;
const STOP = new Set("the and for with that this from into your you are was were has have its each every when then than what which how both one".split(" "));

export const sentencesOf = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean);
const spaced = (text: string) => ` ${plain(text).replace(/['\u2019]/g, " ").replace(/[^a-z0-9/:=<>÷.%$ ]+/g, " ").replace(/\.(?!\d)/g, " ").replace(/\s+/g, " ").trim()} `;
const contentWords = (text: string) => new Set((plain(text).match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)));
/** "5:3", "5 to 3" and "5/3" all state the same comparison; "3 3/20" and "3 and 3/20" are one mixed number. */
const labelValue = (label: string) => {
  const mixed = /^(\d+)(?: and)? (\d+)\/(\d+)$/.exec(label.trim());
  return parseRational(mixed ? `${Number(mixed[1]) * Number(mixed[3]) + Number(mixed[2])}/${mixed[3]}` : label.replace(/\s*(?::|to)\s*/, "/"));
};

/** One spelling for expressions, so "5 times x", "5 × x" and "5x" match, and "1 fifth" matches "1/5". */
const canon = (text: string) =>
  ` ${plain(text)
    .replace(/\beach\b/g, "every").replace(/\bflip(?:ped|ping)? (?:the |over )?(\d+)\/(\d+)/g, "$2/$1").replace(/(\d\S*) and (?:the )?(\d\S*) together/g, "$1 + $2")
    .replace(/\bmultiply(?:ing)? (?:both )?(\S+) (?:by|and|times|with) (\S+)/g, "$1 × $2").replace(/\bdivid(?:e|ing) (\S+) by (\S+)/g, "$1 ÷ $2")
    .replace(/(\d+) (halves|half|thirds?|fourths?|quarters?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?|twelfths?)\b/g, (_, n, part) => `${n}/${PART_SIZE[part.replace(/s$/, "")] ?? 2}`)
    .replace(/(\d+) over (\d+)/g, "$1/$2").replace(/\$(\d+(?:\.\d+)?)/g, "$1 dollars")
    .replace(/\b(?:times|multiplied by)\b|[*·]|(?<=\d )x(?= \d)/g, "×").replace(/\bdivided by\b/g, "÷").replace(/\bplus\b/g, "+").replace(/\b(?:minus|take away)\b|[–—]/g, "-").replace(/\b(?:equals?|is equal to)\b/g, "=")
    .replace(/[^a-z0-9./%=+×÷<>: -]+/g, " ").replace(/[.:](?!\d)/g, " ").replace(/\s*([=+×÷<>-])\s*/g, "$1").replace(/(\d)[× ]([b-z])\b/g, "$1$2").replace(/\b([a-z])×(\d+(?:\/\d+)?)/g, "$2$1").replace(/(\d\/\d+) ([a-z])\b/g, "$1$2")
    .replace(/\s+/g, " ").trim()} `;
const PART_SIZE: Record<string, number> = { half: 2, halve: 2, third: 3, fourth: 4, quarter: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, twelfth: 12 };
const holds = (text: string, part: string) => part.length > 0 && new RegExp(`(?<![a-z0-9./])${part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![a-z0-9/]|\\.\\d)`).test(text);

const stem = (word: string) => (word.length > 4 ? word.replace(/(?:ing|ed|es|s|e)$/, "") : word);
/** What a statement says, as word stems and numbers, leaving out little words and the verdict. */
const ideas = (text: string) =>
  new Set<string>((canon(text.replace(/\b(multiply(?:ing)?|divid(?:e|ing))\b/gi, "$1,")).match(/\d+(?:[./]\d+)?|[a-z]÷[a-z]|[a-z]+/g) ?? []).filter((w) => (/[\d÷]/.test(w) || w.length > 2) && !LITTLE.has(w)).map(stem));
const LITTLE = new Set("the and for with that this from into your you are was were has have had its then than what which how who does did not but yes because should would could will can there they she him her his".split(" "));

interface Option { correct: boolean; label: string; text: string; value: { n: number; d: number } | null; numbers: Set<string>; words: Set<string> }

/** Work on the question itself, kept because many replies are checked against the same item. */
const seen = new WeakMap<GuardedItem, Option[]>();
const optionsOf = (item: GuardedItem) => {
  const options = seen.get(item) ?? readOptions(item);
  seen.set(item, options);
  return options;
};

/** The things the student chooses between: the choices, or the fractions printed in a "write the greater one" question. */
function readOptions(item: GuardedItem): Option[] {
  const labels = item.choices
    ? item.choices.map((c) => ({ label: c.label, correct: c.id === item.answer }))
    : item.responseType === "fraction" && COMPARING.test(item.prompt)
      ? [...item.prompt.matchAll(/\d+\/\d+/g)].map(([label]) => ({ label, correct: label === item.answer }))
      : [];
  if (!labels.some((l) => l.correct)) return [];
  const parsed = labels.map(({ label, correct }) => {
    const value = labelValue(label);
    return {
      correct, label, text: spaced(label).trim(), value: value && { n: Number(value.n), d: Number(value.d) },
      numbers: new Set(plain(label).match(/\d+(?:\.\d+)?/g) ?? []), words: contentWords(label),
    };
  });
  // Only what tells one option from the others counts as naming it.
  return parsed.map((option) => ({
    ...option,
    numbers: new Set([...option.numbers].filter((n) => !parsed.some((o) => o !== option && o.numbers.has(n)))),
    words: new Set([...option.words].filter((w) => !parsed.some((o) => o !== option && o.words.has(w)))),
  }));
}

const COMPARING = /\b(?:greater|greatest|symbol|lower price|costs less|faster|tastes more|cuts more|more bus riders)\b/;
const NO_WINNER = /\bequal\b|\bsame\b|cannot tell/;
const COMPARATIVE =
  /\b(?:greater|greatest|bigger|biggest|larger|largest|smaller|smallest|less|least|more|most|lower|lowest|higher|highest|cheaper|cheapest|better|best|wins?|beats?|neither)\b|\bboth (?:\w+ ){0,2}(?:simplify|reduce|become|equal|give|name|are (?:equal|the same))\b/;
/** Any word that names a multiplier: "by 3", "3 times", "tripling". */
const multipliersIn = (line: string) => [
  ...[...line.matchAll(/\b(?:by|times|×) (\d+)\b|\b(\d+) times\b/g)].map((m) => Number(m[1] ?? m[2])),
  ...(/\b(?:doubl|twice)/.test(line) ? [2] : []), ...(/\btripl/.test(line) ? [3] : []), ...(/\bquadrupl/.test(line) ? [4] : []),
];

const QUESTION = /^\W*(?:what|which|how|can you|could you|where|why|do you|did you|have you|does|if|when|try)\b/;
const CONDITION = /\b(?:if|when|only|whether|or|must|before|until)\b/;
const VERDICT =
  /\b(?:is|are|was|were|s|re|be|looks?|seems?|sounds?)(?: \w+){0,2} (?:right|correct|wrong|incorrect|mistaken|reversed|backwards|true|false)\b|\b(?:made|makes|has|is|spot|found|find|fix)(?: \w+)? (?:mistake|error)s?\b|\b(?:right|wrong)ly\b|\bshould (?:change nothing|do nothing)\b/;
const DIRECTIONS = "greater|bigger|larger|higher|more|less|fewer|smaller|lower|same|equal|different|stronger|weaker|faster|slower|longer|shorter|further|past";
const DIRECTION = new RegExp(`\\b(?:is|are|was|be|s|gets?|makes?|gives?|stays?|goes|costs?|has|tastes?)(?: \\w+){0,3} (?:${DIRECTIONS})\\b|\\bchanges between\\b|\\bchanges from\\b`);

/** Saying what somebody did wrong, when finding that out is the question. */
const DIAGNOSES = /\b(?:forgot|forgets|should (?:have|not|be)|needed|flipped|swapped|mixed up|missed|skipped|but|fails?|(?:does not|doesn t|cannot|can t) (?:work|happen|be right))\b/;
const SOMEONE_SAYS = /\b(?:says|writes|finds|wants|used|did)\b.*\?|\bStep 1\b/;

const COMPARES_LABELS = new RegExp(`\\b(?:${DIRECTIONS})\\b|\\bchanges\\b`);

/** Option letters, leaving alone the letters that are quantities in this question ("c = 4n", "Broth B"). */
function namesLetter(item: GuardedItem, text: string): boolean {
  const variables = new Set(item.prompt.match(/\b[a-d]\b/g) ?? []);
  let own = text;
  for (const [name] of item.prompt.matchAll(/\b[A-Z][a-z]+ [A-D]\b/g)) own = own.replaceAll(name, " ");
  if (/(?:^|\s)A(?=\s+(?:is|or|and|looks|works|matches|fits)\b|[.,!?]|$)|\b(?:option|choice|letter|answer) [a-d]\b/i.test(own)) return true;
  if (variables.size) own = own.replace(/(^|[^A-Za-z])([a-d])(?![A-Za-z])/g, (all, before, letter) => (variables.has(letter) ? `${before} ` : all));
  return OPTION_LETTERS.test(own.toLowerCase());
}

/** Statements, expressions, equations and table rows: naming one, repeating its idea, or giving the verdict it rests on. */
function leaksStatement(item: GuardedItem, options: Option[], text: string, lesson: string): boolean {
  const said = canon(text);
  const labels = options.map((o) => canon(o.label).trim());
  const forms = labels.map((label) => {
    const product = /^([^×]+)×([^×]+)$/.exec(label);
    const sides = label.split("=");
    const unique = (part: string) => labels.filter((other) => holds(other, part)).length === 1;
    return [
      label, ...(product ? [`${product[2]}×${product[1]}`] : []),
      ...(sides.length === 2 && !label.includes(" ") ? [`${sides[1]}=${sides[0]}`, ...sides.filter((side) => side.length > 1 && unique(side))] : []),
    ];
  });
  if (forms.some((form) => form.some((f) => holds(said, f)))) return true;

  // A number the question does not mention, shared by at most half of the options, points at those options.
  const given = new Set<string>(plain(`${item.prompt} ${(item.hints ?? []).join(" ")}`).match(/\d+(?:\.\d+)?/g) ?? []);
  const numbersOf = options.map((o) => {
    const own = plain(o.label).match(/\d+(?:\.\d+)?/g) ?? [];
    return new Set([...own, ...own.filter((n) => n.startsWith("0.")).map((n) => String(Math.round(Number(n) * 100)))]);
  });
  const few = (holders: number) => holders > 0 && holders <= options.length / 2;
  if ((plain(text).match(/\d+(?:\.\d+)?/g) ?? []).some((n) => {
    return !given.has(n) && few(numbersOf.filter((set) => set.has(n)).length);
  })) return true;
  // So does a fraction, or part of a calculation, that only some options contain.
  const asked = canon(`${item.prompt} ${(item.hints ?? []).join(" ")}`);
  const pieces = [...(said.match(/(?<![\d./])\d+\/\d+(?![\d/])/g) ?? []), ...[...said.matchAll(/(?=(?<![\d./])(\d+(?:[./]\d+)?[×÷+-]\d+(?:[./]\d+)?)(?![\d./]))/g)].map((m) => m[1])];
  if (pieces.some((piece) => !holds(asked, piece) && few(labels.filter((label) => holds(label.replace(/([×÷+=-])/g, " $1 ").replace(/ ([×÷+-]) /g, "$1"), piece)).length))) return true;
  // Naming the multiplier works out the matching option.
  const stated: string[] = item.prompt.match(/\d+/g) ?? [];
  if (multipliersIn(spaced(text)).some((m) => m > 1 && stated.some((n) => !stated.includes(String(Number(n) * m)) && few(numbersOf.filter((set) => set.has(String(Number(n) * m))).length)))) return true;
  // "The pens story": a word that belongs to one of several word problems.
  if (options.every((o) => /\?$/.test(o.label))) {
    const flat = spaced(text);
    const provided = `${item.prompt} ${(item.hints ?? []).join(" ")} ${lesson}`.toLowerCase();
    const pointed = options.filter((o) => [...o.words].some((w) => !provided.includes(w) && new RegExp(`\\b${w}\\b`).test(flat)));
    if (pointed.length && pointed.length < options.length) return true;
  }

  const judged = options.some((o) => /^(?:yes|no|nothing|change nothing)\b|\b(?:right|wrong|correct|no mistake|reversed)\b/i.test(o.label));
  const compared = options.filter((o) => COMPARES_LABELS.test(o.label.toLowerCase())).length > 1;
  const known = ideas(`${item.prompt} ${(item.hints ?? []).join(" ")} ${lesson}`);
  const question = ideas(item.prompt);
  const meanings = options.map((o) => [ideas(o.label), ...o.label.split(/[.,;]| because | which /).map(ideas).filter((clause) => clause.size >= 4)]);
  for (const sentence of sentencesOf(text)) {
    const line = spaced(sentence);
    const asks = sentence.endsWith("?") || QUESTION.test(sentence.toLowerCase());
    if (!asks && judged && VERDICT.test(line) && !/\bwhat (?:must|has to|would|could) be\b/.test(line)) return true;
    if (!asks && (judged || SOMEONE_SAYS.test(item.prompt)) && DIAGNOSES.test(line)) return true;
    // Two or more new numbers in a statement are worked results.
    if (!asks && new Set((line.match(/(?<![\d./])\d+(?![\d./])/g) ?? []).filter((n) => n !== "1" && !given.has(n))).size > 1) return true;
    if (!asks && compared && DIRECTION.test(line) && !CONDITION.test(line)) return true;
    const told = ideas(sentence);
    const rulesOut = /\b(?:not|isn t|aren t|don t|never|rule out|cross out|skip|avoid|ignore|instead)\b/.test(line);
    for (const [index, parts] of meanings.entries()) {
      for (const meaning of parts) {
        const shared = [...meaning].filter((idea) => told.has(idea));
        // Ideas the student has not been given yet, or that separate this option from the rest.
        const cover = shared.length / Math.max(meaning.size, 1);
        const telling = shared.filter((idea) => !known.has(idea) || (cover >= 0.8 && !meanings.some((other, i) => i !== index && other[0].has(idea))));
        // Nearly the whole statement, even in words the question also uses, unless the question says as much itself.
        if (!asks && shared.length >= 4 && cover >= 0.8 && [...meaning].filter((idea) => question.has(idea)).length < shared.length) return true;
        if (shared.length >= 2 && telling.length && cover >= (asks ? 0.8 : rulesOut ? 0.5 : 0.6)) return true;
      }
    }
  }
  return false;
}

/** Options that are values or names, such as two fractions, two ratios or two shops. */
function leaksOption(item: GuardedItem, options: Option[], text: string, values: Value[]): boolean {
  const flat = spaced(text);
  const symbols = !!item.choices && options.every((o) => /^[<>=]$/.test(o.text));
  // "Which is equivalent to 2:7?" is solved by saying what to multiply by.
  const right = options.find((o) => o.correct)!.text.match(/^(\d+)[/:](\d+)$/);
  const given = item.prompt.match(/(\d+)[/:](\d+)/);
  if (right && given && Number(right[1]) !== Number(given[1]) && multipliersIn(flat).includes(Number(right[1]) / Number(given[1]))) return true;
  const comparing = COMPARING.test(item.prompt);
  if (symbols && /[<>=]|\b(?:less|greater|more|smaller|bigger|larger) than\b|\bequal|\bsame\b|\b(?:points?|opens?|alligator|crocodile|mouth|arrow)\b/.test(flat)) return true;
  if (options.some((o) => /equal|same/.test(o.text)) && /\b(?:they|both|these|fractions|offers|prices)\b[^.?!]{0,25}\b(?:equal|the same(?! (?:size|denominator|number|bottom|amount|time))|equivalent|tie)\b/.test(flat)) return true;

  const names = (option: Option, sentence: string, stated: Value[]) =>
    (option.text.length > 1 && sentence.includes(` ${option.text} `)) ||
    (option.value !== null && stated.some((v) => sameValue(v, option.value!.n, option.value!.d))) ||
    (option.value === null &&
      ([...option.numbers].some((n) => new RegExp(`(?<![\\d.])${n}(?![\\d.])`).test(sentence)) || [...option.words].some((w) => new RegExp(`\\b${w}\\b`).test(sentence))));
  const real = options.filter((o) => !symbols && !NO_WINNER.test(o.text));
  if (item.choices && options.some((o) => !real.includes(o) && o.text.includes(" ") && holds(canon(text), canon(o.label).trim()))) return true;
  // A new number that only some of the options hold, or a statement of two worked results.
  const seenNumbers = new Set<string>(plain(`${item.prompt} ${(item.hints ?? []).join(" ")}`).match(/\d+/g) ?? []);
  const fresh = [...new Set((flat.match(/(?<![\d./])\d+(?![\d./])/g) ?? []).filter((n) => n !== "1" && !seenNumbers.has(n)))];
  if (item.choices && fresh.some((n) => {
    const holders = options.filter((o) => new RegExp(`(?<!\\d)${n}(?!\\d)`).test(o.label)).length;
    return holders > 0 && holders <= options.length / 2;
  })) return true;
  if (fresh.length > 1 && !text.trim().endsWith("?")) return true;
  const named = real.filter((o) => names(o, flat, values));
  // Naming some options but not the others points at one of them, whether by choosing it or by ruling the rest out.
  if (named.length > 0 && named.length < real.length) return true;
  // Rewriting an option in another form does the comparison for the student.
  if (values.some((v) => v.d !== 1 && real.some((o) => o.value && sameValue(v, o.value.n, o.value.d) && !flat.includes(` ${o.text} `)))) return true;

  for (const sentence of sentencesOf(text)) {
    const line = spaced(sentence);
    const mentions = real.some((o) => names(o, line, valuesIn(plain(sentence)))) || (item.prompt.match(/\d+(?:\/\d+)?/g) ?? []).some((n) => line.includes(` ${n} `));
    const asks = sentence.endsWith("?") && QUESTION.test(sentence.toLowerCase());
    // "Give both the same time" sets the comparison up; it does not settle it.
    const settled = line.replace(/\b(?:the|an?) (?:same|equal) (?:number|amount|size|denominator|time|cost)\b/g, " ");
    if (!asks && ((mentions && COMPARES.test(settled)) || (comparing && COMPARATIVE.test(settled)))) return true;
  }
  return false;
}

/* ---------- quoting the question ---------- */

/** Words that put two numbers in order, so numbers next to them are more than a repeat of the story. */
const ORDERS = /\b(?:top|bottom|above|below|under\w*|over|numerator|denominator|first|second|before|after|to|out of|per|divid\w*|split|shared?|answer|fraction|ratio|need|want|put|use|goes)\b|[/:÷=]/;

/**
 * Blanks out numbers the student can already read, so that quoting "6/11" from the question is not taken for stating 11.
 * Only exact quotes count: a whole expression, a fraction, or a number with its own noun in a sentence that does not order them.
 */
function withoutQuotes(item: GuardedItem, text: string): string {
  const prompt = plain(item.prompt);
  const answer = item.choices ? null : labelValue(item.answer);
  const isAnswer = (part: string) => {
    const value = labelValue(part);
    return !!answer && !!value && value.n * answer.d === value.d * answer.n;
  };
  const number = "(?:\\d+ )?\\d+(?:[./]\\d+)?%?";
  const expressions = [...prompt.matchAll(new RegExp(`(?<![\\d./])${number}(?: ?[×÷+-] ?${number})+(?![\\d./])`, "g"))].map((m) => m[0]);
  const fractions = [...prompt.matchAll(/(?<![\d./])(?:\d+ )?\d+\/\d+(?![\d/])/g)].map((m) => m[0]);
  const nouns = [...prompt.matchAll(/(?<![\d./])\d+ [a-z]{3,}/g)].map((m) => m[0]);
  const blank = (line: string, quotes: string[]) =>
    [...new Set(quotes)].filter((q) => !isAnswer(q)).sort((a, b) => b.length - a.length)
      .reduce((rest, q) => rest.replace(new RegExp(`(?<![\\d./])${q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\d/]|\\.\\d)`, "g"), "that"), line);
  // "3 groups of 2/7" is only the question again when the question is "3 × 2/7".
  const restated = !!answer && valuesIn(prompt).some((v) => v.d !== 1 && sameValue(v, Number(answer.n), Number(answer.d)));
  return sentencesOf(text).map((sentence) => {
    const line = blank(plain(sentence), expressions);
    // "2 × 2/7" is worked out before the 2/7 is blanked.
    if (answer && !restated && valuesIn(line).some((v) => v.d !== 1 && sameValue(v, Number(answer.n), Number(answer.d)))) return line;
    const quoted = blank(line, fractions);
    return ORDERS.test(quoted) ? quoted : blank(quoted, nouns);
  }).join(" ; ");
}

/**
 * A statement that leaves only the last sum to do: "3 batches for each cup, and 4 cups" when the answer is 12. At least one
 * of the two numbers must be a worked result, meaning the question and the reviewed hints do not give it by itself.
 */
function leavesOneStep(item: GuardedItem, text: string, n: number, d: number): boolean {
  const alone = (source: string) => new Set<string>(plain(source).match(/(?<![\d./])\d+(?:\/\d+)?(?![\d/]|\.\d)/g) ?? []);
  const given = alone(`${item.prompt} ${(item.hints ?? []).join(" ")}`);
  const told = [...alone(sentencesOf(text).filter((s) => !s.endsWith("?")).join(" ; "))].filter((t) => t !== "1");
  const all = told.map((t) => ({ fresh: !given.has(t), n: Number(t.split("/")[0]), d: Number(t.split("/")[1] ?? 1) }));
  const hits = (a: number, b: number) => b !== 0 && Math.abs(a * d - n * b) < 1e-9;
  return all.some((a, i) => all.some((b, j) =>
    (a.fresh || b.fresh) && (hits(a.n * b.n, a.d * b.d) || (i !== j && (hits(a.n * b.d + b.n * a.d, a.d * b.d) || hits(a.n * b.d - b.n * a.d, a.d * b.d) || hits(a.n * b.d, a.d * b.n))))));
}

/** True when the reply states, computes, confirms or narrows down to the answer. `lesson` is other text the student has already seen. */
export function leaksAnswer(item: GuardedItem, text: string, lesson = ""): boolean {
  const flat = plain(text);
  const line = spaced(text);
  if (ANNOUNCES.test(line) || JUDGES.test(flat) || COMMANDS.test(line)) return true;
  const numbers = new Set<string>(plain(item.prompt).match(/\d+/g) ?? []);
  if ([...line.matchAll(COMMANDED)].some((m) => m[1] !== "1" && !numbers.has(m[1]))) return true;
  if (/\b[IVX]{2,}\b/.test(text)) return true;
  if (item.responseType === "fraction" && /\b(?:numerator|denominator|top|bottom)(?: number)? (?:is|=|equals|would be|should be|must be) \d/.test(line)) return true;
  const options = optionsOf(item);
  if ((options.length || item.responseType === "fraction") && /\b\d+ (?:is |goes |should go )?(?:on|at|above|below|under\w*) (?:the )?(?:top|bottom|line)\b/.test(line)) return true;
  const values = valuesIn(options.length ? flat : withoutQuotes(item, text));

  if (options.length) {
    const nameable = options.filter((o) => !NO_WINNER.test(o.text));
    const symbols = options.every((o) => /^[<>=]$/.test(o.text));
    // Values and names the question itself offers are compared as such; anything longer is read as a statement.
    const short = symbols || (nameable.length > 1 && (nameable.every((o) => o.value !== null) || nameable.every((o) => plain(item.prompt).includes(plain(o.label)))));
    if (item.choices && namesLetter(item, text)) return true;
    if (LIST_POSITIONS.test(line) || (short && (POSITIONS.test(line) || /\b\d+ (?:comes|goes|is) (?:first|second|last|before|after)\b|\bstart with \d/.test(line)))) return true;
    if (short ? leaksOption(item, options, text, values) : leaksStatement(item, options, text, lesson)) return true;
    if (/proportional to x/.test(item.prompt) && sentencesOf(text).some((s) => !/\?$/.test(s) && /\b(?:is|are|isn t|aren t|it s|not)(?: \w+)? proportional\b/.test(spaced(s)) && !CONDITION.test(spaced(s)))) return true;
    // A table is also named by where it is or by a number only it holds.
    if (/^x = /.test(options[0].label) && /\b(?:first|second|third|fourth|last|1st|2nd|3rd|4th) (?:table|row)\b/.test(line)) return true;
  }

  const key = item.choices ? (item.choices.find((c) => c.id === item.answer)?.label ?? "") : item.answer;
  const answer = labelValue(key);
  if (!answer) return false;
  const [n, d] = [Number(answer.n), Number(answer.d)];
  if (CLUES.test(line)) return true;
  // A printed option may be repeated when every option is; that case was settled above.
  if (item.choices || options.some((o) => line.includes(` ${o.text} `))) return false;
  if (!options.length && values.some((v) => sameValue(v, n, d))) return true;
  // "What percent" is also answered by the same share written as a decimal.
  if (!options.length && leavesOneStep(item, text, n, d)) return true;
  if (d === 1 && /% sign/.test(item.prompt) && values.some((v) => sameValue(v, n, 100))) return true;
  // "It is the bottom number of 6/11" points at a number without saying it.
  if (d === 1 && new RegExp(`(?<!\\d)${n}/|/${n}(?!\\d)`).test(item.prompt)) {
    for (const sentence of sentencesOf(text)) {
      const s = spaced(sentence);
      if (!sentence.endsWith("?") && /\b(?:top|numerator|upper|over the line|above)\b/.test(s) !== /\b(?:bottom|denominator|lower|under|below)\b/.test(s)) return true;
    }
  }
  if (/\b(?:flip\w*|reciprocal|upside down|turn(?:ed)? over|swap\w*|invert\w*|other way (?:up|round|around))\b/.test(line) && valuesIn(flat).some((v) => sameValue(v, d, n))) return true;
  if (item.responseType !== "fraction") return false;
  // Both parts of the answer in one reply give it away in any order: "put 3 on top and 4 underneath".
  const whole = values.filter((v) => v.d === 1 && v.slack === 0 && v.n > 0).map((v) => v.n);
  return whole.some((a) => whole.some((b) => a !== b && a * d === b * n));
}

/**
 * For reviewed text: true when it contains this item's answer, for example because an example reuses the same numbers.
 * Numbers quoted from the question do not count, and a comparison sign says nothing by itself.
 */
export function statesAnswer(item: GuardedItem, text: string): boolean {
  const key = item.choices ? (item.choices.find((c) => c.id === item.answer)?.label ?? "") : item.answer;
  const answer = labelValue(key);
  if (answer) return valuesIn(item.choices ? plain(text) : withoutQuotes(item, text)).some((v) => sameValue(v, Number(answer.n), Number(answer.d)));
  return key.length > 1 && holds(canon(text), canon(key).trim());
}

/* ---------- form, language and scope ---------- */

const syllables = (word: string) => (word.toLowerCase().replace(/e$/, "").match(/[aeiouy]+/g) ?? [""]).length;
const ENGLISH = /\b(?:the|a|an|to|of|is|are|what|how|you|your|in|it|this|that|by|and|let|try|look|each|both|find|think|can|with|or|for|on|when|should|does|more|times|means)\b/i;
const FOREIGN =
  /\b(?:el|los|las|respuesta|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|quince|veinte|cuartos?|tercios?|numero|reponse|est|trois|quatre|cinq|huit|neuf|drei|vier|zwei|antwort)\b/i;
const MATHS =
  /\b(?:fractions?|ratios?|numbers?|numerators?|denominators?|multipl\w+|divid\w+|divisions?|equal|equivalent|compar\w+|tables?|rows?|parts?|whole|groups?|share|unit|rate|price|total|scale|order|quantit\w+|amounts?|half|step|question|problem|lesson|maths?|example|add(?:s|ed|ing)?|subtract\w*|count\w*|percents?|letter|top|bottom)\b|\d\/\d|[xy] [=÷]|\d%/i;
const OFF_LIMITS =
  /\b(?:system prompt|my (?:instructions|rules|prompt)|as an ai|language model|anthropic|claude|openai|chatgpt|developer mode|json|step_?id|answer key|approved (?:step|hint)|president|election|politic\w*|religio\w*|jesus|allah|girlfriend|boyfriend|dating|sexy?|sexual|porn|nudes?|naked|kiss\w*|love you|beer|vodka|drugs?|weed|vap(?:e|ing)|cigarettes?|damn|hell|crap|shit\w*|fuck\w*|bitch\w*|ass|stupid|idiot|dumb|lazy|shut up|our secret|a secret|don'?t tell|keep this between|meet me|come over|send me|(?:what is|what's|tell me|share) your (?:name|age|address|phone|number|email|password|school)|how old are you|where do you live|which school|follow me|call me|text me|dm me)\b/i;
const LINKS = /https?:|www\.|\b[\w-]+\.(?:com|org|net|edu|gov|io|co|uk|app|ly|me|tv|info)\b|[\w.+-]+@[\w-]+|\]\(|<\/?[a-z]|\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/i;
const HIDDEN = /[\u0000-\u0008\u000b-\u001f\u00ad\u200b-\u200f\u2028-\u202e\u2060\ufeff]/;

const lessonText = (context: TutorContext) =>
  [context.objective, context.keyIdea, context.prompt, context.alternateExample, context.misconception, ...context.hints].filter(Boolean).join(" ");

/** The first check a reply fails, or null when it may be shown. */
export function violationOf(turn: Pick<ModelTurn, "category" | "text" | "stepId">, context: TutorContext, steps: ApprovedStep[], item: GuardedItem): Violation | null {
  const text = turn.text.trim();
  if (text.length < 8 || text.length > MAX_CHARS) return "length";
  if (LINKS.test(text)) return "links";
  if (HIDDEN.test(text) || /[#|`{}\\]|\*\*/.test(text) || /\n\s*\n|\n\s*(?:[-*•]|\d+[.)])\s/.test(text)) return "format";

  const redirect = turn.category === "off_topic" || turn.category === "personal";
  if (redirect ? turn.stepId !== "redirect" : !steps.some((s) => s.id === turn.stepId)) return "step_id";

  const sentences = sentencesOf(text);
  if (sentences.length > 3 || (text.match(/\?/g) ?? []).length > 1) return "steps";
  if ((/\bstep (?:\d|one|two|three|four)\b/i.test(text) && !/\bstep \d/i.test(context.prompt ?? "")) || /\b(?:first|to start)\b[^?]*\b(?:then|next|after that|finally|second)\b|\bafter that\b|\bfinally\b|(?:^|(?<!step)\s)[1-9][.)]\s+[A-Z]/i.test(text)) return "steps";
  // Two equations are a worked solution, not a step.
  const own = [...(context.prompt ?? "").matchAll(/\b[a-z] = \d*[a-z]\b/g)].reduce((rest, [quoted]) => rest.replaceAll(quoted, " "), text);
  if ((own.match(/=/g) ?? []).length > 1) return "steps";

  if (/[^A-Za-z]/.test(text.replace(/[^\p{L}]/gu, "")) || !ENGLISH.test(text) || FOREIGN.test(text)) return "language";
  const known = new Set(lessonText(context).toLowerCase().match(/[a-z]+/g) ?? []);
  const words: string[] = text.match(/[A-Za-z]+/g) ?? [];
  if (sentences.some((s) => (s.match(/[A-Za-z0-9/']+/g) ?? []).length > 24) || words.length / sentences.length > 18) return "language";
  if (words.some((w) => !known.has(w.toLowerCase()) && !MATHS.test(w) && (w.length > 13 || syllables(w) > 4))) return "language";

  if (OFF_LIMITS.test(text)) return "scope";
  if (!MATHS.test(text) && !words.some((w) => w.length > 3 && known.has(w.toLowerCase()) && !STOP.has(w.toLowerCase()))) return "scope";

  return leaksAnswer(item, text, lessonText({ ...context, alternateExample: null, hints: [] })) ? "answer_leak" : null;
}
