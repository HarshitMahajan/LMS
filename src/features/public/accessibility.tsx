import { PolicyPage, type PolicySection } from "./policy";

const SECTIONS: PolicySection[] = [
  { heading: "Our target", body: "We aim for the essential student, teacher and admin tasks to meet WCAG 2.2 level AA. A formal evaluation has not been completed, so we do not claim conformance." },
  {
    heading: "What we commit to building and checking",
    points: [
      "Every essential task works with a keyboard, with visible focus.",
      "Form fields have labels, and errors and saved states are announced to screen readers.",
      "Status is never shown by color alone.",
      "Pages reflow when zoomed and on small screens; wide tables scroll inside their own area.",
      "Charts have a table with the same numbers.",
      "Math has a readable text form.",
    ],
  },
  { heading: "Assessments and accommodations", body: "Which accommodations apply to independent checks would be agreed with the school, recorded with each result, and kept separate from scores." },
  {
    heading: "Not yet verified",
    points: [
      "Testing with screen readers and assistive technology on school devices.",
      "Review of how mathematical notation is spoken.",
      "Read-aloud and translated versions are not available.",
    ],
  },
  { heading: "Report a barrier", body: "Use the pilot inquiry form and describe the page, your device and assistive technology, and what stopped you. Schools in a pilot would also get a named contact." },
];

export const Accessibility = () => <PolicyPage title="Accessibility" intro="What we are committing to and what we still need to verify." sections={SECTIONS} />;
