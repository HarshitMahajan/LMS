/** Reviewed help. It is used whenever there is no model, and whenever a model reply is not good enough. */
import { statesAnswer, type GuardedItem } from "./guard";
import type { ApprovedStep, TutorContext, TutorReply } from "./types";

/** Shown only if every reviewed step for a question gives its answer away. */
export const PLAIN_STEP = "Read the question again slowly. What do you know already, and what is it asking you to find?";

/**
 * One step at a time: the next hint on the ladder, staying on the last one, or a different example.
 * Reviewed text is not trusted blindly: a step that states the answer to `item` is passed over for the nearest one that does not.
 */
export function authoredReply(context: TutorContext, item: GuardedItem | null): TutorReply {
  const safe = (text: string | null | undefined): text is string => !!text && !(item && statesAnswer(item, text));
  const wantsExample = context.intent === "example" || (context.intent === "message" && /\b(example|another way|show me)\b/i.test(context.message));
  if (wantsExample && safe(context.alternateExample)) return { text: context.alternateExample, source: "authored" };
  const at = Math.min(context.hintsServed, context.hints.length - 1);
  const ladder = [...context.hints.slice(Math.max(at, 0)), ...context.hints.slice(0, Math.max(at, 0)).reverse(), context.keyIdea];
  return { text: ladder.find(safe) ?? PLAIN_STEP, source: "authored" };
}

/** The steps a reply may use now: hints already reached plus the next one, never the ones after it. */
export function approvedSteps(context: TutorContext): ApprovedStep[] {
  return [
    { id: "key-idea", text: context.keyIdea },
    ...(context.alternateExample ? [{ id: "example", text: context.alternateExample }] : []),
    ...context.hints.slice(0, context.hintsServed + 1).map((text, i) => ({ id: `hint-${i + 1}`, text })),
  ];
}
