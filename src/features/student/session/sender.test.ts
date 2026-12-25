import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/lib/api";
import { createSender, RETRY_MS, type SenderState } from "./sender";

function setup() {
  let n = 0;
  const online = new Set<() => void>();
  const seen: { state?: SenderState } = {};
  const reload = vi.fn(async () => {});
  const sender = createSender({
    newId: () => `id-${++n}`, reload, onChange: (state) => { seen.state = state; },
    onOnline: (cb) => { online.add(cb); return () => online.delete(cb); },
  });
  return { sender, seen, reload, online };
}
/** Fails with the given errors in turn, then succeeds. */
const flaky = (...errors: unknown[]) => vi.fn(async (id: string) => {
  if (errors.length) throw errors.shift();
  return `saved ${id}`;
});
const lost = () => new TypeError("Failed to fetch");
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe("sending an answer", () => {
  it("keeps an unsent answer and repeats it with the same request id", async () => {
    const { sender, seen } = setup();
    const send = flaky(lost(), new ApiError(503, "down"));
    const done = sender.run("a", send);
    await settle();
    expect(seen.state).toMatchObject({ pending: null, failure: { key: "a", waiting: true } });
    await vi.advanceTimersByTimeAsync(RETRY_MS[0]);
    expect(send).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(RETRY_MS[1]);
    expect(await done).toBe("saved id-1");
    expect(send.mock.calls).toEqual([["id-1"], ["id-1"], ["id-1"]]);
    expect(seen.state).toEqual({ pending: null, failure: null, conflict: false });
  });

  it("sends at once when the device is back online or the student asks", async () => {
    const { sender, online } = setup();
    const send = flaky(lost(), lost());
    const done = sender.run("a", send);
    await settle();
    [...online].forEach((cb) => cb());
    await settle();
    sender.retry();
    expect(await done).toBe("saved id-1");
    expect(online.size).toBe(0);
  });

  it("does not send twice when the same button is pressed while waiting", async () => {
    const { sender } = setup();
    const send = flaky(lost());
    const first = sender.run("a", send);
    await settle();
    expect(await sender.run("a", send)).toBeUndefined();
    expect(await first).toBe("saved id-1");
    expect(send).toHaveBeenCalledTimes(2);
  });

  it("lets a different answer replace the waiting one", async () => {
    const { sender } = setup();
    const old = flaky(lost());
    const first = sender.run("a", old);
    await settle();
    expect(await sender.run("b", flaky())).toBe("saved id-2");
    expect(await first).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(old).toHaveBeenCalledTimes(1);
  });

  it("reloads on a conflict and does not repeat a refusal", async () => {
    const { sender, seen, reload } = setup();
    expect(await sender.run("a", flaky(new ApiError(409, "moved on")))).toBeUndefined();
    expect(reload).toHaveBeenCalledOnce();
    expect(seen.state).toMatchObject({ conflict: true, failure: null });
    await sender.run("b", flaky(new ApiError(403, "No access")));
    expect(seen.state).toMatchObject({ conflict: false, failure: { message: "No access", waiting: false } });
  });

  it("keeps waiting when messages are cleared and stops when the page goes away", async () => {
    const { sender, seen } = setup();
    const send = flaky(lost());
    const done = sender.run("a", send);
    await settle();
    sender.reset();
    expect(seen.state?.failure?.waiting).toBe(true);
    sender.stop();
    expect(await done).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(send).toHaveBeenCalledTimes(1);
  });
});
