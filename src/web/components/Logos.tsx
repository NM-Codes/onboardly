import type { ReactNode } from "react";
import { Link } from "react-router";
import { Brand } from "./Brand";

/** Product mark (Onboardly) first, then the customer's logo, as in co-branded apps. */
export function Logos({ productHref }: { productHref?: string }) {
  const product = (
    <>
      <img src="/onboardly-logo.svg" alt="" className="size-8 shrink-0" />
      {/* Name is visible from sm up; on phones the mark alone saves room but the name stays for screen readers. */}
      <span className="sr-only text-base font-semibold sm:not-sr-only">Onboardly</span>
    </>
  );
  const wrap = (children: ReactNode) =>
    productHref ? (
      <Link to={productHref} className="flex items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
        {children}
      </Link>
    ) : (
      <div className="flex items-center gap-2">{children}</div>
    );
  return (
    <div className="flex min-w-0 items-center gap-3">
      {wrap(product)}
      <span aria-hidden className="h-7 w-px bg-border" />
      <Brand className="h-9" />
    </div>
  );
}
