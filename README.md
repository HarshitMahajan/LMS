# Keystone

A math intervention workspace for grades 5-7. Keystone finds the prerequisite a student is missing, teaches it,
checks it independently, and shows the teacher who needs help.

It is a pilot build and is **not ready for real students** yet: see [Before real students](#before-real-students).
All names and data in the demo are synthetic.

## What it does

- **Students:** placement, lessons, guided practice with hints, independent checks and follow-up reviews.
- **Teachers:** attention queue, learner detail, assignments, suggested groups, reports and CSV export.
- **School admins:** school setup, staff invites, roster import, student sign-in cards, data requests and audit log.
- **Curriculum staff:** 24 skills and 888 questions, with drafting, second-person approval and publishing.
- **Safety staff:** restricted case queue, alert contacts, email alerts and escalation.

## Stack

Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4, Untitled UI on React Aria, Zod, Drizzle and Postgres.
Tests use Vitest, PGlite and Playwright with axe. The optional lesson tutor uses the Claude API.

## Quick start

You need Node.js 22.12 or newer. No database or API key is required to try it.

```bash
git clone https://github.com/HarshitMahajan/LMS.git
cd LMS
npm install
npm run dev
```

Open <http://localhost:3000/sign-in> and pick a demo role. No password is needed. Data is held in memory and resets
when the server restarts; "Reset demo data" on the same page does it on demand.

| Sign in as | What to try |
| --- | --- |
| Keira (student) | Placement, lesson, practice, independent check |
| Sam (student) | Corrective practice after a failed check |
| Dana Whitfield (teacher) | Attention queue, learner detail, assign, groups, reports, CSV |
| Priya Raman (school admin) | School report, roster import, people, data requests, audit log |
| Marcus Bell (curriculum) | Skills and answer keys, draft an edit, submit it, publish, retire a question |
| Ines Duarte (curriculum) | Review what Marcus submitted: nobody approves their own work |
| Joanne Okafor (safety) | Restricted case queue, alert contacts, safety team |

Public pages: `/`, `/demo`, `/practice`, `/contact`, `/privacy`, `/accessibility`.

## Use Postgres

Copy `.env.example` to `.env.local` and set `DATABASE_URL` (Postgres 15 or newer). Then:

```bash
npm run db:migrate   # create the tables
npm run db:seed      # curriculum and demo school (add -- --no-demo for a real deployment)
npm run db:check
```

`npm run worker` sends alerts and inquiry emails, retries failures and closes stale work. Run it next to the app,
or call `GET /api/cron/tick` on a schedule. See [docs/OPERATIONS.md](docs/OPERATIONS.md).

## Configuration

Every setting is explained in [.env.example](.env.example). The main ones:

| Variable | Turns on | Without it |
| --- | --- | --- |
| `DATABASE_URL` | Data that survives a restart | In-memory data |
| `DEMO_MODE` | Passwordless demo sign-in in production | Off in production, always on in development |
| `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` | Safety alerts and email | No email leaves the app |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in for staff | The button is hidden |
| `ANTHROPIC_API_KEY` | AI lesson tutor ([docs/TUTOR.md](docs/TUTOR.md)) | Students get the reviewed hints |
| `CRON_SECRET` | The scheduled worker route | The route is off |

Never set `DEMO_MODE=true` on a deployment that holds real learner data.

## Deploy on Vercel and Neon

See [docs/DEPLOY.md](docs/DEPLOY.md).

## Set up a real school

1. `npm run school:create -- --school "Name" --timezone America/Chicago --admin-name "Full Name" --admin-email "name@school.org"` prints a one-time invite link.
2. The admin sets a password, then follows the setup screen: staff invites, classes, roster import, student sign-in cards.
3. Staff sign in with their work email and a password. Students sign in with a class code, school student ID and 6-digit PIN.

`npm run staff:link` makes a link for safety staff and publishers, who cannot be reset by a school admin.

## Checks

```bash
npm run check       # typecheck, lint, tests on in-memory data, no-shadow rule
npm run test:pg     # server tests again on Postgres (PGlite). Do not run alongside another suite
npm run test:neon   # row level security and concurrency on a disposable database branch
npm run build && npm run test:e2e   # needs Google Chrome: every screen, full journeys, accessibility scan
```

## Project layout

| Path | Holds |
| --- | --- |
| `src/domain` | Enums, Zod HTTP contracts, curriculum types, scoring and routing rules |
| `src/lib/api.ts` | The only way the UI talks to the backend |
| `src/features`, `src/app` | Screens and routes |
| `src/server`, `src/app/api` | Services, sign-in, tutor, worker, and storage on Postgres or memory |
| `src/db`, `drizzle` | Postgres schema, migrations and row level security |
| `scripts` | Database, school setup, worker and test runners |
| `tests` | Unit, server, database, security and browser tests |

## Documentation

| Document | Covers |
| --- | --- |
| [docs/DATA_MODEL.md](docs/DATA_MODEL.md) | Data model, tenant scoping, curriculum authoring |
| [docs/DEPLOY.md](docs/DEPLOY.md) | Hosting on Vercel with Neon |
| [docs/OPERATIONS.md](docs/OPERATIONS.md) | Settings, worker, alerts, backups, deleting a learner's data |
| [docs/TUTOR.md](docs/TUTOR.md) | Lesson tutor, its limits and known weak spots |
| [docs/GAPS_LEARNING.md](docs/GAPS_LEARNING.md) | Student and teacher features checked against the requirements |

## UI rules

Untitled UI components only, and no drop shadows. Shadow tokens are zeroed in `src/styles/globals.css`, and
`npm run check:flat` fails on shadow classes. Untitled UI's modal, sidebar and breadcrumb components are paid (PRO),
so those are built here on the same React Aria base and theme (`src/components/ui`, `src/components/shell`).

## Before real students

Not yet run with real credentials:

- **Email.** No safety alert has been sent through a real email service.
- **Google sign-in** and the **AI tutor** are built but have never run against the real services.

Needs people:

- **Math review.** The questions were checked by automated solvers, not by a math educator.
- **Safety review.** Detection of worrying messages is a word list and misses many phrasings.
- **Legal review.** The privacy and accessibility pages are drafts. A student with no consent record counts as covered by the school agreement.
- **Screen readers and printing** have not been tested by hand.

Family billing, a writing studio, voice and state data are planned for a later phase. Billing and writing have tables only
(`src/db/schema/phase2.ts`). The app is not deployed.

## License

[MIT](LICENSE)
