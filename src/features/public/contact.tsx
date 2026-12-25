"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { Button } from "@/components/base/buttons/button";
import { Input } from "@/components/base/input/input";
import { NativeSelect } from "@/components/base/select/select-native";
import { TextArea } from "@/components/base/textarea/textarea";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { inquiryBody, type InquiryBody } from "@/domain/contracts";
import { api } from "@/lib/api";
import { PublicPage } from "./site-frame";

type Field = keyof InquiryBody;
const EMPTY: Record<Field, string> = { name: "", workEmail: "", role: "", school: "", state: "", grades: "", students: "", needs: "" };
/** The same limits as inquiryBody. */
const MAX: Record<Field, number> = { name: 120, workEmail: 254, role: 40, school: 200, state: 60, grades: 60, students: 6, needs: 1000 };
const MESSAGES: Record<Field, string> = {
  name: "Enter your name (at least 2 characters).",
  workEmail: "Enter a work email, such as name@school.org.",
  role: "Choose your role.",
  school: "Enter your school or district.",
  state: "Enter the state, such as OH or Ohio.",
  grades: "Enter the grades, such as 6 or 5-7.",
  students: "Enter a whole number of students from 1 to 100,000.",
  needs: "Keep this under 1,000 characters.",
};
const ROLE_OPTIONS = [
  { value: "", label: "Select a role" },
  { value: "principal", label: "Principal" },
  { value: "intervention_director", label: "Intervention director" },
  { value: "math_lead", label: "Math curriculum lead" },
  { value: "teacher", label: "Teacher" },
  { value: "district_it", label: "District IT" },
  { value: "other", label: "Other" },
];

export function Contact() {
  const form = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState("");
  const [busy, setBusy] = useState(false);
  const [reference, setReference] = useState("");
  const [forwarding, setForwarding] = useState(false);

  const set = (field: Field) => (value: string) => {
    setValues((v) => ({ ...v, [field]: value }));
    setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const bind = (field: Field) => ({
    name: field, maxLength: MAX[field], value: values[field], onChange: set(field), isInvalid: !!errors[field], hint: errors[field], validationBehavior: "aria" as const,
  });

  async function submit(event: FormEvent) {
    event.preventDefault();
    const trimmed = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v.trim()]));
    const parsed = inquiryBody.safeParse({ ...trimmed, needs: trimmed.needs || undefined });
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) next[issue.path[0] as Field] = MESSAGES[issue.path[0] as Field];
      setErrors(next);
      setFailure("Check the highlighted fields.");
      requestAnimationFrame(() => form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus());
      return;
    }
    setBusy(true);
    setFailure("");
    try {
      const saved = await api.inquiry(parsed.data);
      setForwarding(Boolean(saved.forwarding));
      setReference(saved.reference);
    } catch (e) {
      setFailure(e instanceof Error ? `${e.message} Your inquiry was not sent. Your entries are still here.` : "Your inquiry was not sent.");
    }
    setBusy(false);
  }

  if (reference) {
    return (
      <PublicPage title="Inquiry received">
        <Card>
          <CardHeader title="Keep your reference" />
          <CardBody className="flex flex-col items-start gap-4">
            <p role="status" className="text-md text-primary">Reference <strong className="font-semibold break-all">{reference}</strong></p>
            <h3 className="text-md font-semibold text-primary">What happens next</h3>
            <ol className="list-decimal space-y-2 pl-5 text-md text-tertiary">
              <li>We review your grades, schedule and needs against what the pilot covers.</li>
              <li>If it could fit, we reply to your work email to arrange a discovery conversation.</li>
              <li>Before any student information is shared, the school agrees the pilot scope and data terms.</li>
            </ol>
            {!forwarding && <p className="text-sm text-tertiary">Your inquiry is saved. This site has no inbox connected yet, so nobody has been emailed about it.</p>}
            <div className="flex flex-wrap gap-3">
              <Button href="/demo">Explore the demo</Button>
              <Button color="secondary" onClick={() => { setValues(EMPTY); setReference(""); }}>Send another inquiry</Button>
            </div>
          </CardBody>
        </Card>
      </PublicPage>
    );
  }

  return (
    <PublicPage title="Ask about a school pilot" intro="For adults at schools and districts. Please do not include any student names or student information.">
      <Card>
        <CardBody>
          <form ref={form} onSubmit={submit} noValidate className="grid items-start gap-5 sm:grid-cols-2">
            <Input label="Your name" isRequired autoComplete="name" {...bind("name")} />
            <Input label="Work email" type="email" isRequired autoComplete="email" {...bind("workEmail")} />
            <NativeSelect
              label="Your role"
              name="role"
              required
              options={ROLE_OPTIONS}
              value={values.role}
              onChange={(e) => set("role")(e.target.value)}
              aria-invalid={errors.role ? true : undefined}
              hint={errors.role}
              selectClassName={errors.role ? "w-full ring-error_subtle" : "w-full"}
              className="[&>span]:text-error-primary"
            />
            <Input label="School or district" isRequired autoComplete="organization" {...bind("school")} />
            <Input label="State" isRequired autoComplete="address-level1" {...bind("state")} />
            <Input label="Grades" isRequired placeholder="5-7" {...bind("grades")} />
            <Input label="Approximate number of students" isRequired inputMode="numeric" {...bind("students")} />
            <TextArea
              label="What are you trying to solve? (optional)"
              rows={4}
              className="sm:col-span-2"
              {...bind("needs")}
              hint={errors.needs ?? `${values.needs.length} of 1,000 characters`}
            />
            {failure && <p role="alert" className="text-sm font-medium text-error-primary sm:col-span-2">{failure}</p>}
            <p className="text-sm text-tertiary sm:col-span-2">
              We use these details to respond to your inquiry. See the <Link href="/privacy" className="rounded font-semibold text-brand-secondary underline outline-brand focus-visible:outline-2">draft privacy notice</Link>.
            </p>
            <div className="sm:col-span-2"><Button type="submit" size="lg" isLoading={busy} showTextWhileLoading>Send inquiry</Button></div>
          </form>
        </CardBody>
      </Card>
    </PublicPage>
  );
}
