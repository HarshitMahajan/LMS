import { describe, expect, it } from "vitest";
import type { AssignmentRow } from "@/domain/contracts";
import { batchAssignments } from "./assignment-batches";

const row = (studentId: string, dueDate: string | null, createdAt = "2026-03-01T10:00:05Z"): AssignmentRow => ({
  id: `a:${studentId}`, studentId, studentName: studentId, type: "placement", skill: null, dueDate, createdAt, overrideReason: null, overdue: false,
});

describe("open assignment batches", () => {
  it("joins the same work and splits on due date", () => {
    const batches = batchAssignments([row("ana", null), row("ben", "2026-03-09"), row("cy", "2026-03-09"), row("dee", "2026-03-04")]);
    expect(batches.map((b) => [b.dueDate, b.rows.map((r) => r.studentId)])).toEqual([["2026-03-04", ["dee"]], ["2026-03-09", ["ben", "cy"]], [null, ["ana"]]]);
  });
  it("keeps separately created work apart", () => {
    expect(batchAssignments([row("ana", null), row("ana", null, "2026-03-02T10:00:00Z")])).toHaveLength(2);
  });
});
