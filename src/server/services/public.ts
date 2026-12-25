/** Anonymous pages: free practice and the adult school inquiry. No account, no tracking. */
import type { z } from "zod";
import type { PracticeCheck, PracticeIndex, PracticeSet, inquiryBody, inquiryResultSchema } from "@/domain/contracts";
import { isCorrect, isWellFormed } from "@/domain/rules/answers";
import { publicItem, publicSet, publicSets } from "../curriculum/public";
import { refreshCurriculum } from "../curriculum/registry";
import { UNKNOWN_ADDRESS } from "../auth";
import { inquiryEmailConfigured } from "../email";
import { HttpError } from "../errors";
import { getRepository } from "../store";
import { newId, nowIso } from "../util";

type InquiryResult = z.infer<typeof inquiryResultSchema>;

/** These pages are anonymous, so they do not pass through `withUser`, which does this for everyone else. */
const current = () => refreshCurriculum(getRepository());

function find(slug: string) {
  const set = publicSet(slug);
  if (!set) throw new HttpError(404, "That practice set was not found.");
  return set;
}

export async function practiceIndex(): Promise<PracticeIndex> {
  await current();
  return publicSets().map((s) => ({ slug: s.slug, title: s.skill.title, standard: s.skill.standard, grade: s.skill.grade, questionCount: s.items.length }));
}

export async function practiceSet(slug: string): Promise<PracticeSet> {
  await current();
  const { skill, items } = find(slug);
  return {
    slug, title: skill.title, standard: skill.standard, grade: skill.grade, objective: skill.objective,
    items: items.map((i) => ({ id: i.id, prompt: i.prompt, responseType: i.responseType, ...(i.choices ? { choices: i.choices } : {}) })),
  };
}

export async function checkPractice(slug: string, itemId: string, answer: string): Promise<PracticeCheck> {
  await current();
  find(slug);
  const item = publicItem(slug, itemId);
  if (!item) throw new HttpError(404, "That question is not part of this set.");
  if (!isWellFormed(item.responseType, answer.trim(), item.choices?.map((c) => c.id))) {
    throw new HttpError(400, item.responseType === "multiple_choice" ? "Choose one of the options." : "Enter a number, or a fraction such as 3/4.");
  }
  return { correct: isCorrect(item, answer.trim()), explanation: item.explanation };
}

const HOUR = 3_600_000;
/** Inquiries accepted per hour, counted per server instance. A real school sends one. */
export const INQUIRY_LIMIT = { address: 5, everyone: 60 };
const recent = new Map<string, number[]>();
export const resetInquiryLimits = () => recent.clear();

function countInquiry(address: string) {
  const since = Date.now() - HOUR;
  for (const [key, times] of recent) if (times.at(-1)! <= since) recent.delete(key);
  const lately = (key: string) => (recent.get(key) ?? []).filter((at) => at > since);
  const [own, all] = [lately(`from:${address}`), lately("all")];
  if (address !== UNKNOWN_ADDRESS && own.length >= INQUIRY_LIMIT.address) throw new HttpError(429, "You have sent several inquiries already. Wait an hour before sending another.");
  if (all.length >= INQUIRY_LIMIT.everyone) throw new HttpError(429, "We are receiving a lot of inquiries right now. Try again in an hour.");
  // Unknown addresses are not kept: only the total applies to them.
  if (address !== UNKNOWN_ADDRESS) recent.set(`from:${address}`, [...own, Date.now()]);
  recent.set("all", [...all, Date.now()]);
}

/** Stored first; the worker then emails it to INQUIRY_EMAIL and stamps `handedOffAt`. */
export async function inquiry(body: z.infer<typeof inquiryBody>, address: string): Promise<InquiryResult> {
  countInquiry(address);
  const reference = `KS-${newId("q").slice(-8).toUpperCase()}`;
  await getRepository().transaction((db) => db.inquiries.put({ id: reference, at: nowIso(), body, handedOffAt: null }));
  return { reference, forwarding: inquiryEmailConfigured() };
}
