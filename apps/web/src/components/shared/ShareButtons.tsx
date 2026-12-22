import { Check, Link2, Share2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/lib/i18n";

interface ShareButtonsProps {
  title: string;
}

export function ShareButtons({ title }: ShareButtonsProps) {
  const { t } = useI18n();
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      toast.success(t("common.copied"));
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error(t("errors.request_failed"));
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ title, url: window.location.href });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    await handleCopy();
  };

  return (
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => void handleCopy()}>
        {copied ? (
          <Check className="h-3.5 w-3.5 text-emerald-500" />
        ) : (
          <Link2 className="h-3.5 w-3.5" />
        )}
        {t("common.copyLink")}
      </Button>
      <Button variant="secondary" size="sm" onClick={() => void handleNativeShare()}>
        <Share2 className="h-3.5 w-3.5" />
        {t("articles.share")}
      </Button>
    </div>
  );
}
