import { Globe } from "lucide-react";
import { useLocation, useNavigate } from "react-router";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";
import { stripLocale, type AppLocale } from "@/lib/routes";
import { usePreferencesStore } from "@/stores/preferencesStore";

export function LocaleSwitcher() {
  const { locale, t } = useI18n("locale");
  const location = useLocation();
  const navigate = useNavigate();
  const setLocale = usePreferencesStore((s) => s.setLocale);

  const nextLocale: AppLocale = locale === "en" ? "zh" : "en";
  const label = nextLocale === "zh" ? "中文" : "English";

  const handleSwitch = () => {
    const bare = stripLocale(location.pathname);
    const target = bare === "/" ? `/${nextLocale}` : `/${nextLocale}${bare}`;
    setLocale(nextLocale);
    void navigate(`${target}${location.search}${location.hash}`);
  };

  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={handleSwitch}
      aria-label={t("switch")}
      className="text-muted-foreground hover:text-foreground h-9 gap-1.5 px-2.5 text-xs font-medium"
    >
      <Globe className="h-3.5 w-3.5" />
      <span>{label}</span>
    </Button>
  );
}
