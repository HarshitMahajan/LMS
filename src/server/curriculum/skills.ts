import type { Skill } from "@/domain/curriculum";
import type { SkillPack } from "./build";
import { constantProportionalityPack } from "./constant-proportionality";
import { fracAddLikePack } from "./frac-add-like";
import { fracAddUnlikePack } from "./frac-add-unlike";
import { fracAsDivisionPack } from "./frac-as-division";
import { fracDivideFracPack } from "./frac-divide-frac";
import { fracDivideUnitPack } from "./frac-divide-unit";
import { fracRepresentPack } from "./frac-represent";
import { fracTimesFracPack } from "./frac-times-frac";
import { fracTimesWholePack } from "./frac-times-whole";
import { mixedImproperPack } from "./mixed-improper";
import { percentChangePack } from "./percent-change";
import { percentOfPack } from "./percent-of";
import { proportionEquationPack } from "./proportion-equation";
import { rateProblemsPack } from "./rate-problems";
import { ratioComparePack } from "./ratio-compare";
import { ratioTablePack } from "./ratio-table";
import { solveProportionPack } from "./solve-proportion";
import { unitRateFractionsPack } from "./unit-rate-fractions";

const coreSkills: Skill[] = [
  {
    id: "frac-equivalent", order: 1, strand: "fractions", grade: 4, standard: "CCSS 4.NF.A.1", prerequisites: ["frac-represent"],
    title: "Represent an equivalent fraction",
    objective: "Given a fraction, write another fraction that names the same amount.",
    lesson: {
      intro: "Two fractions can look different and still name the same amount of one whole.",
      workedExample: {
        problem: "Write a fraction equal to 2/5 that has the denominator 20.",
        steps: ["The new denominator is 20, and 5 × 4 = 20.", "Each fifth is cut into 4 smaller parts.", "Multiply the numerator by 4 as well: 2 × 4 = 8."],
        answer: "8/20",
      },
      keyIdea: "Multiply or divide the numerator and denominator by the same number.",
    },
  },
  {
    id: "frac-compare", order: 2, strand: "fractions", grade: 4, standard: "CCSS 4.NF.A.2", prerequisites: ["frac-equivalent"],
    title: "Compare fractions with different denominators",
    objective: "Decide which of two fractions is greater by using a common denominator or a benchmark.",
    lesson: {
      intro: "Fractions are easy to compare once their parts are the same size.",
      workedExample: {
        problem: "Which is greater, 3/4 or 5/7?",
        steps: ["Both 4 and 7 divide into 28.", "3/4 = 21/28 and 5/7 = 20/28.", "21 parts is more than 20 parts of the same size."],
        answer: "3/4",
      },
      keyIdea: "With equal denominators, the greater numerator is the greater fraction.",
    },
  },
  {
    id: "ratio-describe", order: 3, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.1", prerequisites: [],
    title: "Describe a ratio with words and notation",
    objective: "Describe how two quantities compare, keeping the order of the quantities.",
    lesson: {
      intro: "A ratio compares two quantities. The order you say them in is part of the meaning.",
      workedExample: {
        problem: "A tray holds 4 plums and 15 figs. Describe the ratio of figs to plums.",
        steps: ["Figs are named first, so their count comes first.", "There are 15 figs and 4 plums.", "Write it as 15 to 4, 15:4 or 15/4."],
        answer: "15:4",
      },
      keyIdea: "Match the order of the numbers to the order of the words, and notice whether the question asks for a part or the whole.",
    },
  },
  {
    id: "ratio-scale", order: 4, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.3", prerequisites: ["ratio-describe"],
    title: "Scale both quantities in a ratio",
    objective: "Given an ordered pair of quantities, generate an equivalent pair.",
    lesson: {
      intro: "A bigger or smaller batch keeps the same ratio when both quantities change by the same multiplier.",
      workedExample: {
        problem: "A paint mix uses 3 cans of yellow for every 2 cans of red. How much red goes with 12 cans of yellow?",
        steps: ["Yellow went from 3 to 12, and 3 × 4 = 12.", "The whole batch is 4 times as large.", "Red is 2 × 4 = 8 cans."],
        answer: "8 cans of red",
      },
      keyIdea: "Multiply both quantities by the same number. Adding the same amount changes the ratio.",
    },
  },
  {
    id: "unit-rate", order: 5, strand: "ratios", grade: 6, standard: "CCSS 6.RP.A.2", prerequisites: ["ratio-scale"],
    title: "Find a unit rate",
    objective: "Find the amount of one quantity for exactly one unit of another.",
    lesson: {
      intro: "A unit rate answers the question: how much for one?",
      workedExample: {
        problem: "A printer makes 99 pages in 9 minutes. How many pages per minute is that?",
        steps: ["Per minute means for 1 minute.", "Divide both quantities by 9.", "99 ÷ 9 = 11 pages for 1 minute."],
        answer: "11 pages per minute",
      },
      keyIdea: "Divide by the quantity named after the word per.",
    },
  },
  {
    id: "proportional-table", order: 6, strand: "proportions", grade: 7, standard: "CCSS 7.RP.A.2", prerequisites: ["unit-rate"],
    title: "Decide whether a table is proportional",
    objective: "Test a table for a constant ratio and name the constant of proportionality.",
    lesson: {
      intro: "In a proportional relationship, every row of the table has the same unit rate.",
      workedExample: {
        problem: "Is this table proportional? x = 3, y = 30; x = 6, y = 60; x = 8, y = 80.",
        steps: ["30 ÷ 3 = 10.", "60 ÷ 6 = 10.", "80 ÷ 8 = 10, so every row has the same ratio."],
        answer: "Yes, with constant 10",
      },
      keyIdea: "Check y ÷ x in every row. One different row means the table is not proportional.",
    },
  },
];

const shortNames: Record<string, string> = {
  "frac-equivalent": "equivalent fractions",
  "frac-compare": "fraction comparisons",
  "ratio-describe": "ratio descriptions",
  "ratio-scale": "equivalent ratios",
  "unit-rate": "unit rates",
  "proportional-table": "proportional tables",
};

const miniLessons: Record<string, string> = {
  "frac-equivalent": "Fold two identical paper strips, one into thirds and one into twelfths. Shade equal lengths and ask what multiplier links the two names.",
  "frac-compare": "Draw two equal number lines. Place both fractions, then rename them with one shared denominator and check the picture.",
  "ratio-describe": "Set out two colors of counters. Have students say the ratio both ways and as part of the whole, naming the order each time.",
  "ratio-scale": "Build one batch with counters, then copy it two and three times. Record both totals in a table and contrast this with adding the same amount.",
  "unit-rate": "Put a price and a quantity on a double number line and mark the value at 1. Repeat with a second offer and compare.",
  "proportional-table": "Add a y ÷ x column to two tables, one proportional and one with a starting fee, and discuss what the new column shows.",
};

export const packs: SkillPack[] = [
  fracRepresentPack, mixedImproperPack, fracAddLikePack, fracAddUnlikePack, fracTimesWholePack, fracTimesFracPack, fracAsDivisionPack, fracDivideUnitPack, fracDivideFracPack, ratioTablePack, ratioComparePack, rateProblemsPack, percentOfPack, unitRateFractionsPack, constantProportionalityPack, proportionEquationPack, solveProportionPack, percentChangePack,
];

/** Teaching order across the release. Position here sets `order`; prerequisites always come first. */
const SEQUENCE = [
  "frac-represent",
  "frac-equivalent",
  "frac-compare",
  "mixed-improper",
  "frac-add-like",
  "frac-add-unlike",
  "frac-times-whole",
  "frac-times-frac",
  "frac-as-division",
  "frac-divide-unit",
  "frac-divide-frac",
  "ratio-describe",
  "ratio-scale",
  "ratio-table",
  "ratio-compare",
  "unit-rate",
  "rate-problems",
  "percent-of",
  "proportional-table",
  "unit-rate-fractions",
  "constant-proportionality",
  "proportion-equation",
  "solve-proportion",
  "percent-change",
];

const authored = new Map([...coreSkills, ...packs.map((p) => p.skill)].map((s) => [s.id, s]));
export const skills: Skill[] = SEQUENCE.map((id, i) => ({ ...authored.get(id)!, order: i + 1 }));

/** Short names used in plain-language routing reasons. */
export const SHORT_NAMES: Record<string, string> = { ...shortNames, ...Object.fromEntries(packs.map((p) => [p.skill.id, p.shortName])) };
export const MINI_LESSONS: Record<string, string> = { ...miniLessons, ...Object.fromEntries(packs.map((p) => [p.skill.id, p.miniLesson])) };
