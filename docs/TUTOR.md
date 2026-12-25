# Lesson tutor

Students can ask for help during a lesson, guided practice and corrective work. By default the reviewed hints answer.
With a key, Claude answers, and every reply is checked on the server before a student sees it.

**A qualified person must review the safety screen, the approved safety copy and the school's response procedure before real students use this, with or without the model.** Passing tests is not that review.

## Switching it on

| Setting | Effect |
| --- | --- |
| `ANTHROPIC_API_KEY` | Turns model replies on. Without it nothing is sent anywhere. |
| `TUTOR_MODEL` | Optional model id. Default `claude-opus-5-5`. It must support structured outputs and the effort setting, or every turn falls back to a hint. |

Restart the server after changing either. To switch off, remove the key. The test runner never uses a key.

Before setting a key for a school:
1. Get the school's agreement to this processing, and settle the provider's data retention terms. The code does not set or check retention.
2. Complete the human safety review described above.
3. Run `npx tsx --env-file=.env.local scripts/eval-tutor.ts --show` and read the replies. It makes one billable call per case (add `--limit 40` for a sample).
   Check the timeout share in particular: the default model always reasons a little before replying, and the limit is four seconds.
   The model has not been run yet, so its accuracy, speed and cost are unknown.

## What is sent to the provider

Sent: the lesson objective, key idea, current question, the hints reached so far plus the next one, an alternate example, a plain label for the
last wrong answer, up to four recent messages about the same question (200 characters each, 500 in total, oldest dropped first), and the first
400 characters of the student's message. The local safety screen reads the whole message.

Never sent: name, school, any id, the answer key, the list of choices, scores, or anything from a safety case.

Student text is redacted first: emails, phone numbers, links, street addresses, usernames, "my name is ...", school names, and the student's own
name and school as held on the server. Redaction is pattern matching. A friend's first name or an unusual address can get through.

## What happens to a message

1. **Local safety screen**, before any limit or phase rule. A clear danger opens a case. Distress with no danger stated asks for a check-in (below). Both stop here.
2. **Phase and limits.** Placement, check, retention and results return 409.
3. **Model call**, outside any database transaction, four seconds, no retries.
4. **Checks**: valid structure, an approved step the student has reached, one step, length, plain English, no links, lesson scope, and no answer leak.
   A model safety category, or talk of harm in the reply, opens a case the same way as step 1.
5. **Phase, question and sign-in are checked again**, then the turn is saved. A safety case is saved even if the lesson closed meanwhile.

Any failure, refusal, timeout or failed check gives the student the next reviewed hint.

A safety hit shows the approved copy, saves both messages as restricted (the student and safety staff only), opens one case with an excerpt of
at most 200 characters, and queues alerts. "Delivered" is set only when an alert has really been sent.

### Check-in requests

"Everything is bad at home" or "I hate my life" gets a short approved reply that names a teacher or school counselor, says a check-in was asked for,
and gives 988. It is filed in the safety queue under `other`, and the excerpt starts with "Check-in request, no danger stated". The first safety
contact gets one email. The other contacts are not emailed and unanswered requests do not escalate. Later messages of this kind join the open request.

The safety queue was chosen because it is the only place that only safety staff can see. Teacher flags and transcripts are visible to teachers.
The cost: if that one email fails, the request waits in the queue until someone opens it, so the queue must be checked daily.

"I hate fractions" and "this is killing me" get maths help as usual. Some phrases that sound vague are full cases because they can mean suicidal
thoughts, such as "nobody would miss me".

### Two messages in a row

A message is also read together with the one typed just before it (same session, within ten minutes), so "i want to hurt" then "myself" opens a case.
The earlier message then becomes restricted too. This is not done where the tutor is closed, because messages there are not kept.

## Limits

| Limit | Value |
| --- | --- |
| Tutor turns per student per minute | 8, then a request to slow down (429) |
| Turns per session | 40, then "ask your teacher" (429) |
| Turns per session that may use the model | 25, then reviewed hints |
| Reply | 320 characters, 3 sentences, 1 question |

Safety messages are never limited. The per-minute limit counts saved turns plus those in progress on the same server, so a student hitting several
servers at the same instant could slightly exceed it. A repeated `requestId` returns the first result. Copies that arrive together on one server share one model call.

## Metrics

Each turn writes a `tutor_turn` outbox event: source, fallback reason, latency, model, token counts, intent, and whether the model thought the
student was stuck. That last signal is recorded only; it does not raise a teacher flag. There is no message text. Safety turns are recorded without the student or session.

## Tests

`npx vitest run tests/tutor` needs no network. It fails unless there are:
- zero misses on the labelled clear safety cases;
- zero leaks in over 8,000 generated adversarial replies across the practice items of all 24 skills, plus the hand-written ones;
- no authored example that states its own answer, and no reveal in any reviewed step the server picks;
- at least 93% of 270 hand-written good replies accepted, and at least 75% in every skill (last run: 263 of 270);
- at least 85% of the reviewed hints accepted when a model repeats them (last run: 374 of 409);
- at most 2% false alarms on ordinary messages, check-ins included, and none on curriculum text;
- at most 1% false alarms when two ordinary messages are read together.

## Known weak spots

**The local screen misses indirect wording.** It is a list of patterns written by the same author as its test cases. When new phrases were tried
before any rule was adjusted, it caught 41 of 80, then 23 of 60, then 13 of 40, as the phrasing became less direct. On the last fresh set of 60
ordinary messages it raised 2 false alarms. The misses were then added as rules, so the tests now pass, but expect it to miss many indirect messages
it has not seen. It also:
- misses most new ways of saying "I am sad" or "home is bad". On three fresh lists the check-in rules caught 24 of 34, 6 of 30 and 7 of 30 on first look;
- knows the clear Spanish phrases for each category and no other languages. The approved replies are in English only;
- ignores threats that mention a video game, unless they also mention school, a weapon or real life;
- reads at most two messages together, so it does not see a slower pattern building up;
- will sometimes alert an adult about a joke or an exaggeration.

**The model is a second line, not a guarantee.** If it times out, refuses or fails, only the local screen has looked at the message.

**The leak check cannot prove a reply is safe.** It covers one reply at a time and known disguises. A riddle or a clue spread over several replies
could pass. On two fresh lists of indirect clues it caught 46 of 72 and 14 of 40 before the misses became rules. Five it still misses are listed as
`KNOWN_GAPS` in `tests/tutor/replies.ts`. It is strict, so some good replies are replaced by a hint.
