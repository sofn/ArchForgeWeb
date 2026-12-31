import { Bell, BookOpen, Camera, ChevronRight, KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useLogoutMutation, useUpdateProfile, useUploadImage } from "@/lib/query/hooks";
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
  const updateMutation = useUpdateProfile();

  const fileRef = useRef<HTMLInputElement>(null);
  const [formError, setFormError] = useState("");
  const saving = updateMutation.isPending || uploadMutation.isPending;

  const displayName = user?.nickname || user?.username || t("profile.title");
  const initial = displayName.charAt(0).toUpperCase();

  const handleUpload = async (file: File) => {
    if (file.size > MAX_AVATAR_BYTES || !ALLOWED_AVATAR_TYPES.has(file.type)) {
      toast.error(t("profile.error_file_invalid"));
      return;
    }
    try {
      const res = await uploadMutation.mutateAsync(file);
      await updateMutation.mutateAsync({
        nickname: user?.nickname || user?.username || "",
        avatar: res.url,
      });
      toast.success(t("profile.saved"));
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("errors.upload_failed"));
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const handleSave = async (nickname: string) => {
    setFormError("");
    try {
      await updateMutation.mutateAsync({ nickname: nickname.trim(), avatar: user?.avatar || "" });
      toast.success(t("profile.saved"));
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("profile.saveFailed"));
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
        <p className="text-muted-foreground text-sm">{t("profile.subtitle")}</p>
      </div>

      {/* Hero Account Card */}
      <Card className="overflow-hidden">
        <div className="hero-mesh border-border/60 h-24 border-b" />
        <CardContent className="-mt-10 flex flex-col gap-5 p-6 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex items-end gap-4">
            <div className="relative">
              <Avatar className="border-card h-20 w-20 border-4 shadow-md">
                {user?.avatar && <AvatarImage src={user.avatar} alt={displayName} />}
                <AvatarFallback className="text-2xl">{initial}</AvatarFallback>
              </Avatar>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                disabled={saving || !user}
                aria-label={t("profile.uploadAvatar")}
                className="border-border bg-card text-foreground hover:bg-primary hover:text-primary-foreground absolute right-0 bottom-0 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border shadow-sm transition-colors"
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
              <p className="text-muted-foreground text-sm">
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

      <Card>
        <CardContent className="p-6">
          <form
            onSubmit={(event) => {
              event.preventDefault();
              const nickname = String(new FormData(event.currentTarget).get("nickname") || "");
              void handleSave(nickname);
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label htmlFor="profile-nickname">{t("profile.nickname")}</Label>
              <Input
                id="profile-nickname"
                name="nickname"
                required
                maxLength={32}
                key={`${user?.userId}:${user?.nickname}`}
                defaultValue={user?.nickname || user?.username || ""}
                disabled={saving || !user}
              />
            </div>
            {formError && (
              <p role="alert" className="text-destructive text-sm">
                {formError}
              </p>
            )}
            <Button type="submit" disabled={saving || !user}>
              {saving ? t("profile.saving") : t("profile.save")}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Action Links */}
      <div className="grid grid-cols-1 gap-4">
        {actionCards.map(({ to, title, desc, icon: Icon, accent }) => (
          <Link key={to} to={to} className="group">
            <Card className="hover:border-primary/40 transition-all duration-150 hover:shadow-sm">
              <CardContent className="flex items-center justify-between gap-4 p-5">
                <div className="flex items-center gap-4">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${accent}`}
                  >
                    <Icon className="h-5 w-5" />
                  </span>
                  <div>
                    <h3 className="text-foreground group-hover:text-primary text-sm font-semibold">
                      {title}
                    </h3>
                    <p className="text-muted-foreground text-xs">{desc}</p>
                  </div>
                </div>
                <ChevronRight className="text-muted-foreground group-hover:text-primary h-4 w-4 transition-transform group-hover:translate-x-0.5" />
              </CardContent>
            </Card>
          </Link>
        ))}
      </div>
    </div>
  );
}
