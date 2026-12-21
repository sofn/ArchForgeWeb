import {
  Bell,
  BookOpen,
  Camera,
  ChevronRight,
  KeyRound,
  LogOut,
  ShieldCheck,
} from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";
import { useLogoutMutation, useUploadImage } from "@/lib/query/hooks";
import { useAuthStore } from "@/stores/authStore";

const MAX_AVATAR_BYTES = 10 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/bmp",
]);

export default function ProfilePage() {
  const { t, localePath } = useI18n();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const clearSession = useAuthStore((s) => s.clearSession);

  const logoutMutation = useLogoutMutation();
  const uploadMutation = useUploadImage();

  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(user?.avatar || "");

  const displayName = user?.nickname || user?.username || t("profile.title");
  const initial = displayName.charAt(0).toUpperCase();

  const handleUpload = async (file: File) => {
    if (file.size > MAX_AVATAR_BYTES || !ALLOWED_AVATAR_TYPES.has(file.type)) {
      toast.error(t("profile.error_file_invalid"));
      return;
    }
    try {
      const res = await uploadMutation.mutateAsync(file);
      setPreview(res.url);
      toast.info(t("profile.avatarDemo"));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("errors.upload_failed"));
    }
  };

  const handleLogout = async () => {
    try {
      await logoutMutation.mutateAsync();
    } catch {
      // Best effort
    }
    clearSession();
    void navigate(localePath("/login"));
  };

  const actionCards = [
    {
      to: localePath("/articles/me"),
      title: t("profile.myArticles"),
      desc: t("profile.myArticlesDesc"),
      icon: BookOpen,
      accent: "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    },
    {
      to: localePath("/change-password"),
      title: t("profile.changePassword"),
      desc: t("profile.changePasswordDesc"),
      icon: KeyRound,
      accent: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    },
    {
      to: localePath("/notifications"),
      title: t("nav.notifications"),
      desc: t("profile.notificationsDesc"),
      icon: Bell,
      accent: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">{t("profile.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("profile.subtitle")}</p>
      </div>

      {/* Hero Account Card */}
      <Card className="overflow-hidden">
        <div className="hero-mesh h-24 border-b border-border/60" />
        <CardContent className="-mt-10 flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative">
              <Avatar className="h-20 w-20 border-4 border-card shadow-md">
                {(preview || user?.avatar) && (
                  <AvatarImage src={preview || user?.avatar} alt={displayName} />
                )}
                <AvatarFallback className="text-2xl">{initial}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                aria-label={t("profile.uploadAvatar")}
                className="absolute right-0 bottom-0 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-border bg-card text-foreground shadow-sm transition-colors hover:bg-primary hover:text-primary-foreground"
              >
                <Camera className="h-3.5 w-3.5" />
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,image/bmp"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleUpload(file);
                }}
              />
            </div>

            <div className="space-y-1 pb-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-bold">{displayName}</h2>
                <Badge variant="default" className="gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  {t("profile.memberBadge")}
                </Badge>
              </div>
              <p className="text-sm text-muted-foreground">
                @{user?.username ?? "—"} · {t("profile.userId")} #{user?.userId ?? "—"}
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            onClick={() => void handleLogout()}
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          >
            <LogOut className="h-4 w-4" />
            {t("profile.logout")}
          </Button>
        </CardContent>
      </Card>

      {/* Action Links */}
      <div className="grid grid-cols-1 gap-4">
        {actionCards.map(({ to, title, desc, icon: Icon, accent }) => (
          <Link key={to} to={to} className="group">
            <Card className="transition-all duration-150 hover:border-primary/40 hover:shadow-sm">
              <CardContent className="flex items-center justify-between gap-4 p-5">
                <div className="flex items-center gap-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground group-hover:text-primary">
                      {title}
                    </h3>
                    <p className="text-xs text-muted-foreground">{desc}</p>
                  </div>
                </div>
                <ChevronRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
