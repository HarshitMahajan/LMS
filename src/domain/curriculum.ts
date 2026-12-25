/** Authored curriculum shape. Server-only data: item answers must never be sent to a student client. */
import type { ItemPool, ResponseType } from "./enums";

export interface Item {
  id: string;
  skillId: string;
  pool: ItemPool;
  /** Items of one family are near-duplicates; a learner never sees a family twice across checks. */
  family: string;
  /** For check pools: which parallel form (A, B, C) the item belongs to. */
  form?: "A" | "B" | "C";
  band: 1 | 2 | 3 | 4;
  prompt: string;
  responseType: ResponseType;
  choices?: { id: string; label: string }[];
  /** Choice id, integer string, or "n/d" fraction. */
  answer: string;
  explanation: string;
  /** wrong answer -> misconception code */
  misconceptions?: Record<string, string>;
  hints: string[];
  alternateExample?: string;
}

export interface Skill {
  id: string;
  order: number;
  strand: "fractions" | "ratios" | "proportions";
  title: string;
  objective: string;
  grade: number;
  standard: string;
  prerequisites: string[];
  lesson: { intro: string; workedExample: { problem: string; steps: string[]; answer: string }; keyIdea: string };
  /** Used mid-sentence in routing reasons, e.g. "unit rates". */
  shortName?: string;
  /** One short teacher-led activity for a small group. */
  miniLesson?: string;
}

export interface CurriculumRelease {
  id: string;
  title: string;
  publishedAt: string;
  framework: string;
  skills: Skill[];
  items: Item[];
  misconceptionLabels: Record<string, string>;
}
