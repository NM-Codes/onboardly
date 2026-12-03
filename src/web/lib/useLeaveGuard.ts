import { useEffect, useRef } from "react";

const LEAVE = "You have unsaved changes. Leave without saving?";

/**
 * While `active` (there are unsaved changes): closing or reloading the tab asks first, and so does following a
 * link to a path for which `stays(pathname)` is false. Links are followed by the router without a page load,
 * so the click is checked (and stopped) before the router sees it. Browser Back/Forward is not covered.
 */
export function useLeaveGuard(active: boolean, stays: (pathname: string) => boolean) {
  const staysRef = useRef(stays);
  staysRef.current = stays;

  useEffect(() => {
    if (!active) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank") return;
      const url = new URL(a.href, window.location.href);
      if (url.origin !== window.location.origin || staysRef.current(url.pathname)) return;
      if (!window.confirm(LEAVE)) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    window.addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [active]);
}
