import { describe, expect, it } from "vitest";
import { prerequisiteLevels } from "./levels";

const ids = (levels: { id: string }[][]) => levels.map((l) => l.map((s) => s.id));

describe("prerequisiteLevels", () => {
  it("orders by prerequisite depth regardless of input order", () => {
    const skills = [{ id: "c", prerequisites: ["b"] }, { id: "a", prerequisites: [] }, { id: "b", prerequisites: ["a"] }];
    expect(ids(prerequisiteLevels(skills))).toEqual([["a"], ["b"], ["c"]]);
  });
  it("terminates on a cycle and keeps every skill", () => {
    const skills = [{ id: "a", prerequisites: ["b"] }, { id: "b", prerequisites: ["a"] }];
    expect(ids(prerequisiteLevels(skills)).flat().sort()).toEqual(["a", "b"]);
  });
});
