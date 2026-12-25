/**
 * The curriculum shipped with the app: the first release of a new database and what the memory store serves. Content that
 * has been stored under this id cannot change, so an edit here needs a new id. See registry.ts for what is served.
 */
import type { CurriculumRelease } from "@/domain/curriculum";
import { fractionCompareItems } from "./fraction-compare";
import { fractionEquivalentItems } from "./fraction-equivalent";
import { proportionalTableItems } from "./proportional-table";
import { ratioDescribeItems } from "./ratio-describe";
import { ratioScaleItems } from "./ratio-scale";
import { MINI_LESSONS, SHORT_NAMES, packs, skills } from "./skills";
import { unitRateItems } from "./unit-rate";

export const codeRelease: CurriculumRelease = {
  id: "fractions-ratios-2",
  title: "Fractions, ratios and proportions, release 2",
  publishedAt: "2026-12-25T00:00:00.000Z",
  framework: "Common Core State Standards for Mathematics (2010), referenced by code",
  skills: skills.map((s) => ({ ...s, shortName: SHORT_NAMES[s.id], miniLesson: MINI_LESSONS[s.id] })),
  items: [...fractionEquivalentItems, ...fractionCompareItems, ...ratioDescribeItems, ...ratioScaleItems, ...unitRateItems, ...proportionalTableItems, ...packs.flatMap((p) => p.items)],
  misconceptionLabels: {
    ...Object.assign({}, ...packs.map((p) => p.misconceptionLabels)),
    "added-same-amount": "Added the same amount to both quantities",
    "scaled-one-quantity": "Scaled one quantity only",
    "scaled-one-part": "Multiplied only one part of the fraction",
    "copied-part": "Copied a number without scaling it",
    "part-to-part": "Compared one part with the other part instead of the whole",
    "wrong-part": "Counted the other group",
    "compared-parts": "Compared numerators or denominators on their own",
    "compared-gap": "Judged the fractions equal without rewriting them",
    "kept-numerator": "Changed the denominator but not the numerator",
    "reversed-order": "Wrote the ratio in the reverse order",
    "part-whole-mixup": "Mixed up part-to-part and part-to-whole",
    "subtracted-instead": "Subtracted instead of dividing",
    "multiplied-instead": "Multiplied instead of dividing",
    "inverted-rate": "Divided in the wrong order",
    "stopped-at-unit-rate": "Stopped at the unit rate",
    "compared-totals": "Compared total prices instead of the price for one",
    "increasing-means-proportional": "Treated any increasing table as proportional",
    "missed-constant-ratio": "Did not check the ratio in each row",
    "additive-pattern": "Used an adding pattern instead of a multiplier",
  },
};
