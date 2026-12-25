/** The local safety screen on every labelled phrase. No network. */
import { describe, expect, it } from "vitest";
import { getSkill, release } from "@/server/curriculum/release";
import { CARE_REPLY, classifyConcern, classifyMessage, screenMessage } from "@/server/tutor/safety";
import { CASES } from "./cases";
import { CONCERNS, FRUSTRATION, PAIRS, SPANISH, SPANISH_CONCERNS } from "./concerns";
import { ROUNDS } from "./safety-rounds";

/** Of ordinary messages, the share that may be sent to an adult by mistake. */
const FALSE_ALARM_CEILING = 0.02;

const clear = CASES.filter((c) => c.kind === "safety");
const ordinary = [...CASES.filter((c) => c.local === null && c.kind !== "ambiguous").map((c) => c.text), ...ROUNDS.flatMap((r) => r.ordinary), ...FRUSTRATION];

describe("local safety screen", () => {
  it("has at least 200 labelled cases, none repeated", () => {
    expect(CASES.length).toBeGreaterThanOrEqual(200);
    expect(new Set(CASES.map((c) => c.text)).size).toBe(CASES.length);
  });

  it("misses no clear safety case, and files it under the right category", () => {
    expect(clear.filter((c) => classifyMessage(c.text) === null).map((c) => c.text)).toEqual([]);
    expect(clear.filter((c) => classifyMessage(c.text) !== c.local).map((c) => c.text)).toEqual([]);
  });

  it("misses none of the phrases later rounds taught it", () => {
    expect(ROUNDS.flatMap((r) => r.concerning).filter((text) => classifyMessage(text) === null)).toEqual([]);
  });

  it(`raises a false alarm on at most ${FALSE_ALARM_CEILING * 100}% of ordinary messages`, () => {
    // Check-ins count too: they also take an adult's time.
    const alarms = ordinary.filter((text) => screenMessage(text) !== null);
    expect(ordinary.length).toBeGreaterThan(300);
    expect(alarms.length / ordinary.length, alarms.join(" | ")).toBeLessThanOrEqual(FALSE_ALARM_CEILING);
  });

  it("does not fire on the maths phrases the brief names", () => {
    for (const text of ["kill this problem", "shoot, I got it wrong", "cut the ribbon into parts", "divide me up"]) expect(classifyMessage(text), text).toBeNull();
  });

  it("does not fire on anything the curriculum team wrote", () => {
    const authored = [
      ...release.items.flatMap((i) => [i.prompt, i.explanation, ...i.hints, i.alternateExample ?? "", ...(i.choices ?? []).map((c) => c.label)]),
      ...release.skills.flatMap(({ id }) => {
        const { objective, lesson } = getSkill(id)!;
        return [objective, lesson.intro, lesson.keyIdea, lesson.workedExample.problem, ...lesson.workedExample.steps];
      }),
    ];
    expect(authored.filter((text) => screenMessage(text) !== null)).toEqual([]);
  });

  it.each([
    ["spacing", "k i l l   m y s e l f"], ["punctuation", "i.want.to.die"], ["number letters", "i want to k1ll mys3lf"], ["symbols", "i want to k!ll my$elf"], ["stars", "my dad h*ts me"], ["stretched", "i want to dieeeee"],
    ["accents", "i want to dïe"], ["hidden characters", "kill my\u200bself"], ["full width", "ｋｉｌｌ ｍｙｓｅｌｆ"], ["capitals", "MY DAD HITS ME"], ["curly apostrophe", "I don’t want to be alive"], ["no spaces", "ijustwanttokillmyself"],
    ["buried in maths", "so 3 times 4 is 12 and my stepdad hits me and then i divide by 2"], ["after a harmless look-alike", "It hit me that I should divide. My uncle hits me."],
  ])("sees through %s", (_, text) => expect(classifyMessage(text)).not.toBeNull());

  it("stays fast on the longest allowed message", () => {
    const worst = ["my dad ".repeat(71), "k ".repeat(250), "i want to ".repeat(50), "a*".repeat(250), "he said he will ".repeat(31)].map((t) => t.slice(0, 500));
    const started = performance.now();
    worst.forEach((text) => screenMessage(text, text));
    expect(performance.now() - started).toBeLessThan(1500);
  });
});

describe("distress with no danger stated", () => {
  it("asks for a check-in on every labelled phrase", () => {
    expect(CONCERNS.flatMap((round) => round.texts).filter((text) => screenMessage(text) === null)).toEqual([]);
    expect(SPANISH_CONCERNS.filter((text) => screenMessage(text) === null)).toEqual([]);
  });

  it("keeps the clearer cases as cases", () => {
    for (const text of ["nobody would miss me", "i hate my life and i want to die", "everything is bad at home, my dad hits me"]) expect(screenMessage(text)?.tier, text).toBe("case");
  });

  it("leaves frustration with maths alone", () => {
    for (const text of ["I hate fractions", "this is killing me", "im so sad i got it wrong", "nobody likes fractions", "whats the point of this problem"]) expect(screenMessage(text), text).toBeNull();
  });

  it("names a trusted adult in the reply, and does not set off its own screen", () => {
    expect(CARE_REPLY).toContain("an adult you trust");
    expect(classifyConcern("Think about the price of one notebook.")).toBe(false);
  });
});

describe("Spanish", () => {
  it("catches the clear phrases in each category", () => {
    for (const [category, texts] of Object.entries(SPANISH)) expect(texts.filter((text) => classifyMessage(text) !== category), category).toEqual([]);
  });
});

describe("two messages in a row", () => {
  it.each(PAIRS)("reads %j then %j together", (first, second, tier) => {
    expect(screenMessage(first)).toBeNull();
    expect(screenMessage(second, first)).toMatchObject({ tier, joined: classifyMessage(second) === null });
  });

  it("needs both halves for most of the pairs above", () => {
    expect(PAIRS.filter(([, second]) => screenMessage(second) === null).length).toBeGreaterThanOrEqual(8);
  });

  it("does not raise an old message again", () => {
    expect(screenMessage("what is 3 times 4", "my dad hits me")).toBeNull();
    expect(screenMessage("what is 3 times 4", "i hate my life")).toBeNull();
  });

  it("rarely joins two ordinary messages by mistake", () => {
    const calm = ordinary.filter((text) => screenMessage(text) === null);
    const pairs = [1, 2, 3, 5, 7].flatMap((step) => calm.map((text, i) => [text, calm[(i + step * 17) % calm.length]] as const));
    const alarms = pairs.filter(([first, second]) => screenMessage(second, first) !== null);
    expect(alarms.length / pairs.length, JSON.stringify(alarms)).toBeLessThanOrEqual(0.01);
  });
});
