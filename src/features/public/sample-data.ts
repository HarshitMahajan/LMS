/** Illustrative, synthetic records for the landing page fragments only. Every fragment is labelled "Sample data". */
export const SAMPLE_PATH = [
  { title: "Describe a ratio with words and notation", state: "Validated" },
  { title: "Scale both quantities in a ratio", state: "Working on now" },
  { title: "Find a unit rate", state: "Assigned goal" },
] as const;

export const SAMPLE_FLAGS = [
  { name: "Student A", title: "Needs help", reason: "Three consecutive practice errors on Scale both quantities in a ratio.", when: "2 min ago" },
  { name: "Student B", title: "Idle", reason: "Lesson open with no activity for 2 minutes.", when: "4 min ago" },
  { name: "Student C", title: "Check not passed twice", reason: "Compare fractions: review before another attempt.", when: "Yesterday" },
] as const;
