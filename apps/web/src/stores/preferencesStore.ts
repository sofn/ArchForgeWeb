import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { AppLocale } from "@/lib/routes";

export type ThemeMode = "light" | "dark" | "system";
export type ViewMode = "grid" | "table";
export type EditorLayout = "split" | "write" | "preview";

interface PreferencesState {
  theme: ThemeMode;
  locale: AppLocale;
  articlesViewMode: ViewMode;
  myArticlesViewMode: ViewMode;
  editorLayout: EditorLayout;
  setTheme: (theme: ThemeMode) => void;
  setLocale: (locale: AppLocale) => void;
  setArticlesViewMode: (mode: ViewMode) => void;
  setMyArticlesViewMode: (mode: ViewMode) => void;
  setEditorLayout: (layout: EditorLayout) => void;
}

export function applyThemeToDocument(theme: ThemeMode): void {
  if (typeof document === "undefined") return;
  const prefersDark =
    typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = theme === "dark" || (theme === "system" && prefersDark);
  document.documentElement.classList.toggle("dark", isDark);
}

/**
 * Persisted UI preferences store powered by Zustand.
 * Controls theme, preferred locale, Grid/Table toggle states, and Markdown editor layout.
 */
export const usePreferencesStore = create<PreferencesState>()(
  persist(
    (set) => ({
      theme: "system",
      locale: "en",
      articlesViewMode: "grid",
      myArticlesViewMode: "table",
      editorLayout: "split",
      setTheme: (theme) => {
        applyThemeToDocument(theme);
        set({ theme });
      },
      setLocale: (locale) => set({ locale }),
      setArticlesViewMode: (articlesViewMode) => set({ articlesViewMode }),
      setMyArticlesViewMode: (myArticlesViewMode) => set({ myArticlesViewMode }),
      setEditorLayout: (editorLayout) => set({ editorLayout }),
    }),
    {
      name: "archforge-preferences",
      onRehydrateStorage: () => (state) => {
        if (state) applyThemeToDocument(state.theme);
      },
    }
  )
);
