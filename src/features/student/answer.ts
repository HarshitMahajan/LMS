import type { StudentItem } from "@/domain/contracts";
import type { ResponseType } from "@/domain/enums";

export type ParsedAnswer = { ok: true; value: string } | { ok: false; message: string };

/** Turns what the student typed into the contract's answer format, or explains what to fix. */
export function parseAnswer(type: ResponseType, raw: string): ParsedAnswer {
  const text = raw.trim();
  if (type === "multiple_choice") return text ? { ok: true, value: text } : { ok: false, message: "Choose one answer first." };
  if (!text) return { ok: false, message: "Type an answer first." };
  if (text.length > 40) return { ok: false, message: "That answer is too long." };

  if (type === "whole_number") {
    const digits = text.replace(/,/g, "");
    return /^\d+$/.test(digits)
      ? { ok: true, value: String(BigInt(digits)) }
      : { ok: false, message: "Use a whole number, such as 12. No words, decimals or fractions." };
  }

  const match = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
  if (!match) return { ok: false, message: "Write a fraction as top number, slash, bottom number, such as 3/4." };
  if (BigInt(match[2]) === BigInt(0)) return { ok: false, message: "The bottom number of a fraction cannot be 0." };
  return { ok: true, value: `${match[1]}/${match[2]}` };
}

/** Readable form of a saved answer: the choice label for multiple choice, the text otherwise. */
export function answerLabel(item: StudentItem | undefined, value: string) {
  return item?.choices?.find((c) => c.id === value)?.label ?? value;
}
