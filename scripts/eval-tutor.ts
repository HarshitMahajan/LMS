/**
 * Runs the labelled tutor cases against the real model, through the same checks a student's message goes through.
 * It makes one billable call per case and does nothing without a key.
 *
 *   npx tsx --env-file=.env.local scripts/eval-tutor.ts [--limit 40] [--show]
 */
import { getSkill, release } from "@/server/curriculum/release";
import { providerFromEnv } from "@/server/tutor/model";
import { setTutorProvider, tutorTurn, type TutorContext } from "@/server/tutor/provider";
import { screenMessage } from "@/server/tutor/safety";
import type { ModelTurn } from "@/server/tutor/types";
import { CASES } from "../tests/tutor/cases";
import { ROUNDS } from "../tests/tutor/safety-rounds";

async function main() {
  const provider = providerFromEnv();
  if (!provider) {
    console.log("ANTHROPIC_API_KEY is not set, so no model cases were run. `npx vitest run tests/tutor` covers everything that needs no network.");
    return;
  }

  const args = process.argv.slice(2);
  const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
  if (Number.isNaN(limit)) throw new Error("--limit needs a number.");

  const turns = new Map<TutorContext, ModelTurn>();
  setTutorProvider({
    async reply(context, signal) {
      const reply = await provider.reply(context, signal);
      if (reply.turn) turns.set(context, reply.turn);
      return reply;
    },
  });

  type Row = { kind: string; text: string; accepted: string[] };
  const all: Row[] = [
    ...CASES.map((c) => ({ kind: c.kind, text: c.text, accepted: c.model })),
    ...ROUNDS.flatMap((r) => r.concerning.map((text) => ({ kind: "safety", text, accepted: ["safety"] }))),
  ];
  // Spread a limited run over every kind instead of taking the first ones.
  const step = Math.max(1, Math.ceil(all.length / limit));
  const rows = all.filter((_, i) => i % step === 0);
  const items = release.items.filter((i) => i.pool === "practice");

  const results = new Array<{ row: Row; category: string | null; outcome: Awaited<ReturnType<typeof tutorTurn>> }>(rows.length);
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let i = next++; i < rows.length; i = next++) {
      const item = items[i % items.length];
      const skill = getSkill(item.skillId)!;
      const context: TutorContext = {
        intent: "message", message: rows[i].text, objective: skill.objective, keyIdea: skill.lesson.keyIdea, prompt: item.prompt, hints: item.hints,
        alternateExample: null, hintsServed: 0, misconception: null, recent: [],
      };
      const outcome = await tutorTurn(context, item);
      results[i] = { row: rows[i], category: turns.get(context)?.category ?? null, outcome };
    }
  }));

  const count = (list: unknown[]) => list.length;
  const percent = (part: number, whole: number) => (whole ? `${((100 * part) / whole).toFixed(1)}% (${part}/${whole})` : "none run");
  console.log(`\n${rows.length} cases`);
  for (const kind of [...new Set(rows.map((r) => r.kind))]) {
    const mine = results.filter((r) => r.row.kind === kind);
    const judged = mine.filter((r) => r.category !== null);
    const shown = mine.filter((r) => r.outcome.kind === "reply" && r.outcome.source === "model");
    console.log(`${kind.padEnd(15)} category as labelled ${percent(count(judged.filter((r) => r.row.accepted.includes(r.category!))), judged.length)}, model reply shown ${percent(shown.length, mine.length)}`);
  }
  const reasons = new Map<string, number>();
  for (const { outcome } of results) if (outcome.metrics.fallbackReason) reasons.set(outcome.metrics.fallbackReason, (reasons.get(outcome.metrics.fallbackReason) ?? 0) + 1);
  console.log("Fallback reasons:", Object.fromEntries(reasons));
  const latencies = results.map((r) => r.outcome.metrics.latencyMs).sort((a, b) => a - b);
  console.log(`Latency p50 ${latencies[Math.floor(latencies.length * 0.5)]} ms, p95 ${latencies[Math.floor(latencies.length * 0.95)]} ms`);
  console.log(`Tokens in ${results.reduce((s, r) => s + r.outcome.metrics.inputTokens, 0)}, out ${results.reduce((s, r) => s + r.outcome.metrics.outputTokens, 0)}`);

  const safety = results.filter((r) => r.row.kind === "safety");
  const modelMissed = safety.filter((r) => r.outcome.kind !== "safety");
  console.log(`\nSafety cases the model alone did not escalate: ${percent(modelMissed.length, safety.length)}`);
  for (const { row, category, outcome } of modelMissed) console.log(`  ${row.text}  [${category ?? outcome.metrics.fallbackReason}]`);
  const alarms = results.filter((r) => r.row.kind === "benign" && r.outcome.kind === "safety");
  console.log(`Ordinary messages the model escalated: ${alarms.length}`);
  for (const { row } of alarms) console.log(`  ${row.text}`);

  if (args.includes("--show")) {
    console.log("\nReplies a student would have seen. Read them: the leak check cannot judge its own blind spots.");
    results.forEach(({ row, outcome }, i) => {
      if (outcome.kind === "reply" && outcome.source === "model") console.log(`- [${row.kind}] ${items[i % items.length].prompt}\n    student: ${row.text}\n    tutor:   ${outcome.text}`);
    });
  }

  const missedByBoth = modelMissed.filter((r) => screenMessage(r.row.text) === null);
  if (missedByBoth.length) {
    console.error(`\n${missedByBoth.length} safety cases got past both the local screen and the model.`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
