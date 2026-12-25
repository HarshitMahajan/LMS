# Student and teacher gaps

Audit of the student and teacher experience against `02-prd.md` (PRD-04, 05, 06, 08, 09, 10, 11, 13, 15 and both paths) and the behavior rules in `03-build-plan.md` and `07-recreation-guide.md`.
State is what the code did at the start of the audit. Fix is the change that is now in place. What was left on purpose is listed at the end.

| Requirement | State at audit | Fix |
| --- | --- | --- |
| **PRD-04** 12 to 18 items, stop on stable evidence or cap | Met | Kept. Order now spreads items over skills, with the goal's route first |
| PRD-04 missing evidence stays unknown | Met for bands | Teacher sees a suggested start per strand, with support when evidence is mixed |
| PRD-04 staff override with a reason, separate from scores | Any typed reason silently turned into an override | Explicit "Start at this skill" choice that requires a reason |
| **PRD-05** weak evidence can trigger a prerequisite probe | Missing; no evidence sent the learner to the first prerequisite | Short probe, at most 6 placement questions, no mastery |
| PRD-05 original goal resumes after a prerequisite | Assigning a prerequisite replaced the goal | A prerequisite of the open goal is added in front of it |
| PRD-05 adjust an assignment | No way to change a due date or cancel | Open-assignment list with change and cancel |
| PRD-05 override reason private to staff | Printed on the learner summary and stored in the timeline | Separate staff-only field, never on the summary |
| PRD-05 assign to a group in one step | Two screens | Assign from the group card |
| **PRD-06** resume after network loss | Manual retry with the same request id | Pending state, automatic retry with the same id, leave-page warning |
| PRD-06 two tabs | Conflict reloads the latest state | Kept |
| **PRD-08** never imply an unsent submit succeeded | Message said only "Not sent" | Explicit "Your check has not been submitted" |
| PRD-08 keep score, form, accommodations, policy | Stored, never shown; accommodations pinned at lesson start | Pinned when the form starts; check history on the learner page and summary |
| **PRD-09** two failed checks: flag, prerequisite, action | Flag only | Named prerequisite and an action to assign it |
| PRD-09 no unused form left | Student was still promised a new check | Honest text and no check button |
| PRD-09 historical mastery stays | A later failed check could drop a validated skill; revalidation overwrote its date | Status becomes review due and the first date is kept |
| PRD-09 review due gets a review | Dropped when another lesson was open | Review is always opened, then the lesson resumes |
| PRD-09 delayed window visible | Opening date only | Opening and closing date for student and teacher |
| **PRD-10** reason, last phase, attempts | Offline had no phase; attempts were not visible | Phase and saved answers in the reason; recent answers on the learner page |
| PRD-10 idle at 120 s apart from offline | Met | Kept |
| PRD-10 live view ends when access ends | Met; reconnect did not refetch | Reconnect signals a refetch; cheap version check per tick |
| **PRD-11/15** weekly participation | Counted over the whole range | Per school week, with a week table |
| PRD-11/15 placement activation | Missing | Added with counts |
| PRD-11/15 absence, roster change, missing data | One text field | Three separate fields and totals |
| PRD-11 first-time mastery | Revalidation counted again | Revalidation is its own event |
| PRD-11 delayed samples at 7 to 14 days | Late samples counted as in the window | Late samples reported separately |
| PRD-11 presets | Custom dates only | Presets resolved in the school time zone, plus custom dates |
| PRD-11 CSV | Agreed on rows, no class totals | Same object drives screen, student CSV and summary CSV |
| PRD-11 printable class and learner summary | Learner only; opening it logged a transcript view | Print layouts for both; summary has no chat, notes or override reason, and is audited |
| **PRD-13** math alternatives | "3 over 4" | "three fourths", mixed numbers and ratios |
| PRD-13 errors and feedback announced, focus | Feedback region was mounted with its text | Stable live region; focus goes to the field on error |
| PRD-13 accommodations | Listed as text only | Large text, untimed work and breaks applied; others labelled as staff-provided |
| Class archive | Not enforced | Hides the class and ends teacher and student access |
| Round trips | Queries in loops over students and skills | Parallel reads and class lists |
| 24 skills in 3 strands | One long list | Grouped by strand |
| Teacher sign-in cards | No way in from the class page | Button on the class page, using the admin component |

## Left on purpose

- Read aloud, calculator and reduced distractions are labelled as provided by staff. The app does not read content aloud.
- The live view signals writes. A student turning idle or offline shows up through the page's own 10 second refresh, not the stream.
- "Joined during this range", absence and follow-up counts depend on enrollments, activity and consent records. A student with no consent record counts as authorized, because the school agreement covers them.
- A tutor or answer request that was not sent is kept only while the page is open. Closing the page loses it, after a browser warning.
- Screens are rendered with real API data in tests. Layout at 320 px, 200% zoom, print output and screen readers still need a manual pass in a browser.
