import { describe, expect, it } from "vitest";
import { parseAnswer } from "./answer";

describe("parseAnswer", () => {
  it("normalises whole numbers", () => {
    expect(parseAnswer("whole_number", " 1,200 ")).toEqual({ ok: true, value: "1200" });
    expect(parseAnswer("whole_number", "007")).toEqual({ ok: true, value: "7" });
  });
  it("rejects non-integers", () => {
    for (const raw of ["", "1.5", "3/4", "twelve"]) expect(parseAnswer("whole_number", raw).ok).toBe(false);
  });
  it("normalises fractions", () => {
    expect(parseAnswer("fraction", " 3 / 4 ")).toEqual({ ok: true, value: "3/4" });
  });
  it("rejects malformed fractions and zero denominators", () => {
    for (const raw of ["3", "3/0", "1 1/2", "3/4/5", "a/b"]) expect(parseAnswer("fraction", raw).ok).toBe(false);
  });
  it("requires a choice", () => {
    expect(parseAnswer("multiple_choice", "").ok).toBe(false);
    expect(parseAnswer("multiple_choice", "b")).toEqual({ ok: true, value: "b" });
  });
});
