import { Badge } from "@/components/base/badges/badges";
import { Button } from "@/components/base/buttons/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { POLICY } from "@/domain/enums";
import { SAMPLE_FLAGS, SAMPLE_PATH } from "./sample-data";
import { SiteFrame } from "./site-frame";

const SampleBadge = () => <Badge type="modern" size="sm">Sample data</Badge>;
const STATE_COLOR = { Validated: "success", "Working on now": "brand", "Assigned goal": "gray" } as const;

function PathFragment() {
  return (
    <Card>
      <CardHeader title="Why this comes first" description="Build equivalent ratios before starting unit rates." actions={<SampleBadge />} />
      <CardBody>
        <ol className="flex flex-col gap-3">
          {SAMPLE_PATH.map((s, i) => (
            <li key={s.title} className="flex flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-3 ring-1 ring-secondary ring-inset">
              <span className="text-sm font-medium text-primary">{i + 1}. {s.title}</span>
              <Badge size="sm" color={STATE_COLOR[s.state]}>{s.state}</Badge>
            </li>
          ))}
        </ol>
      </CardBody>
    </Card>
  );
}

function CheckFragment() {
  return (
    <Card>
      <CardHeader title="Independent check" description={`${POLICY.checkLength} new questions. No hints or tutor.`} actions={<SampleBadge />} />
      <CardBody>
        <p className="text-sm font-medium text-tertiary">Question 3 of {POLICY.checkLength}</p>
        <p className="mt-2 text-md text-primary">A trail mix uses 3 cups of oats for every 2 cups of raisins. With 12 cups of oats, how many cups of raisins keep the same ratio?</p>
        <p className="mt-4 rounded-lg bg-secondary px-4 py-3 text-sm text-secondary">Answers are saved as you go. Results appear only after you submit all {POLICY.checkLength}.</p>
      </CardBody>
    </Card>
  );
}

function QueueFragment() {
  return (
    <Card>
      <CardHeader title="Needs attention" description="Each flag says what was observed and when." actions={<SampleBadge />} />
      <ul className="divide-y divide-secondary">
        {SAMPLE_FLAGS.map((f) => (
          <li key={f.name} className="px-4 py-4 md:px-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-primary">{f.name}</p>
              <Badge size="sm" color="warning">{f.title}</Badge>
            </div>
            <p className="mt-1 text-sm text-tertiary">{f.reason}</p>
            <p className="mt-1 text-xs text-tertiary">{f.when}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const STEPS = [
  {
    title: "Find the missing prerequisite",
    body: "A short placement check estimates where to start. If a skill the goal depends on is missing, the student works on that first, and both student and teacher can read why.",
    fragment: <PathFragment />,
  },
  {
    title: "Check it independently",
    body: `After a lesson and guided practice, the student answers ${POLICY.checkLength} unseen questions without help. ${POLICY.checkPass} correct records the skill as validated. A follow-up ${POLICY.retentionMinDays} to ${POLICY.retentionMaxDays} days later checks that it stuck.`,
    fragment: <CheckFragment />,
  },
  {
    title: "See who needs you now",
    body: "The teacher queue lists repeated errors, inactivity and lost connections separately, with the reason and time, so you can decide whom to sit with.",
    fragment: <QueueFragment />,
  },
];

export function Landing() {
  return (
    <SiteFrame>
      <section className="border-b border-secondary">
        <div className="mx-auto max-w-6xl px-4 py-14 md:px-8 md:py-20">
          <p className="text-sm font-semibold text-brand-secondary">Math intervention for grades 5 to 7</p>
          <h1 className="mt-3 max-w-3xl text-display-md font-semibold text-balance text-primary md:text-display-lg">
            Find the skill a student is missing. Then check they can do it alone.
          </h1>
          <p className="mt-4 max-w-2xl text-lg text-tertiary">
            A workspace for scheduled intervention blocks, starting with fractions, ratios and proportional relationships. Currently preparing school pilots.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Button size="xl" href="/demo">Try the demo</Button>
            <Button size="xl" color="secondary" href="/contact">Ask about a pilot</Button>
          </div>
        </div>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 py-16 md:px-8">
        {STEPS.map((s) => (
          <section key={s.title} className="grid items-center gap-6 lg:grid-cols-2 lg:gap-12">
            <div>
              <h2 className="text-display-xs font-semibold text-primary">{s.title}</h2>
              <p className="mt-3 text-md text-tertiary">{s.body}</p>
            </div>
            {s.fragment}
          </section>
        ))}
      </div>

      <section className="border-t border-secondary bg-secondary">
        <div className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-14 md:px-8">
          <h2 className="text-display-xs font-semibold text-primary">Where the product stands</h2>
          <p className="max-w-3xl text-md text-tertiary">
            This is a pilot-stage product. We have no learning-outcome results to report yet, and a pilot is how we would measure them with you, using counts and denominators you can inspect. The demo runs entirely on synthetic data.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button size="lg" href="/contact">Start a pilot inquiry</Button>
            <Button size="lg" color="secondary" href="/practice">Try free practice</Button>
          </div>
        </div>
      </section>
    </SiteFrame>
  );
}
