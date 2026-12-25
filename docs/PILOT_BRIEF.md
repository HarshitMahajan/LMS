# Pilot completion brief

Read `docs/BUILD_BRIEF.md` first (UI, code and copy rules still apply), then this. The product requirements document (PRD) is kept outside this repo.
Goal: everything in the pilot scope works for real, on Postgres, not just the demo.

## Several agents work in this one checkout at the same time
- Only touch files you own (listed in your task). Shared files (`src/domain/contracts.ts`, `src/lib/api.ts`, `src/server/store/types.ts`,
  `src/server/store/seed.ts`, `package.json`, `.env.example`) take small additive edits with the Edit tool, in your own block; re-read right before editing.
  Never rewrite, reformat or revert someone else's lines.
- No git commands that change state (no add, commit, stash, checkout, reset). No `npm run build`, no dev server unless your task says so, and never kill processes you did not start.
- If typecheck or a test fails in a file you do not own, someone is mid-edit: ignore it and report it if it is still there at the end.
- Do not spawn further agents. Do not ask questions; pick the sensible default and report it.
- Never print, log or commit secrets. `.env.local` holds real database credentials: do not read it out loud or copy it anywhere.
- Never write to a database unless your task names it. Never contact real people or send real email.

## Storage
Services only use `Database`/`Repository` (`src/server/store/repository.ts`). Records are in `types.ts`; two implementations exist, memory (tests, quick demo)
and Postgres. New tables already declared: credentials, accountTokens, safetyContacts, deliveries, outbox, authorizations.
The database can be far away (275 ms a round trip from this machine), so **never await queries in a loop**: use `Promise.all`, filter with `list(where)`,
and look related rows up once. Never do slow work (model calls, email, scrypt) inside a transaction.

## Agreed interfaces between agents
- `src/server/services/accounts.ts` (auth agent):
  `createInvite(db, actor, userId): Promise<{ url: string; expiresAt: string }>` (path + token, single use, 7 days),
  `createReset(db, actor, userId)` same shape,
  `issueStudentPin(db, actor, studentId): Promise<{ pin: string }>` (6 digits, shown once),
  `issueClassPins(db, actor, classId): Promise<{ studentId: string; name: string; externalId: string | null; pin: string }[]>`,
  `revokeSessions(db, userId)`. All check that the actor may act on that person and write an audit row.
- `src/server/services/outbox.ts` (operations agent): `emit(db, { schoolId, type, actorId?, subjectId?, sessionId?, payload? })`,
  and `src/server/services/notify.ts`: `queueSafetyAlerts(db, safetyCase)`.
- `src/server/tutor/safety.ts` (tutor agent): `classifyMessage(message): SafetyCategory | null` stays synchronous and local.

## Quality bar
- Every new server behaviour has a test, including the refusal cases (wrong role, wrong class, wrong school, replay). Security rules are enforced on the server.
- Every new screen has loading, empty, error, denied and success states, works by keyboard and at 375 px wide.
- No fake success. If an outside service is not configured, the screen and the API say so plainly.
- Finish by running typecheck, lint on your files and the relevant tests. Report: what works, what you verified and how, what is not done, and any additive edits to shared files. Be brief and honest.
