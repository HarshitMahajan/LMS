/** Outgoing email through Resend's HTTP API. The only place that talks to the email service. */

export interface Email {
  to: string;
  subject: string;
  text: string;
  /** Repeating a send with the same key within 24 hours never produces a second email. */
  idempotencyKey: string;
  /** Inquiries go out with a key of their own if there is one, so they cannot use up the quota of safety alerts. */
  use?: "inquiry";
}
export type SendEmail = (email: Email) => Promise<{ id: string | null }>;

/**
 * `configuration`: our settings are wrong, so no recipient can be reached until someone fixes them.
 * `rejected`: this message will never be accepted. `temporary`: worth trying again; it may even have been accepted.
 */
export type EmailErrorKind = "configuration" | "rejected" | "temporary";

const REASONS: Record<EmailErrorKind, string> = {
  configuration: "The email service refused our settings.",
  rejected: "The email service rejected this address or message.",
  temporary: "The email service did not confirm the message.",
};

/** The message never contains the recipient or the provider's reply, so it is safe to store and log. */
export class EmailError extends Error {
  constructor(public kind: EmailErrorKind, public code: string) {
    super(REASONS[kind]);
    this.name = "EmailError";
  }
}

const TIMEOUT_MS = 10_000;

const apiKey = (use?: Email["use"]) => (use === "inquiry" && process.env.RESEND_INQUIRY_API_KEY?.trim()) || process.env.RESEND_API_KEY?.trim();
const canSend = (use?: Email["use"]) => Boolean(apiKey(use) && process.env.EMAIL_FROM?.trim());

/** For safety alerts and account links. */
export const emailConfigured = () => canSend();

/** Pilot inquiries are only emailed when an inbox is named as well. */
export const inquiryEmailConfigured = () => canSend("inquiry") && Boolean(process.env.INQUIRY_EMAIL?.trim());
export const inquiriesHaveOwnKey = () => Boolean(process.env.RESEND_INQUIRY_API_KEY?.trim());

function classify(status: number, name: string): EmailErrorKind {
  if (name === "invalid_from_address" || name === "missing_api_key" || name === "invalid_api_key") return "configuration";
  if (status === 401 || status === 403) return "configuration";
  // A repeated key whose first request is still running, rate limits and quotas all clear with time.
  if (name === "invalid_idempotent_request") return "rejected";
  if (status === 408 || status === 409 || status === 425 || status === 429 || status >= 500) return "temporary";
  return "rejected";
}

export const sendEmail: SendEmail = async ({ to, subject, text, idempotencyKey, use }) => {
  if (!canSend(use)) throw new EmailError("configuration", "not_configured");
  let response: Response;
  let body: { id?: unknown; name?: unknown } | null;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey(use)}`, "content-type": "application/json",
        "user-agent": "keystone-lms", "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify({ from: process.env.EMAIL_FROM!.trim(), to: [to], subject, text }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    body = (await response.json().catch(() => null)) as typeof body;
  } catch (error) {
    throw new EmailError("temporary", error instanceof Error && error.name === "TimeoutError" ? "timeout" : "network");
  }
  if (response.ok) return { id: typeof body?.id === "string" ? body.id : null };
  const name = typeof body?.name === "string" && /^[a-z_]{1,60}$/.test(body.name) ? body.name : `http_${response.status}`;
  throw new EmailError(classify(response.status, name), name);
};
