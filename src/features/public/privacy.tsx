import { PolicyPage, type PolicySection } from "./policy";

const SECTIONS: PolicySection[] = [
  { heading: "This demonstration", body: "The demo uses synthetic people and records. Signing in sets a session cookie so the demo knows which sample account you chose. Please do not enter real student information anywhere on this site." },
  {
    heading: "What a pilot would hold",
    points: [
      "Students: name, grade, a school-provided identifier, class membership, answers, check results, activity timing, lesson chat where enabled, and accommodations the school records.",
      "School staff: name, work email, role and the classes they are allowed to see.",
      "Pilot inquiries: the adult contact and school details typed into the inquiry form.",
      "Free practice: the answer is sent to be checked. No account or student record is created.",
    ],
  },
  {
    heading: "How it would be used",
    points: [
      "To run lessons, checks and teacher views for the school that authorized the account.",
      "To report participation and progress to that school.",
      "Not to sell, and not for advertising. Learner and teacher screens would carry no advertising trackers.",
    ],
  },
  {
    heading: "Who could see it",
    points: [
      "Students see their own work. Teachers see their rostered classes. School admins see their school.",
      "Safety cases are restricted to designated safety staff.",
      "Staff access and exports are recorded in an audit log. Removing someone ends their access.",
    ],
  },
  { heading: "AI tutoring", body: "If a school enables a model-based tutor, the current question and lesson step, the mistake it relates to, and up to four recent chat messages would be sent. Names, school details and account identifiers are not included, and obvious personal details are removed from what the student typed. Reviewed written hints are used when the model is unavailable or its reply is rejected. Providers and their retention terms would be listed for the school to approve before use." },
  { heading: "Access, correction and deletion", body: "Families and students would make requests through the school. An authorized school admin verifies the request and records its completion with a receipt. Retention periods, approved exceptions and backup expiry would be set in the school's data agreement." },
  { heading: "Authorization", body: "The school agreement, when a school may authorize use, when guardian consent is needed, and which state-specific terms apply are still to be determined with legal counsel. No student accounts should be created before that is settled." },
  { heading: "Questions", body: "Send questions through the pilot inquiry form. A dedicated privacy contact will be named before any pilot begins." },
];

export const Privacy = () => <PolicyPage title="Privacy" intro="How we propose to handle information, in plain language." sections={SECTIONS} />;
