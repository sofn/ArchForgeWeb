import { useEffect } from "react";

/** Keeps the browser tab title in sync with the page selected by the client router. */
export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title) document.title = title;
  }, [title]);
}
