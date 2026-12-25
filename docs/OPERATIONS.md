# Operations

What runs in the background, how safety alerts reach people, and what to do when something fails.

## Settings

| Variable | Needed for | If it is missing |
| --- | --- | --- |
| `DATABASE_URL` | Everything that must survive a restart | Data lives in the server's memory. `npm run worker` refuses to start |
| `RESEND_API_KEY`, `EMAIL_FROM` | Safety emails and inquiry hand-off | No email leaves the app. Alerts stay queued and the safety queue shows a warning |
| `APP_URL` | The link in safety emails | The email tells the reader to open Keystone, without a link |
| `INQUIRY_EMAIL` | Forwarding pilot inquiries | Inquiries are stored and not forwarded |
| `RESEND_INQUIRY_API_KEY` | A key (best: a separate account) for inquiries only, so they cannot use up the quota of safety alerts | Inquiries use `RESEND_API_KEY` and wait while any alert is waiting or failing |
| `TRUSTED_PROXY_HOPS` | Limits per network address for sign-in and inquiries. The number of proxies you run in front of the app that each add to `X-Forwarded-For`; 1 behind one load balancer | Addresses are not known and only the other limits apply (see "Limits"). Never set it higher than the real number: visitors could then invent an address |
| `DEMO_MODE` | Demo sign-in and reset on a production build | Off. Even when `true`, both stop as soon as the database holds any school but the demo one |
| `CRON_SECRET` | `GET /api/cron/tick` and the detailed health report | The cron route answers 404; health only says up or down |
| `SAFETY_ESCALATION_MINUTES` | Wait before the next contact is alerted | 15 |
| `CURRICULUM_PUBLISHERS` | Account ids of the curriculum staff who may publish or retire for every school | Nobody can publish, except demo staff where demo sign-in is on. See "Curriculum authoring" in DATA_MODEL.md |
| `WORKER_INTERVAL_SECONDS` | Pause between worker passes (at least 5) | 30 |

`EMAIL_FROM` must use a domain verified with the email service. The web server and the worker need the same values.

## Running the worker

Choose one. Running both, or several workers, is safe.

- **Long-running process:** `npm run worker`. It finishes the current pass on SIGTERM or Ctrl+C; a second signal stops it at once.
- **Scheduled request:** call `GET /api/cron/tick` every minute with `Authorization: Bearer <CRON_SECRET>`. Less often means slower
  alerts, and after 5 minutes without a pass the safety queue warns that the worker is not running.

Each pass publishes outbox events, plans and sends safety alerts, forwards inquiries, opens delayed follow-ups that are due,
and removes expired sign-ins, account links and roster files older than 24 hours. A failing step is logged and the others still run.
Idle and offline flags are worked out when a class is opened, so they do not depend on the worker.

## Health

`GET /api/health` returns `{"status":"ok"}`, or 503 with `"unavailable"` when storage cannot be reached. With the cron secret it also
returns whether email and the tutor model are configured, and the age of the last worker pass. Alert the on-call person when:

- the status is not 200,
- `worker.running` is false, or
- `emailConfigured` is false on a deployment used by a school.

## Accounts with special access

**Safety staff** can read restricted cases. A school admin creates the first safety account of a school, and only while the school has
never had one and has no case. From then on only active safety staff can add colleagues, give the role, bring someone back or create
their links, under "Safety team" on the safety screen. Giving the role discards the person's password, sessions and earlier links. An
admin can still deactivate a safety account, but not the last active one. Every change shows on the safety screen for two weeks.
The admin sees the first person's invite link unless it goes out by email, so let that person use it right away: it works once.

**People in `CURRICULUM_PUBLISHERS`** change lessons for every school. Their school admin cannot change their role or create links for
them, and a link an admin made earlier stops working. Someone may still know the old password, so create a new link for the person
right after adding them to the list.

**Operator script.** For both groups, when nobody at the school may help:

    npm run staff:link -- --email "name@school.org"
    npm run staff:link -- --email "name@school.org" --make-safety

It prints a link that works once and records it as an operator action in the school's audit log. `--make-safety` also gives the safety
role, for a school whose whole safety team is gone. Confirm the request with the school by phone first; the script cannot.

**Audit log.** Admins do not see rows about cases and alerts (`safety.*`), in lists, search or the CSV, because the time of one can
point to a student. Safety staff see them under "Show safety log". Admins do still see the number of open cases on their overview.

**Student PINs.** Whoever issues a PIN knows it. Issuing one and signing in with one are both in the audit log. A restricted message is
never shown again in the student's own session, so a PIN does not open it.

## Limits

| What | Limit |
| --- | --- |
| Student PIN, per account | Locked after every 5 wrong tries: 15 minutes, doubling up to 24 hours. At most 35 guesses in the first day, about 5 a day after that, 40 if the student signs in daily |
| Staff password, per account | Locked after every 5 wrong tries, 30 minutes at most. Each quiet hour forgives 5 |
| Wrong PINs per address, in 15 minutes | 100 for one class, 1,500 for all classes, 200 with class codes that do not exist |
| Wrong staff passwords per address, in 15 minutes | 40 |
| Inquiries per hour | 5 from one address, 60 in total |
| Request size | 64 KB; roster files 1 MB; curriculum files and skills more. Above that the answer is 413 |

Limits per address need `TRUSTED_PROXY_HOPS`. They and the inquiry limits are counted in memory by each server instance, so several
instances allow several times as much. The locks on accounts are stored in the database and always hold.

## Safety alerts

1. A message in a safety category opens a case. While it is open, later messages from the same student are added to it and all stay
   visible. It appears in the safety queue at once ("In app only": nobody has been contacted yet).
2. An email is queued for the school's first active safety contact, in priority order. It says a case needs review and links to the
   queue. It never contains a name, the message or the category.
3. If nobody acknowledges the case within the escalation time, the next contact is alerted, and so on down the list.
   If an alert is abandoned, the next contact is alerted on the next pass, without waiting.
4. Acknowledging the case in the app cancels alerts that have not been sent. Replying to the email does nothing.

A new kind of serious message (self-harm, abuse, violence) in an open case alerts everyone already told once more, at most every 10
minutes. A repeat that comes sooner is delayed, not dropped.

Each pass sends at most 10 emails per school: 3 from every school first, then the rest. Within a school the students take turns, new
cases of self-harm, abuse or violence first, so no student or school can hold up another. Alerts always go before inquiries.

After the last contact there is no further escalation and no repeat reminder. The case stays open in the queue.

Failed sends are retried after 1, 2, 4, 8, 16, 30 and 30 minutes, then abandoned after 8 attempts. A rejected address is abandoned at
once. Refused settings (bad key, unverified domain) are retried every 5 minutes without using up attempts.

"Accepted by email service" means exactly that. It does not prove that the message reached an inbox or was read.
Only an acknowledgement shows that a person has the case.

### When alerts fail

1. **Contact the school's safety contacts by phone now**, in the agreed order. Do not wait for a fix.
2. Open the safety queue as safety staff. The banner names what is wrong; each case lists who was alerted, attempts, errors and the next try.
3. Fix the cause:
   - *Email is not set up / refused our settings:* correct `RESEND_API_KEY` or `EMAIL_FROM` and restart. Queued alerts go out by themselves.
   - *Rejected address, or no active contact:* a school admin corrects the safety contacts. A contact added while a case is open is alerted on the next pass.
     Correcting the address of a contact whose alert was already abandoned does not resend it; add the person as a new contact.
   - *Worker not running:* restart it, or check the scheduler and its secret. Missed work is picked up.
   - *Every contact abandoned after an outage:* nothing is resent automatically. Phone the contacts.
4. Record what was done in the case's disposition.

Agree with the school before launch: contacts and their order, who covers evenings, weekends and holidays, how fast a case must be
acknowledged, and a phone procedure. Practise an unacknowledged escalation at least once. This service is not an emergency service.

## Pilot inquiries

Inquiries are stored first, then emailed to `INQUIRY_EMAIL`, which is the hand-off to the sales process. `handedOffAt` is set only after
the email is accepted. A refused inquiry is given up at once, a failing one after 14 tries (over four hours), and neither holds up the
others. One that was given up stays stored with `handOff.gaveUp` and is logged as `inquiry.abandoned`: read it in the database. There is no CRM integration: whoever reads that inbox enters the lead.

## Logs

One JSON object per line. Entries hold ids, codes, counts and source locations. Error messages are left out because they can quote what a
person typed. An unexpected error returns a `requestId` (also in the `x-request-id` header); search the logs for it.
Useful events: `worker.tick`, `worker.step_failed`, `delivery.failed`, `delivery.abandoned`, `inquiry.abandoned`, `demo.check_failed`, `safety.escalated`, `outbox.consumer_failed`, `request.failed`.

## Deleting a learner's data

1. A school admin records a deletion request under Data requests and verifies the requester's identity and authority outside the app.
2. The admin marks the request verified, then completes it (the app refuses to complete an unverified request). Completion removes the learner's records and sign-ins and gives a receipt.
   Safety cases under a retention exception are kept, and the receipt says so.
3. Keep the receipt and the request id **outside the database**, in a log that backups of the database do not overwrite. Store the
   school id, the learner's internal id and the date, never the name. Restores depend on this list.
4. Data held elsewhere is not removed by the app: emails already sent (safety emails contain no learner data), exported CSV files, and database backups.
   Backups expire on the provider's schedule. Write the expiry period into the school agreement.

## Restoring a backup

A restore brings back deleted learners and already-sent alerts, so do not put it straight into service.

1. Stop the worker and the scheduler, and take the web app offline.
2. Restore into a **new** database. Leave the damaged one untouched until the end.
3. Run `npm run db:migrate` against the new database.
4. Before anyone can sign in, repeat every deletion completed after the backup was taken, using the list kept outside the database.
   Create, verify and complete a request for each, and compare the receipts.
5. Repeat staff deactivations, roster removals and safety contact changes made after the backup. Delete all rows of `auth_session` so everyone signs in again.
6. Review open safety cases before starting the worker. Restored cases may have been acknowledged since, and unsent alerts will go out:
   acknowledge handled cases first. The email service only suppresses duplicates for 24 hours.
7. Point `DATABASE_URL` at the new database, start the web app, check `/api/health`, then start the worker.
8. Tell the school which period of learner work was lost.

Practise a restore with a deletion replay before the pilot, and record the date and how long it took.
