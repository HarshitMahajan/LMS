import Link from "next/link";

export const PRODUCT_NAME = "Keystone";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 rounded-md outline-brand focus-visible:outline-2 focus-visible:outline-offset-2">
      <svg viewBox="0 0 32 32" className="size-8" aria-hidden="true">
        <rect width="32" height="32" rx="8" className="fill-brand-600" />
        <path d="M9 9h14l-3.5 14h-7L9 9Z" fill="#fff" />
      </svg>
      <span className="text-lg font-semibold text-primary">{PRODUCT_NAME}</span>
    </Link>
  );
}
