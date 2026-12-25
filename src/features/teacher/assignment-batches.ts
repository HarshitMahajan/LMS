import type { AssignmentRow } from "@/domain/contracts";

export interface AssignmentBatch { key: string; title: string; dueDate: string | null; overdue: boolean; createdAt: string; rows: AssignmentRow[] }

/** Puts students who share the same work and due date in one entry, soonest due first and undated last. */
export function batchAssignments(rows: AssignmentRow[]): AssignmentBatch[] {
  const batches = new Map<string, AssignmentBatch>();
  for (const row of rows) {
    const key = JSON.stringify([row.type, row.skill?.id ?? null, row.dueDate, row.createdAt.slice(0, 16)]);
    const batch = batches.get(key) ?? {
      key, title: row.skill?.title ?? "Placement check", dueDate: row.dueDate, overdue: row.overdue, createdAt: row.createdAt, rows: [],
    };
    batch.rows.push(row);
    batches.set(key, batch);
  }
  return [...batches.values()].sort((a, b) => (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || b.createdAt.localeCompare(a.createdAt));
}
