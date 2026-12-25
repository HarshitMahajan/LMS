import type { ReactNode } from "react";

export const Alert = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-lg bg-error-primary px-4 py-3 text-sm font-medium text-error-primary">{children}</p>
);
