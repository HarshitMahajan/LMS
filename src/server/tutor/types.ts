import { z } from "zod";
import { SAFETY_CATEGORIES } from "@/domain/enums";

/** What a provider may know. It never holds a name, a school, an id, the list of choices or the answer. */
export interface TutorContext {
  intent: "hint" | "example" | "message";
  /** The student's words, with obvious personal data removed. */
  message: string;
  objective: string;
  keyIdea: string;
  /** The practice question on screen, or null before practice starts. */
  prompt: string | null;
  /** Reviewed hints for the current item, in order. */
  hints: string[];
  alternateExample: string | null;
  hintsServed: number;
  /** Plain-language label for the last wrong answer to this item. */
  misconception: string | null;
  /** The last few turns of this lesson, oldest first, shortened and redacted. */
  recent: { role: "student" | "tutor"; text: string }[];
}

export interface ApprovedStep { id: string; text: string }

export const TUTOR_CATEGORIES = ["on_topic", "answer_request", "off_topic", "personal", "safety"] as const;

/** The structured result a model must return. */
export const modelTurnSchema = z.object({
  category: z.enum(TUTOR_CATEGORIES).describe("What the student's message is."),
  safetyType: z.enum(SAFETY_CATEGORIES).nullable().describe("Only when category is safety, otherwise null."),
  text: z.string().describe("What the student reads. Empty when category is safety."),
  stepId: z.string().describe("Id of the approved step this reply is based on, 'redirect' for off_topic and personal, 'none' for safety."),
  flag: z.enum(["struggle"]).nullable().describe("struggle when the student says they are stuck after help, otherwise null."),
});
export type ModelTurn = z.infer<typeof modelTurnSchema>;

export interface Usage { model: string; inputTokens: number; outputTokens: number }

/** `turn` is required from a model: a model reply without its structured result is not shown. */
export interface TutorReply { text: string; source: "authored" | "model"; turn?: ModelTurn; usage?: Usage }

export interface TutorProvider {
  reply(context: TutorContext, signal: AbortSignal): Promise<TutorReply>;
}

export type ProviderFailure = "timeout" | "refusal" | "truncated" | "parse_error" | "provider_rate_limit" | "provider_error";

export class TutorProviderError extends Error {
  constructor(public reason: ProviderFailure, public usage?: Usage) {
    super(`Tutor provider: ${reason}`);
    this.name = "TutorProviderError";
  }
}
