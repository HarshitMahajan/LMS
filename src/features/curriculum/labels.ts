import type { ItemPool, ResponseType } from "@/domain/enums";

export const POOL_LABEL: Record<ItemPool, string> = { practice: "Practice", check: "Check", retention: "Retention", placement: "Placement", public: "Public" };
export const TYPE_LABEL: Record<ResponseType, string> = { multiple_choice: "Multiple choice", whole_number: "Whole number", fraction: "Fraction" };
export const poolLabel = (pool: string) => POOL_LABEL[pool as ItemPool] ?? pool;
