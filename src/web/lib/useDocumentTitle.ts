import { useEffect } from "react";

/** Gives each page its own title (WCAG 2.4.2), so tabs, history and screen readers say where you are. */
export function useDocumentTitle(title: string) {
  useEffect(() => {
    document.title = title;
  }, [title]);
}
