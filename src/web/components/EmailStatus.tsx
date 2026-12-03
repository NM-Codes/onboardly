import type { EmailResult } from "@shared/types";
import { cn } from "@/lib/utils";

/** What happened when Onboardly tried to email the student's link; null when nothing was tried (no address). */
export function emailStatusText(result: EmailResult | undefined, address: string): string | null {
  if (!result) return null;
  if (result.status === "sent") return `Email sent to ${address}.`;
  return result.reason === "limit_reached"
    ? "Email limit reached for this demo – copy the link instead."
    : "Email sending is limited in this demo – copy the link instead.";
}

/**
 * A polite live region for the email outcome. It stays in the page while empty, so screen readers announce the text
 * when it appears; with no text it takes no room.
 */
export function EmailStatus({ result, address }: { result: EmailResult | undefined; address: string }) {
  const text = emailStatusText(result, address);
  return (
    <p role="status" className={cn("text-sm", !text && "sr-only", result?.status === "sent" ? "font-medium text-brand" : "text-foreground")}>
      {text}
    </p>
  );
}
