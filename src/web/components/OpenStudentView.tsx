import { ExternalLink } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/motion/button/base";
import { ApiError, previewLink } from "../api";
import { CopyLink } from "./CopyLink";

/**
 * Demo only: opens a student's own view in a new tab. The tab is opened synchronously in the click (a tab opened
 * after an await is treated as a popup and blocked), then pointed at a fresh link once the server has made it.
 * Shared by the button on a student's page and the one in the demo banner.
 */
export function useOpenStudentView(onOpened?: () => void) {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  // The student can change while the request runs: then the caller is gone and must not touch any state.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [blockedLink, setBlockedLink] = useState<string | null>(null);

  async function open(id: number) {
    // Stays focusable while busy (aria-disabled), so a second press is ignored here.
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setBlockedLink(null);
    const tab = window.open("", "_blank");
    try {
      const { link } = await previewLink(id);
      // A new link was made on the server (the old one is dead, a disabled link is enabled again).
      if (mounted.current) onOpened?.();
      if (!link.startsWith(`${window.location.origin}/s/`)) throw new Error("unexpected link");
      if (tab) {
        tab.opener = null;
        tab.location.href = link;
      } else if (mounted.current) {
        setBlockedLink(link);
      }
    } catch (e) {
      tab?.close();
      if (mounted.current) setError(e instanceof ApiError ? e.message : "Could not open the student view. Please try again.");
    } finally {
      busyRef.current = false;
      if (mounted.current) setBusy(false);
    }
  }

  return { open, busy, error, blockedLink };
}

/** Demo only: the "Open student view" button on a student's page. */
export function OpenStudentView({ id, onOpened }: { id: number; onOpened?: () => void }) {
  const { open, busy, error, blockedLink } = useOpenStudentView(onOpened);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Button type="button" variant="outline" onClick={() => void open(id)} aria-disabled={busy || undefined} className="aria-disabled:opacity-60">
          <ExternalLink aria-hidden="true" className="size-4" />
          Open student view<span className="sr-only"> (opens in a new tab)</span>
        </Button>
      </div>
      {error ? (
        <p role="alert" className="rounded-xl bg-destructive/10 px-4 py-3 text-destructive">
          {error}
        </p>
      ) : null}
      {blockedLink ? (
        <div className="flex flex-col gap-3 rounded-xl border border-brand bg-muted p-4">
          <p role="status" className="text-sm">
            Your browser blocked the new tab – open the link below.
          </p>
          <CopyLink link={blockedLink} />
        </div>
      ) : null}
    </div>
  );
}
