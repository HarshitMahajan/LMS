import type { AuthorizationKind, VerifyMethod } from "@/domain/contracts";
import type { DataRequestStatus, DataRequestType, Role } from "@/domain/enums";

export const ROLE_LABEL: Record<Role, string> = { student: "Student", teacher: "Teacher", school_admin: "School admin", curriculum: "Curriculum staff", safety: "Safety staff" };
export const REQUEST_TYPE_LABEL: Record<DataRequestType, string> = { access: "Access", correction: "Correction", deletion: "Deletion" };
export const REQUEST_STATUS: Record<DataRequestStatus, { label: string; color: "gray" | "blue" | "success" | "error" }> = {
  received: { label: "Received", color: "gray" },
  verified: { label: "Verified", color: "blue" },
  completed: { label: "Completed", color: "success" },
  rejected: { label: "Rejected", color: "error" },
};
export const AUTHORIZATION_LABEL: Record<AuthorizationKind, string> = {
  school_agreement: "School agreement", guardian_consent: "Guardian consent", staff_access: "Staff access", support_access: "Support access",
};
export const VERIFY_LABEL: Record<VerifyMethod, string> = {
  in_person: "In person, with identification", known_contact: "Through contact details already on file", signed_form: "Signed school request form",
};
/** "data_request.completed" reads as "Data request: completed". */
export function actionLabel(action: string): string {
  const [area, what] = action.replaceAll("_", " ").split(".");
  return `${area.charAt(0).toUpperCase()}${area.slice(1)}${what ? `: ${what}` : ""}`;
}
