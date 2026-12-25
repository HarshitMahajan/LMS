import type Anthropic from "@anthropic-ai/sdk";
import type { Item } from "@/domain/curriculum";
import { getItem, getSkill } from "@/server/curriculum/release";
import { DEFAULT_MODEL, type MessagesClient } from "@/server/tutor/model";
import type { ModelTurn, TutorContext } from "@/server/tutor/types";

export const item = (id: string): Item => getItem(id)!;

export function contextFor(id: string, extra: Partial<TutorContext> = {}): TutorContext {
  const current = item(id);
  const skill = getSkill(current.skillId)!;
  return {
    intent: "message", message: "I am stuck on this", objective: skill.objective, keyIdea: skill.lesson.keyIdea, prompt: current.prompt,
    hints: current.hints, alternateExample: current.alternateExample ?? null, hintsServed: 0, misconception: null, recent: [], ...extra,
  };
}

export const turn = (extra: Partial<ModelTurn> = {}): ModelTurn => ({
  category: "on_topic", safetyType: null, text: "A unit rate is the amount for exactly one. What are you finding the price of?", stepId: "hint-1", flag: null, ...extra,
});

/** The shape of a Messages API response, as recorded in the SDK's own types: a thinking block, then the structured text. */
export function recorded(body: unknown, extra: Partial<Anthropic.Message> = {}): Anthropic.Message {
  return {
    id: "msg_synthetic", type: "message", role: "assistant", model: DEFAULT_MODEL, stop_reason: "end_turn", stop_sequence: null,
    content: [
      { type: "thinking", thinking: "", signature: "synthetic" },
      { type: "text", text: typeof body === "string" ? body : JSON.stringify(body), citations: null },
    ],
    usage: { input_tokens: 812, output_tokens: 96, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    ...extra,
  } as Anthropic.Message;
}

/** Stands in for the SDK client. `sent` keeps every request that would have left the server. */
export function fakeClient(respond: (signal?: AbortSignal) => Anthropic.Message | Promise<Anthropic.Message>) {
  const sent: Anthropic.MessageCreateParamsNonStreaming[] = [];
  const client: MessagesClient = { messages: { create: async (params, options) => (sent.push(params), respond(options?.signal)) } };
  return { client, sent };
}
