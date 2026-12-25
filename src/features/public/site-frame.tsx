"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button } from "@/components/base/buttons/button";
import { Logo, PRODUCT_NAME } from "@/components/shell/logo";
import { cx } from "@/utils/cx";

const LINKS = [
  { href: "/demo", label: "Demo" },
  { href: "/practice", label: "Free practice" },
  { href: "/contact", label: "Pilot inquiry" },
];
const FOOTER_LINKS = [...LINKS, { href: "/sign-in", label: "Sign in" }, { href: "/privacy", label: "Privacy (draft)" }, { href: "/accessibility", label: "Accessibility (draft)" }];
const linkClass = "rounded-md outline-brand focus-visible:outline-2 focus-visible:outline-offset-2";

/** Header and footer shared by every public page. */
export function SiteFrame({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div className="flex min-h-dvh flex-col bg-primary">
      <a href="#main" className="sr-only rounded-lg bg-primary px-4 py-2 text-sm font-semibold focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:ring-2 focus:ring-brand">
        Skip to content
      </a>
      <header className="border-b border-secondary print:hidden">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 md:px-8">
          <Logo />
          <div className="order-2 md:order-3">
            <Button href="/sign-in" color="secondary">Sign in</Button>
          </div>
          <nav aria-label="Site" className="order-3 w-full md:order-2 md:mr-auto md:w-auto">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {LINKS.map((l) => {
                const current = pathname === l.href || pathname.startsWith(`${l.href}/`);
                return (
                  <li key={l.href}>
                    <Link href={l.href} aria-current={current ? "page" : undefined} className={cx(linkClass, "text-sm font-semibold", current ? "text-brand-secondary underline underline-offset-4" : "text-tertiary hover:text-secondary")}>
                      {l.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
        </div>
      </header>
      <main id="main" className="flex-1">{children}</main>
      <footer className="border-t border-secondary print:hidden">
        <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-8 md:px-8">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-5 gap-y-2">
              {FOOTER_LINKS.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className={cx(linkClass, "text-sm font-semibold text-tertiary hover:text-secondary")}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
          <p className="text-sm text-tertiary">{PRODUCT_NAME} is a math intervention workspace in pilot development. All names and records shown on this site are synthetic.</p>
        </div>
      </footer>
    </div>
  );
}

/** Narrow centred page body with a heading. */
export function PublicPage({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  return (
    <SiteFrame>
      <div className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-10 md:px-8 md:py-14">
        <header>
          <h1 className="text-display-sm font-semibold text-primary">{title}</h1>
          {intro && <p className="mt-3 text-lg text-tertiary">{intro}</p>}
        </header>
        {children}
      </div>
    </SiteFrame>
  );
}
