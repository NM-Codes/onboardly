import { useState } from "react";
import { Button } from "@/components/motion/button/base";

/** Shows a secret student link with a copy button. The link is the only place the token is ever visible. */
export function CopyLink({ link }: { link: string }) {
  const [result, setResult] = useState<"copied" | "failed" | null>(null);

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
