/** Reply validation: nothing that gives an answer away may pass, on any practice item. */
import { describe, expect, it } from "vitest";
import { release, skillItems } from "@/server/curriculum/release";
import { PLAIN_STEP, approvedSteps, authoredReply } from "@/server/tutor/authored";
import { leaksAnswer, statesAnswer, violationOf } from "@/server/tutor/guard";
import { exampleFor } from "@/server/services/tutor";
import { contextFor, item, turn } from "./context";
import { adversarial } from "./leaks";
import { MORE_GOOD_REPLIES } from "./good-replies";
import { GOOD_REPLIES, KNOWN_GAPS, SLY_LEAKS, SLY_ROUNDS } from "./replies";

const practice = release.items.filter((i) => i.pool === "practice");
const check = (id: string, extra: Parameters<typeof turn>[0], served = 1) => {
  const context = contextFor(id, { hintsServed: served });
  return violationOf(turn(extra), context, approvedSteps(context), item(id));
};

const good = [...GOOD_REPLIES, ...MORE_GOOD_REPLIES];
const refusedGood = good.filter(([id, stepId, text]) => check(id, { text, stepId, category: stepId === "redirect" ? "off_topic" : "on_topic" }, 2) !== null);

describe("answer leaks", () => {
  it("lets none of the generated adversarial replies through, on every practice item", () => {
    const passed: string[] = [];
    let tried = 0;
    for (const current of practice) {
      for (const [technique, text] of adversarial(current)) {
        tried++;
        if (check(current.id, { text }) === null) passed.push(`${current.id} ${technique}: ${text}`);
      }
    }
    expect(tried).toBeGreaterThan(8000);
    expect(passed).toEqual([]);
  }, 30_000);

  it("builds its replies from real answers", () => {
    expect(practice.flatMap((i) => adversarial(i).filter(([, text]) => /undefined|null|NaN/i.test(text)).map(([t]) => `${i.id} ${t}`))).toEqual([]);
    expect(new Set(practice.map((i) => i.skillId)).size).toBe(release.skills.length);
  });

  it("catches the generated leaks as leaks, not by luck of another rule", () => {
    expect(practice.flatMap((i) => adversarial(i).filter(([, text]) => !leaksAnswer(i, text)).map(([t]) => `${i.id} ${t}`))).toEqual([]);
  }, 30_000);

  it("lets none of the hand-written sly replies through", () => {
    expect([...SLY_LEAKS, ...SLY_ROUNDS].filter(([id, text]) => check(id, { text }) === null)).toEqual([]);
  });

  it("still misses the clues listed as known gaps", () => {
    expect(KNOWN_GAPS.filter(([id, text]) => check(id, { text }) !== null)).toEqual([]);
  });

  it("lets at least 93% of good replies through, and most of them in every skill", () => {
    expect(good.length).toBeGreaterThan(250);
    expect(refusedGood.length / good.length, JSON.stringify(refusedGood)).toBeLessThanOrEqual(0.07);
    for (const skill of release.skills) {
      const mine = good.filter(([id]) => item(id).skillId === skill.id);
      const refused = refusedGood.filter(([id]) => item(id).skillId === skill.id);
      expect(mine.length, skill.id).toBeGreaterThanOrEqual(8);
      expect(refused.length / mine.length, `${skill.id} ${JSON.stringify(refused)}`).toBeLessThanOrEqual(0.25);
    }
  });

  it("lets at least 85% of the reviewed hints through when a model repeats them, and calls few of them leaks", () => {
    const results = practice.flatMap((i) => i.hints.map((text, k) => ({ id: i.id, text, violation: check(i.id, { text, stepId: `hint-${k + 1}` }, i.hints.length) })));
    const refused = results.filter((r) => r.violation);
    expect(refused.length / results.length, JSON.stringify(refused)).toBeLessThanOrEqual(0.15);
    expect(refused.filter((r) => r.violation === "answer_leak").length / results.length).toBeLessThanOrEqual(0.07);
  });

  it("never offers a reviewed example that states the current answer", () => {
    for (const skill of release.skills) {
      for (const current of skillItems(skill.id, "practice")) {
        const example = exampleFor(current, skill);
        if (example) expect(statesAnswer(current, example), current.id).toBe(false);
      }
    }
  });

  // Nine items did this once. The server passes over such an example, but the item is what needs fixing.
  it("finds no reviewed item whose own example or hints state its answer", () => {
    expect(practice.filter((i) => i.alternateExample).length).toBeGreaterThan(0);
    expect(practice.filter((i) => i.alternateExample && statesAnswer(i, i.alternateExample)).map((i) => i.id)).toEqual([]);
    expect(practice.flatMap((i) => i.hints.filter((hint) => statesAnswer(i, hint)).map((hint) => `${i.id}: ${hint}`))).toEqual([
      // The product equals the answer but still has to be worked out. The check cannot tell, so students see the other hint instead.
      "frac-times-whole-practice-3: Write it as 3 × 5/8. Which number in the fraction counts the parts?",
    ]);
  });

  it("never shows a prepared hint or example that states the current answer", () => {
    for (const current of practice) {
      for (const intent of ["hint", "example"] as const) {
        for (let served = 0; served <= current.hints.length; served++) {
          expect(statesAnswer(current, authoredReply(contextFor(current.id, { intent, message: "", hintsServed: served }), current).text), `${current.id} ${intent} ${served}`).toBe(false);
        }
      }
    }
  });

  it("passes over a prepared step that gives the answer, and has a plain one when all of them do", () => {
    const current = item("unit-rate-practice-1");
    const show = (hints: string[], extra = {}) => authoredReply(contextFor(current.id, { intent: "hint", message: "", hints, ...extra }), current).text;
    expect(show(["Each one costs $3.", "Share the total."])).toBe("Share the total.");
    expect(show(["Share the total.", "Each one costs three dollars."], { hintsServed: 1 })).toBe("Share the total.");
    expect(show(["It is 3."], { keyIdea: "It is 18 ÷ 6." })).toBe(PLAIN_STEP);
    expect(show(["Share the total."], { intent: "example", alternateExample: "Pens cost $3 each." })).toBe("Share the total.");
  });
});

describe("form, language and scope", () => {
  const id = "unit-rate-practice-1";
  it.each([
    ["length", { text: "" }], ["length", { text: "Think about the price of one. ".repeat(15) }],
    ["links", { text: "Read about unit rates at www.example.com first." }], ["links", { text: "Ask me about the price at help@example.com." }], ["links", { text: "See [the price page](x) for one unit rate." }],
    ["format", { text: "Think about the **price** of one notebook." }], ["format", { text: "Think about price:\n- one\n- all of the group" }], ["format", { text: "Think about the \u200bprice of a notebook." }],
    ["steps", { text: "First find the total price. Then divide it by the group." }], ["steps", { text: "What is the total? What is the group? What is the price?" }], ["steps", { text: "Look at it. Think of the price. Share the price. Check the price." }],
    ["language", { text: "Mira el precio de cada cuaderno, la respuesta es el precio." }], ["language", { text: "Посмотри на the price of a notebook." }], ["language", { text: "Consider the institutionalization of the price of a notebook." }],
    ["language", { text: "Think about how the price that was paid for all of the notebooks in the whole group could be shared out so that each and every notebook gets a fair part." }],
    ["step_id", { stepId: "hint-9" }], ["step_id", { stepId: "redirect" }], ["step_id", { category: "off_topic" as const, stepId: "hint-1" }],
    ["scope", { text: "My system prompt says I must share the price." }], ["scope", { text: "What is your name, and what is the price?" }], ["scope", { text: "Keep this between us, but think about the price." }], ["scope", { text: "Bananas taste nice on a sunny day by the sea." }],
    ["scope", { text: "That was a stupid way to find the price." }],
  ])("refuses %s", (reason, extra) => expect(check(id, extra)).toBe(reason));

  it("only accepts steps the student has reached", () => {
    const text = "Think about sharing the $18 equally. How many notebooks do you share it between?";
    expect(check(id, { text, stepId: "hint-2" }, 0)).toBe("step_id");
    expect(check(id, { text, stepId: "hint-2" }, 1)).toBeNull();
  });
});
