# Deploy on Vercel and Neon

`vercel.json` already sets the region (`iad1`, next to the Neon project in AWS us-east-1) and one daily scheduled job.

## 1. Database

Run these on your own machine against the database you will use. They need the direct connection string in `DATABASE_URL_DIRECT`.

```bash
npm run db:migrate
npm run db:seed                 # with the demo school
npm run db:seed -- --no-demo    # instead, for a database that will hold a real school
npm run db:check
```

Migrations do not run during a Vercel build. Run `db:migrate` before deploying a version that adds one.

## 2. Vercel project

Import the GitHub repository. Keep the detected Next.js settings and add these environment variables:

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | Neon's **pooled** connection string (the host contains `-pooler`). Without it data is kept in memory and lost |
| `CRON_SECRET` | A long random value, such as the output of `openssl rand -hex 32`. Vercel sends it to the scheduled job by itself |
| `TRUSTED_PROXY_HOPS` | `1` |
| `DEMO_MODE` | `true` only for a demo. Anyone with the address can then sign in as any demo person and reset the data, unless the demo account below is set. Leave it unset for a real school |
| `DEMO_ACCOUNT_EMAIL`, `DEMO_ACCOUNT_PASSWORD` | Optional, demo only. One sign-in for every role: it opens as school admin, and "View as" in the menu switches. The demo then opens only with it |

Set them for Production. Preview deployments need their own `DATABASE_URL`, pointing at another Neon branch, or they change production data.

Leave `RESEND_API_KEY`, `EMAIL_FROM`, `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` unset while email and Google sign-in are paused.

## 3. Check

- `https://<your address>/api/health` answers `{"status":"ok"}`.
- Sign in, answer a question as a student, redeploy, and check that the answer is still there.

## While email is paused

- **Nobody is notified of a safety concern.** The case only appears in the safety queue, which shows a warning. Someone has to check it in person.
- Password resets go through the school admin, who passes on a one-time link. Invites already work that way.
- The daily job is enough: it opens due follow-ups and removes expired data. The queue still says the background worker is not running
  between runs, because alerts would need it more often.

When you turn email on, change the schedule in `vercel.json` to `* * * * *`. Vercel's Hobby plan only allows daily jobs, so that needs Pro.
