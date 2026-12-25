import { describe, expect, it } from "vitest";
import { parseAnswer } from "./answer";

describe("parseAnswer", () => {
  it("normalises fraction spacing", () => expect(parseAnswer("fraction", " 3 / 4 ")).toEqual({ value: "3/4" }));
  it("rejects a zero denominator", () => expect(parseAnswer("fraction", "3/0")).toHaveProperty("error"));
  it("rejects decimals for whole numbers", () => expect(parseAnswer("whole_number", "1.5")).toHaveProperty("error"));
  it("requires a choice", () => expect(parseAnswer("multiple_choice", "")).toEqual({ error: "Choose an answer first." }));
});
