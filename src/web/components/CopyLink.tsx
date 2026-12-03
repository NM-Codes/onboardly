import { useState } from "react";
import { Mail } from "lucide-react";
import { Button } from "@/components/motion/button/base";
import { brand } from "../brand";
import { safeMailto } from "../lib/url";

/**
 * A mailto: URL that opens the handler's own mail program with the student's link filled in. Nothing is sent by
 * Onboardly and the link never passes a third party. Returns null for a missing or malformed address, so a value like
 * "a@b.se?cc=…" can never add mail headers; subject and body are percent-encoded for the same reason.
 */
export function studentLinkMailto(email: string, studentName: string, link: string): string | null {
  const to = safeMailto(email.trim());
  if (!to) return null;
  const firstName = studentName.trim().split(/\s+/)[0] || "there";
  const subject = `Your onboarding at ${brand.name}`;
  const body = [
    `Hi ${firstName},`,
    "",
    `Welcome to ${brand.name}! Here is your personal link to your onboarding:`,
    "",
    link,
    "",
    "You don't need an account. Please keep the link to yourself.",
  ].join("\n");
  return `${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** Shows a secret student link with a copy button. The link is the only place the token is ever visible. */
export function CopyLink({ link, email, studentName }: { link: string; email?: string; studentName?: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);
  const mailto = email ? studentLinkMailto(email, studentName ?? "", link) : null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <p className="break-all rounded-xl border border-border bg-background px-3 py-2 font-mono text-sm">{link}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button type="button" onClick={copy}>
          Copy link
        </Button>
        {mailto ? (
          <a
            href={mailto}
            aria-label={`Email link to ${studentName || email}`}
            className="inline-flex min-h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground"
          >
            <Mail aria-hidden="true" className="size-4" />
            Email link
          </a>
        ) : null}
        {result === "copied" ? (
          <span role="status" className="text-sm text-brand">
            Copied to clipboard.
          </span>
        ) : null}
        {result === "failed" ? (
          <span role="alert" className="text-sm text-destructive">
            Could not copy automatically. Select the link above and copy it by hand.
          </span>
        ) : null}
      </div>
    </div>
  );
}
