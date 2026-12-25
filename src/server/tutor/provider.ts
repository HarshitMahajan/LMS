/**
 * Tutor boundary. `tutorTurn` asks the active provider for one turn and decides what the student may see.
 * A provider receives lesson context only, never identity, school data or answer keys.
 */
import type { SafetyCategory } from "@/domain/enums";
import { approvedSteps, authoredReply } from "./authored";
import { violationOf, type GuardedItem, type Violation } from "./guard";
import { providerFromEnv } from "./model";
import { classifyMessage } from "./safety";
import { TutorProviderError, type ModelTurn, type ProviderFailure, type TutorContext, type TutorProvider, type Usage } from "./types";

export type { TutorContext, TutorProvider, TutorReply } from "./types";

export const authoredProvider: TutorProvider = { reply: async (context) => authoredReply(context, null) };

let override: TutorProvider | null = null;
let fromEnv: TutorProvider | undefined;
export const getTutorProvider = (): TutorProvider => override ?? (fromEnv ??= providerFromEnv() ?? authoredProvider);
/** Replaces the provider chosen from the environment; null restores it. */
export const setTutorProvider = (next: TutorProvider | null) => {
  override = next;
};

export const TIMEOUT_MS = 4000;

export type FallbackReason = ProviderFailure | "session_cap" | "output_safety" | `rejected_${Violation}`;

/** Operational facts about one turn. No text, category or identity. */
export interface TurnMetrics { fallbackReason: FallbackReason | null; latencyMs: number; model: string | null; inputTokens: number; outputTokens: number }

export type TurnOutcome =
  | { kind: "reply"; text: string; source: "authored" | "model"; /** Whether this used up a step of the hint ladder. */ advances: boolean; flag: ModelTurn["flag"]; metrics: TurnMetrics }
  | { kind: "safety"; category: SafetyCategory; metrics: TurnMetrics };

const metrics = (fallbackReason: FallbackReason | null, latencyMs: number, usage?: Usage): TurnMetrics => ({
  fallbackReason, latencyMs, model: usage?.model ?? null, inputTokens: usage?.inputTokens ?? 0, outputTokens: usage?.outputTokens ?? 0,
});

/** The reviewed hint, recorded with why a model reply was not used. */
export function authoredTurn(context: TutorContext, item: GuardedItem, fallbackReason: FallbackReason | null, latencyMs = 0, usage?: Usage): TurnOutcome {
  return { kind: "reply", ...authoredReply(context, item), advances: true, flag: null, metrics: metrics(fallbackReason, latencyMs, usage) };
}

/** Falls back to the reviewed hint when a provider fails, is slow, breaks a rule or gives away the answer. */
export async function tutorTurn(context: TutorContext, item: GuardedItem, timeoutMs = TIMEOUT_MS): Promise<TurnOutcome> {
  const started = performance.now();
  const elapsed = () => Math.round(performance.now() - started);
  const abort = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    // The race also covers a provider that ignores the abort signal.
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(new TutorProviderError("timeout"));
        abort.abort();
      }, timeoutMs);
    });
    const { source, turn, usage } = await Promise.race([getTutorProvider().reply(context, abort.signal), timeout]);
    // Chosen again here, because only this side knows the answer that must not be shown.
    if (source === "authored") return authoredTurn(context, item, null, elapsed(), usage);
    if (!turn) return authoredTurn(context, item, "parse_error", elapsed(), usage);
    if (turn.category === "safety") return { kind: "safety", category: turn.safetyType ?? "other", metrics: metrics(null, elapsed(), usage) };

    const concern = classifyMessage(turn.text);
    if (concern) {
      // Talk of harm in a reply to a child's own words means those words need an adult. A button press has no words to pass on.
      return context.intent === "message"
        ? { kind: "safety", category: concern, metrics: metrics("output_safety", elapsed(), usage) }
        : authoredTurn(context, item, "output_safety", elapsed(), usage);
    }
    const violation = violationOf(turn, context, approvedSteps(context), item);
    if (violation) return authoredTurn(context, item, `rejected_${violation}`, elapsed(), usage);
    return { kind: "reply", text: turn.text.trim(), source: "model", advances: turn.stepId !== "redirect", flag: turn.flag, metrics: metrics(null, elapsed(), usage) };
  } catch (error) {
    const known = error instanceof TutorProviderError ? error : null;
    return authoredTurn(context, item, known?.reason ?? "provider_error", elapsed(), known?.usage);
  } finally {
    clearTimeout(timer);
  }
}
