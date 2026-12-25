"use client";

import { useRef, useState } from "react";
import type { AssignBody, AssignResult } from "@/domain/contracts";
import { api, ApiError } from "@/lib/api";
import { newRequestId } from "@/lib/format";

/** Sends an assignment. One key per distinct request, so retrying the same assignment can never create it twice. */
export function useAssign(classId: string) {
  const attempt = useRef<{ signature: string; key: string }>(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string>();

  async function assign(body: Omit<AssignBody, "idempotencyKey">): Promise<AssignResult | undefined> {
    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: newRequestId() };
    setBusy(true);
    setProblem(undefined);
    try {
      const result = await api.assign(classId, { ...body, idempotencyKey: attempt.current.key });
      attempt.current = undefined;
      return result;
    } catch (e) {
      setProblem(e instanceof ApiError ? e.message : "Could not reach the server. Trying again will not create a duplicate.");
      return undefined;
    } finally {
      setBusy(false);
    }
  }
  return { assign, busy, problem, clear: () => setProblem(undefined) };
}
