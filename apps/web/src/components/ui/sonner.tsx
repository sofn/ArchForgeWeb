import { Toaster as Sonner } from "sonner";
import { usePreferencesStore } from "@/stores/preferencesStore";

export function Toaster() {
  const theme = usePreferencesStore((s) => s.theme);
  return (
    <Sonner
      theme={theme}
      position="top-right"
      richColors
      closeButton
      toastOptions={{
        className: "rounded-xl border border-border shadow-lg",
      }}
    />
  );
}
