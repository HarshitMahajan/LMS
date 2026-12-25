import { PublicPage } from "./site-frame";

export interface PolicySection { heading: string; body?: string; points?: string[] }

/** Plain-language draft documents. Always marked as unreviewed. */
export function PolicyPage({ title, intro, sections }: { title: string; intro: string; sections: PolicySection[] }) {
  return (
    <PublicPage title={title} intro={intro}>
      <p className="rounded-lg bg-warning-primary px-4 py-3 text-sm font-semibold text-warning-primary">
        Draft, pending legal review. This describes proposed practice for a school pilot. It is not a final policy, a contract or a statement of legal compliance.
      </p>
      {sections.map((s) => (
        <section key={s.heading} className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold text-primary">{s.heading}</h2>
          {s.body && <p className="text-md text-tertiary">{s.body}</p>}
          {s.points && <ul className="list-disc space-y-2 pl-5 text-md text-tertiary">{s.points.map((p) => <li key={p}>{p}</li>)}</ul>}
        </section>
      ))}
    </PublicPage>
  );
}
