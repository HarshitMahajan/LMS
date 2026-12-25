/** Turns the accommodations a school records into what the app does with them. Unknown entries are left to staff. */
export interface AccommodationNote {
  label: string;
  /** app: applied on screen. built_in: every student already has it. staff: an adult provides it. */
  delivery: "app" | "built_in" | "staff";
  detail: string;
}

const RULES: { match: RegExp; delivery: AccommodationNote["delivery"]; detail: string }[] = [
  { match: /\b(large|larger|enlarged|big)\b.*\b(text|print|type|font)\b/i, delivery: "app", detail: "Lessons, questions and checks are shown in larger text." },
  { match: /\bbreaks?\b/i, delivery: "app", detail: "The app offers a break part way through checks. Saved answers stay in place." },
  { match: /\b(extra|extended|more|unlimited|additional)\b.*\btime\b|\buntimed\b|\btime and a half\b/i, delivery: "built_in", detail: "Nothing in the app is timed, so students take the time they need." },
];

export const describeAccommodations = (items: string[]): AccommodationNote[] =>
  items.map((label) => {
    const rule = RULES.find((r) => r.match.test(label));
    return rule ? { label, delivery: rule.delivery, detail: rule.detail } : { label, delivery: "staff", detail: "Provided by staff. The app does not apply this one." };
  });

export const wantsLargeText = (items: string[]) => items.some((i) => RULES[0].match.test(i));
export const wantsBreaks = (items: string[]) => items.some((i) => RULES[1].match.test(i));
