import type { StudentItem } from "@/domain/contracts";

/** Returns the normalised answer, or a message explaining the expected format. */
export function parseAnswer(type: StudentItem["responseType"], raw: string): { value: string } | { error: string } {
  const value = raw.trim().replace(/\s*\/\s*/, "/");
  if (!value) return { error: type === "multiple_choice" ? "Choose an answer first." : "Type an answer first." };
  if (value.length > 40) return { error: "That answer is too long." };
  if (type === "whole_number" && !/^-?\d+$/.test(value)) return { error: "Use a whole number, such as 12." };
  if (type === "fraction" && !/^-?\d+(\/0*[1-9]\d*)?$/.test(value)) return { error: "Use a fraction such as 3/4, or a whole number." };
  return { value };
}
