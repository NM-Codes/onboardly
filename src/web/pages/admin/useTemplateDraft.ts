import type { TemplateDto } from "@shared/types";
import { useCallback, useEffect, useRef, useState } from "react";
import { getTemplate, putTemplate } from "../../api";
import type { ButtonState } from "@/components/motion/button/stateful";
import { useLeaveGuard } from "../../lib/useLeaveGuard";
import { errorMessage } from "./studentsContext";

type Load = { status: "loading" } | { status: "error"; message: string } | { status: "ready" };

/**
 * The template being edited on one page (Onboarding or Company). The API only takes the whole template, so the
 * page loads it, changes its own part and sends all of it back. While there are unsaved changes, closing the tab
 * and following a link out of `area` (e.g. "/admin/company") ask first.
 */
export function useTemplateDraft(area: string) {
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [draft, setDraft] = useState<TemplateDto | null>(null);
  const [saved, setSaved] = useState<TemplateDto | null>(null);
  const [saveState, setSaveState] = useState<ButtonState>("idle");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [savedOk, setSavedOk] = useState(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const fetchTemplate = useCallback(() => {
    setLoad({ status: "loading" });
    getTemplate().then(
      (t) => {
        setDraft(t);
        setSaved(t);
        setLoad({ status: "ready" });
      },
      (e) => setLoad({ status: "error", message: errorMessage(e) }),
    );
  }, []);

  useEffect(() => {
    fetchTemplate();
    return () => clearTimeout(resetTimer.current);
  }, [fetchTemplate]);

  const dirty = draft !== null && saved !== null && draft !== saved && JSON.stringify(draft) !== JSON.stringify(saved);

  useLeaveGuard(dirty, (pathname) => pathname === area || pathname.startsWith(`${area}/`));

  /** Any edit clears the "saved" confirmation and a stale error. */
  const edit = useCallback((patch: Partial<TemplateDto>) => {
    setDraft((d) => d && { ...d, ...patch });
    setSavedOk(false);
    setSaveError(null);
  }, []);

  /** Sends the whole draft; true when it was saved. */
  async function save(): Promise<boolean> {
    if (!draft || saveState === "loading") return false;
    clearTimeout(resetTimer.current);
    setSaveState("loading");
    setSaveError(null);
    let ok = false;
    const sent = draft;
    try {
      const fresh = await putTemplate(sent);
      // Edits typed while the save was on its way stay (and stay unsaved).
      setDraft((d) => (d === sent ? fresh : d));
      setSaved(fresh);
      setSaveState("success");
      setSavedOk(true);
      ok = true;
    } catch (err) {
      setSaveState("error");
      setSaveError(errorMessage(err));
    }
    resetTimer.current = setTimeout(() => setSaveState("idle"), 1800);
    return ok;
  }

  const clearSaved = () => setSavedOk(false);

  return { load, draft, edit, dirty, save, saveState, saveError, savedOk, clearSaved, fetchTemplate };
}
