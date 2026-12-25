import { formatDate } from "@/lib/format";

/** A date-only value ("2026-03-04") is a calendar day, so read it as local time rather than UTC midnight. */
export const formatDay = (value: string) => formatDate(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
