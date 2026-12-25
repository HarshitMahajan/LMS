/** The requests people wait for, one after another on a quiet server, with what each asked of the database. */
import * as studentLogin from "@/app/api/auth/student-login/route";
import * as staffLogin from "@/app/api/auth/login/route";
import * as assignmentsRoute from "@/app/api/classes/[id]/assignments/route";
import * as groupsRoute from "@/app/api/classes/[id]/groups/route";
import * as reportRoute from "@/app/api/classes/[id]/report/route";
import * as classRoute from "@/app/api/classes/[id]/route";
import * as learnerRoute from "@/app/api/classes/[id]/students/[studentId]/route";
import * as classesRoute from "@/app/api/classes/route";
import * as heartbeatRoute from "@/app/api/sessions/[id]/heartbeat/route";
import * as submitRoute from "@/app/api/sessions/[id]/submit/route";
import * as progressRoute from "@/app/api/students/me/progress/route";
import type { Session } from "@/domain/contracts";
import { refreshCurriculum } from "@/server/curriculum/registry";
import { getItem } from "@/server/curriculum/release";
import { hashSecret } from "@/server/passwords";
import type { Trace } from "@/server/store/postgres";
import type { Repository } from "@/server/store/repository";
import { call, student } from "../../server/helpers";

export interface Measured { request: string; ms: number; roundTrips: number; transactions: number; limit: number }

/** `limit` is the most round trips each may take. A loaded release is assumed; checking for a new one adds at most one every 5 seconds. */
export async function measureRequests(repository: Repository, traces: Trace[]): Promise<Measured[]> {
  const [password, pin] = await Promise.all([hashSecret("a long test phrase", "password"), hashSecret("482915", "pin")]);
  const updatedAt = new Date().toISOString();
  const { email, externalId } = await repository.transaction(async (db) => {
    await db.scope("sch-cedar");
    for (const [id, secretHash] of [["usr-teacher", password], ["stu-elena", pin]]) await db.credentials.put({ id, secretHash, mustChange: false, failedAttempts: 0, lockedUntil: null, updatedAt });
    return { email: (await db.users.get("usr-teacher"))!.email!, externalId: (await db.users.get("stu-elena"))!.externalId! };
  });
  const measured: Measured[] = [];
  const time = async <T extends { status: number }>(request: string, limit: number, work: () => Promise<T>): Promise<T> => {
    await refreshCurriculum(repository, true);
    traces.length = 0;
    const started = performance.now();
    const result = await work();
    const ms = Math.round(performance.now() - started);
    if (result.status !== 200) throw new Error(`${request} answered ${result.status}`);
    measured.push({ request, ms, transactions: traces.length, roundTrips: traces.reduce((n, t) => n + t.roundTrips, 0), limit });
    return result;
  };
  const cookieOf = (result: { response: Response }) => result.response.headers.get("set-cookie")!.split(";")[0];

  const teacher = cookieOf(await time("staff sign-in", 4, () => call(staffLogin.POST, { body: { email, password: "a long test phrase" } })));
  const cookie = cookieOf(await time("student sign-in", 4, () => call(studentLogin.POST, { body: { classCode: "CEDAR6", studentId: externalId, pin: "482915" } })));

  const params = { id: "cls-math6" };
  await time("class list", 4, () => call(classesRoute.GET, { cookie: teacher }));
  await time("class page", 4, () => call(classRoute.GET, { cookie: teacher, params }));
  await time("assignments", 4, () => call(assignmentsRoute.GET, { cookie: teacher, params }));
  await time("groups", 4, () => call(groupsRoute.GET, { cookie: teacher, params }));
  await time("report", 4, () => call(reportRoute.GET, { cookie: teacher, params }));
  await time("student page", 4, () => call(learnerRoute.GET, { cookie: teacher, params: { ...params, studentId: "stu-elena" } }));

  // Elena has a follow-up waiting: three answers and a submit.
  const elena = student(cookie);
  const sessionId = (await elena.today()).sessionId!;
  await time("progress", 3, () => call(progressRoute.GET, { cookie }));
  await time("heartbeat", 3, () => call(heartbeatRoute.POST, { cookie, params: { id: sessionId }, body: {} }));
  let session: Session = await elena.session(sessionId);
  for (const [i, item] of session.items.entries()) {
    session = (await time(`answer ${i + 1}`, 3, () => elena.respondRaw(session, item.id, getItem(item.id)!.answer))).data.session;
  }
  await time("submit", 4, () => call(submitRoute.POST, { cookie, params: { id: sessionId }, body: {} }));
  return measured;
}
