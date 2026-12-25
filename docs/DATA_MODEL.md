# Data model

Postgres 15+ through Drizzle. Schema in `src/db/schema/`, migrations in `drizzle/`, client in `src/db/client.ts`,
tenant scoping in `src/db/tenant.ts`, verified deletion in `src/db/deletion.ts`. The app reads and writes through the
repository in `src/server/store/postgres/`; see "The repository on Postgres" below.

| File | Tables |
| --- | --- |
| `schema/identity.ts` | organization, school, classroom, app_user, membership, enrollment, external_identity, access_authorization, accommodation |
| `schema/curriculum.ts` | framework_version, standard, curriculum_release, skill, skill_version, skill_standard, prerequisite_edge, misconception, item_family, item_version, item_answer_key, curriculum_head, curriculum_draft, curriculum_draft_skill |
| `schema/learning.ts` | assignment, assignment_learner, learning_session, activity_interval, attempt, attempt_item, item_response, placement_snapshot, progress_evidence, mastery_projection, practice_streak, learner_presence, learning_event, learner_placement, learner_revision |
| `schema/operations.ts` | tutor_session, tutor_message, attention_flag, safety_case, notification_delivery, audit_event, outbox_event, outbox_receipt, export_job, export_job_subject, data_request, roster_import, roster_import_row, safety_contact, idempotency_key |
| `schema/public-auth.ts` | inquiry, auth_session, credential, account_token, worker_state, system_setting |
| `schema/phase2.ts` | household, child_profile, entitlement, billing_event, rubric, writing_draft |

The `user` record is the table `app_user` (`user` is reserved in Postgres). Enum columns are `text` with a CHECK built
from `src/domain/enums.ts`; adding a value there needs `npm run db:generate`.

## Overview

```mermaid
erDiagram
  organization ||--o{ school : has
  organization ||--o{ app_user : owns
  school ||--o{ membership : grants
  app_user ||--o{ membership : holds
  school ||--o{ classroom : has
  classroom ||--o{ enrollment : lists
  membership ||--o{ enrollment : joins
  membership ||--o{ external_identity : "known as"
  membership ||--o{ accommodation : has

  framework_version ||--o{ standard : defines
  framework_version ||--o{ curriculum_release : targets
  curriculum_release ||--o{ skill_version : contains
  skill ||--o{ skill_version : "versioned as"
  skill_version ||--o{ skill_standard : maps
  standard ||--o{ skill_standard : "mapped by"
  skill_version ||--o{ prerequisite_edge : requires
  skill_version ||--o{ item_version : has
  item_family ||--o{ item_version : groups
  item_version ||--o| item_answer_key : "keyed by"

  classroom ||--o{ assignment : receives
  assignment ||--o{ assignment_learner : targets
  membership ||--o{ assignment_learner : assigned
  assignment_learner ||--o{ learning_session : runs
  learning_session ||--o{ attempt : has
  attempt ||--o{ attempt_item : pins
  item_version ||--o{ attempt_item : "served as"
  attempt_item ||--o{ item_response : answered
  attempt ||--o{ placement_snapshot : yields
  attempt ||--o{ progress_evidence : yields
  membership ||--o{ progress_evidence : earns
  membership ||--o{ mastery_projection : "current status"

  learning_session ||--o| tutor_session : opens
  tutor_session ||--o{ tutor_message : holds
  assignment_learner ||--o{ attention_flag : raises
  membership ||--o{ safety_case : concerns
  safety_case ||--o{ notification_delivery : notifies
  school ||--o{ outbox_event : emits
  school ||--o{ audit_event : records
  school ||--o{ export_job : runs
  export_job ||--o{ export_job_subject : contains
  school ||--o{ data_request : tracks
  classroom ||--o{ roster_import : stages
  roster_import ||--o{ roster_import_row : previews

  household ||--o{ child_profile : has
  child_profile ||--o{ entitlement : holds
```

## Invariants

Enforced by the database:

| Rule | Mechanism |
| --- | --- |
| Learner rows cannot cross schools | composite FKs on `(school_id, student_id)` to `membership`, and `(school_id, ...)` to classroom, assignment, session, attempt |
| Attempt responses only for items pinned to that attempt, from the session's release | `attempt_item` composite FKs, `item_response_attempt_item_fk` |
| Retried requests save once | unique `(attempt_id, request_id)`, `(attempt_id, sequence)`, `(tutor_session_id, request_id, role)`, `(created_by, idempotency_key)` |
| One open session per learner and assignment; one in-progress attempt per session | partial unique indexes |
| One unresolved flag per type, learner and assignment (acknowledged counts as unresolved, null assignment included) | `attention_flag_one_open_uq` |
| A session's result, and the answers behind it, are final | `learning_session_result_frozen` trigger |
| Two requests cannot both build on the same state of a learner | `learner_revision`, see below |
| Submitted attempts and their responses are frozen | triggers (the response trigger share-locks the attempt) |
| One progression event per attempt and skill | `progress_evidence_attempt_uq` |
| Evidence and audit are append-only | triggers; audit delete needs `app.audit_purge = 'on'` |
| Published releases are immutable (items may only be retired) | triggers |
| One open curriculum draft per school; a closed draft is final | `curriculum_draft_one_open_uq`, trigger |
| Nobody approves a skill they changed | `curriculum_draft_skill_independent` CHECK |
| No self or cyclic hard prerequisites; edges stay within one release | CHECK, trigger, composite FKs |
| Answer keys are apart from item content | `item_answer_key` with its own policy |
| Safety cases block a bare learner delete | NO ACTION FK |

Left to the application (not expressible or deliberately not in the database):

- Pool coverage and standards validity at publish (`src/domain/rules/publish.ts`); store the output in `curriculum_release.validation`.
- Tutor and hints disabled in placement, check and retention. Re-check the phase after model inference.
- Family exclusion across checks: select from `attempt_item` joined to `item_version.family_id` for the learner.
- Mastery projection updated in the same transaction as the evidence and the outbox row.
- Close the current session (`completed_at`) before inserting its successor; the open-session index is not deferrable.
- Bump `classroom.roster_version` on every change a class view shows. It is a change counter for live views, nothing more.
- Recheck authorization when an export is downloaded, not only when it is generated.

## Delete rules

- `membership` delete cascades that learner's enrollments, identities, accommodations, assignments, sessions, attempts,
  responses, evidence, mastery, tutor history, flags, events, presence and drafts.
- `school`, `classroom`, `assignment` to curriculum: NO ACTION. Archive classrooms; offboard a school by deleting learners first.
- Staff references (`created_by`, `acknowledged_by`, `requested_by`...) are SET NULL.
- `audit_event` and `data_request.student_id` have no FK, so receipts survive. They hold ids, not names.

Verified deletion is `deleteLearner()` inside `withSchoolSystem()`, for a `data_request` in status `verified`. It revokes
and returns stored export objects (delete them from storage), clears roster rows and outbox events, removes safety cases
not under a retention hold, deletes sign-in sessions, and removes the person. With a held safety case it instead keeps a
pseudonymized, inactive membership and records the exception on the request. Backup expiry and replaying deletions after
a restore are operational procedures outside the schema. `deleteLearner` covers students; staff removal is deactivation.

## Tenant scoping

1. Every tenant table has `school_id`. Filter on it in every query; the indexes lead with it.
2. Never query tenant data with the bare connection. Use `withTenant(db, { schoolId, userId }, tx => ...)` for reads and
   writes on behalf of a person, or `withSchoolSystem(db, schoolId, tx => ...)` for trusted server work (scoring, flags,
   evidence, safety cases, workers, deletion).
3. Both switch to the `keystone_app` role and set `app.school_id`, `app.user_id`, `app.system` for that transaction only.
   Role and classes are read from `membership` and `enrollment`, so deactivation takes effect on the next query.

| Actor | Sees |
| --- | --- |
| student | own learner rows; not flags, restricted safety cases, or answer keys |
| teacher | students actively enrolled in classes they actively teach; not restricted tutor messages |
| school_admin | the whole school; not safety cases or restricted messages |
| safety | safety cases, their deliveries, restricted messages, and the names of learners on a case |
| curriculum | curriculum and answer keys |
| system | everything in that one school |

Limits of this protection: the connection that owns the tables bypasses RLS (migrations, sign-in lookup, the outbox
dispatcher across schools), and anyone able to run arbitrary SQL on the app connection can change the settings. RLS is a
backstop against missing `WHERE` clauses, not a replacement for authorization or parameterized queries.
`auth_session`, `credential`, `account_token`, `worker_state`, `system_setting` and the household tables are not granted
to `keystone_app` at all. If the household surface ships,
give it its own role and policies first. `INSERT ... RETURNING` needs a SELECT policy too, so students cannot use
`.returning()` on `audit_event`, `outbox_event` or `safety_case`; write those in system context.

A new table with `school_id` needs RLS, policies and a grant in a custom migration
(`npx drizzle-kit generate --custom`). `tests/db` fails if RLS is missing.

## Contract to tables

Every exported shape in `src/domain/contracts.ts`:

| Contract | Backed by |
| --- | --- |
| `userSchema`, `meSchema` | app_user + membership (`role`, `active` = status, `schoolId`), enrollment (`classIds`), school.name |
| `skillRefSchema` | skill_version (`id` = skill_key), skill_standard + standard (`standard`) |
| `todaySchema` | open learning_session, assignment (`dueDate`), mastery_projection (`retention_due`) |
| `skillProgressSchema`, `progressSchema` | mastery_projection, prerequisite_edge, activity_interval, learning_event |
| `studentItemSchema` | item_version (never item_answer_key); `id` = item_key |
| `tutorMessageSchema`, `tutorBody` | tutor_session, tutor_message (request_id = requestId) |
| `sessionSchema` | learning_session, skill_version.lesson, attempt, attempt_item (`items`, `total`), latest item_response per item (`answers`), attempt score/outcome/policy_version + item_answer_key.explanation (`result`, after submit only) |
| `respondBody`, `respondResultSchema` | item_response (`request_id`, `answer`, `unsure`, `feedback`), learning_session.revision, practice_streak |
| `classSummarySchema` | classroom, enrollment, attention_flag counts |
| `flagSchema`, `flagActionBody` | attention_flag + app_user.name, skill_version.title |
| `rosterRowSchema`, `classDetailSchema` | enrollment, app_user, learner_presence, learning_session, mastery_projection, activity_interval, attention_flag |
| `learnerDetailSchema` | above plus placement_snapshot (latest per strand), learning_event, tutor_message (unrestricted), accommodation |
| `assignBody`, `assignResultSchema` | assignment (`idempotency_key`, `payload_hash` give `replayed`), assignment_learner |
| `groupSchema` | mastery_projection, item_response.misconception_code, skill_version.mini_lesson |
| `reportSchema` | enrollment (eligible), learning_session, activity_interval, attempt, progress_evidence, mastery_projection; school.time_zone; export_job for stored CSVs |
| `adminOverviewSchema` | same sources per school, plus safety_case count (system context) |
| `rosterPreviewBody`/`Schema`, `rosterCommitBody`/`Schema` | roster_import (`importId`, `result`), roster_import_row, external_identity, enrollment, classroom.roster_version |
| `dataRequestSchema`, `dataRequestBody` | data_request |
| `auditEventSchema` | audit_event joined to app_user for display names (ids after deletion) |
| `curriculumSchema` | curriculum_release, framework_version, skill_version, prerequisite_edge, item_version pool counts, `validation` |
| `curriculumSkillSchema` | skill_version, item_version + item_answer_key |
| `safetyCaseSchema`, `safetyAckBody` | safety_case, notification_delivery, app_user |
| `practiceIndexSchema`, `practiceSetSchema`, `practiceCheckBody`/`Schema` | published skill_version and `public` pool items; scored server-side, nothing stored |
| `inquiryBody`, `inquiryResultSchema` | inquiry (`reference`) |

## The repository on Postgres

`getRepository()` uses Postgres when `DATABASE_URL` is set and `DATA_STORE` is not `memory`. Tests use memory unless they
install a repository themselves.

### Set up and deploy

1. Set `DATABASE_URL` (pooled is fine) and `DATABASE_URL_DIRECT` (unpooled) in `.env.local`.
2. `npm run db:migrate`. The migration creates `keystone_app` and lets the migrating role switch to it. It needs
   CREATEROLE, which a managed owner such as Neon's has. If it stops, its message says what an administrator must run.
3. `npm run db:seed` publishes the current curriculum release and adds the demo school. Use `-- --no-demo` where real
   learners will be kept. Run it again after every change of `release.id`: skills, sessions and assignments refer to the
   release row, so new content cannot be used before it is stored. A published release never changes, so new content
   needs a new id; the command reports content that changed under an old id. Once curriculum staff have published from
   the app, their release stays current and content from the code is no longer stored: import it into a draft instead.
4. `npm run db:check` reports migrations, row level security, releases and row counts, and exits 1 on a problem.

`-- --test` points any of the three at `TEST_DATABASE_URL`. Run the app in the same region as the database: a request
takes 1 to 4 round trips (tests/db/round-trips.test.ts holds the limits), which is about 1 s from another continent and a
few milliseconds next to it. A request also holds a connection for that long, so distance multiplies the pool it needs.

### Scope

`db.scope(schoolId)` switches a transaction to `keystone_app` in system context for one school. From then on rows of other
schools can be neither seen nor written, by policy and by an explicit filter. `withUser` calls it right after
`authenticate`; worker jobs call it first. A transaction that authenticated someone and never called it is scoped to that
person's school at its first other access. Without a school, learner records cannot be written at all.

Sign-in secrets, account links, inquiries and worker state are read and written with the owner role, which the repository
switches to for that one statement. Under a scope they are limited to members of the school.
RLS therefore enforces the school boundary; which student or class a person may see is still decided in the services.

### Transactions

- Every transaction reads one unchanging snapshot (REPEATABLE READ). The first write to a learner's records also updates
  that learner's `learner_revision` row, so of two requests that change the same learner the second fails with 40001 and
  runs again on fresh data (at most 8 attempts). Callbacks must therefore be safe to run twice.
- SERIALIZABLE was measured and rejected: with 11 students signing in at once every login clashed with the others,
  because Postgres tracks reads by page on small tables. That took 60 attempts and 3 logins still failed. With the
  learner row none had to run twice.
- Presence and activity do not touch the learner row. The presence row itself is their clash check.
- `classroom.roster_version` is counted up just after the commit, so a class of students does not queue for one row.
- Statements are sent without waiting for each other, reads made in the same tick are merged, and rows already read are
  not read again. A rejected write is reported at the next read or at commit. `DB_TRACE=1` logs statements, round trips
  and time per transaction.

### Records to tables

| Record (`src/server/store/types.ts`) | Postgres |
| --- | --- |
| schools, classes | school (with an organization of its own), classroom (`teacherIds` = active teacher enrollments by `position`, `version` = roster_version) |
| users | app_user + membership + external_identity (provider `csv`) + accommodation |
| enrollments | enrollment with role `student` |
| assignments | one assignment and one assignment_learner per record (`done` = completed, `superseded` = withdrawn) |
| sessions | learning_session (`closed` = completed_at, `tries` = item_tries, `index` = position, `routeReason` = path_reason) |
| responses | item_response by `session_id`, `item_key`, `family_key`, `phase` |
| skillStates, placements | mastery_projection (`lastScore` = last_score/last_total), learner_placement |
| events, messages | learning_event, tutor_message by `session_id` |
| flags, streaks, presence, activity | attention_flag, practice_streak, learner_presence, activity_interval |
| safetyCases, safetyContacts, deliveries | safety_case, safety_contact, notification_delivery |
| dataRequests, audit | data_request, audit_event (`actorId` null = `system`, `target` = summary) |
| idempotency, imports | idempotency_key, roster_import (`csv`, `preview`, `result`) |
| outbox, authorizations | outbox_event, access_authorization |
| authSessions, credentials, accountTokens | auth_session, credential, account_token |
| releases, releaseContents | curriculum_release (`retirements`), and its skill, item, key and label rows as one record |
| curriculumHead | curriculum_head, one row naming the release that is served |
| curriculumDrafts, draftSkills | curriculum_draft, curriculum_draft_skill (changed skills only) |
| inquiries, workerState | inquiry (unknown form fields in `extra`), worker_state |

Not written by the app yet: `attempt`, `attempt_item`, `progress_evidence`, `placement_snapshot`, `tutor_session`,
`roster_import_row`, `export_job`, `outbox_receipt`. The contract table above names them where they would add detail;
today that detail is in `learning_session`, `item_response` and `learning_event`.

### Demo reset

`reset()` runs only when demo mode is on and `system_setting.demo_school`, written by `db:seed`, names the seeded school. It
deletes and reseeds that school in one transaction and never touches another. Everything else is refused. It removes the
demo school's curriculum draft but never a published release or a retirement, because other schools use those.

## Curriculum authoring

**Decision: the curriculum is shared by every school on a deployment.** One release is current for all of them, so a
publish or a retirement changes what students everywhere are given. The curriculum role alone therefore does not allow it.

- Any curriculum person may draft, submit, review, import, export and preview inside their own school.
- Publishing and retiring need the curriculum role and an account id in `CURRICULUM_PUBLISHERS` (comma separated). Ids are
  used because a school admin chooses the email of an account. People see their own id on the draft screen.
- Where demo sign-in is on (any development server, or `DEMO_MODE=true`), curriculum staff of the demo school may publish
  too. In production that stops, with all demo sign-in, once the database holds any other school.

How it works:

- `curriculum_head` names the current release. Every server looks at that one row at most every 5 seconds and loads a new
  release when it changed (`src/server/curriculum/registry.ts`). Until then a server may start work from the earlier one.
- A session keeps the `release_id` it started with. Its questions, keys and lesson are read from that release, whatever
  has been published since. A check form is chosen when the check starts, from the release that is current then.
- Published content never changes. An edited question gets a new id (`unit-rate-check-a1.r3k9x2`); an unchanged one keeps
  its id. Mastery follows the skill id, which is the same in every release. A draft cannot add or remove a skill.
- A draft holds only the skills that changed. Each has a revision; saving on top of an older revision is refused (409).
- Every changed skill needs the approval of someone who has not changed it since its last approval. Any later change ends
  the approval. A school with one curriculum person can prepare and submit but not publish.
- Publishing needs every approval and a full pass of `validateRelease`. Who, when and the check results are stored with the
  release. If another release was published meanwhile, the draft must first be moved onto it.
- Retiring withdraws a question at once. A check form that lost a question is not given until a release replaces it, and
  the last 5 practice questions of a skill cannot be retired. The next release usually has to replace the question before
  it passes the checks, whichever skill it was meant to change.

## Tests

- `npm test` applies every migration to embedded Postgres (PGlite) and checks constraints, policies, deletion, and the
  repository contract on both memory and Postgres.
- `npm run test:pg` runs the server and worker tests on Postgres instead of memory.
- `npm run test:neon` runs simultaneous requests against `TEST_DATABASE_URL` and prints timings. It resets the demo school there.
- `npx tsx scripts/load-test.ts` puts ten classes of 30 to work at once against `TEST_DATABASE_URL` and counts every answer. It
  uses a school of its own and removes it afterwards. It never uses the main database.
