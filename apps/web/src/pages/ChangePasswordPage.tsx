import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useChangePasswordMutation } from "@/lib/query/hooks";
import { changePasswordSchema, type ChangePasswordValues } from "@/lib/validation/auth";
import { useAuthStore } from "@/stores/authStore";

function calcStrength(pwd: string): number {
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (/[a-z]/.test(pwd) && /[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^a-zA-Z0-9]/.test(pwd) || pwd.length >= 12) score += 1;
  return score;
}

export default function ChangePasswordPage() {
  const { t, localePath } = useI18n("changePassword");
  const navigate = useNavigate();
  const clearSession = useAuthStore((s) => s.clearSession);
  const mutation = useChangePasswordMutation();

  const [showPwd, setShowPwd] = useState(false);
  const [formError, setFormError] = useState("");

  const {
    register,
    control,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ChangePasswordValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { oldPassword: "", newPassword: "", confirmPassword: "" },
  });

  const newPwdValue = useWatch({ control, name: "newPassword" }) ?? "";
  const strength = calcStrength(newPwdValue);
  const strengthLabels = [t("strengthWeak"), t("strengthFair"), t("strengthGood"), t("strengthStrong")];
  const strengthColors = ["bg-red-500", "bg-amber-500", "bg-sky-500", "bg-emerald-500"];

  const onSubmit = handleSubmit(async (values) => {
    setFormError("");
    try {
      await mutation.mutateAsync({
        oldPassword: values.oldPassword,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      toast.success(t("success"));
      clearSession();
      void navigate(localePath("/login"), { replace: true });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_failed"));
    }
  });

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <Card>
        <CardHeader>
          <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
            <KeyRound className="h-5 w-5" />
          </div>
          <CardTitle className="text-2xl">{t("title")}</CardTitle>
          <CardDescription>{t("subtitle")}</CardDescription>
        </CardHeader>
        <CardContent>
          {formError && (
            <Alert variant="destructive" className="mb-4">
              {formError}
            </Alert>
          )}

          <form onSubmit={onSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="old-password">{t("oldPassword")}</Label>
              <Input
                id="old-password"
                type={showPwd ? "text" : "password"}
                autoComplete="current-password"
                {...register("oldPassword")}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="new-password">{t("newPassword")}</Label>
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="inline-flex cursor-pointer items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  {showPwd ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                </button>
              </div>
              <Input
                id="new-password"
                type={showPwd ? "text" : "password"}
                autoComplete="new-password"
                {...register("newPassword")}
              />
              {newPwdValue && (
                <div className="space-y-1 pt-1">
                  <div className="flex gap-1">
                    {Array.from({ length: 4 }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full transition-colors ${
                          i < strength ? strengthColors[strength - 1] : "bg-muted"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    {t("strength")}: {strengthLabels[Math.max(0, strength - 1)]}
                  </p>
                </div>
              )}
              {errors.newPassword && (
                <p className="text-xs text-destructive">{t("error_weak")}</p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="confirm-password">{t("confirmPassword")}</Label>
              <Input
                id="confirm-password"
                type={showPwd ? "text" : "password"}
                autoComplete="new-password"
                {...register("confirmPassword")}
              />
              {errors.confirmPassword && (
                <p className="text-xs text-destructive">{t("error_mismatch")}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => void navigate(localePath("/profile"))}
              >
                {t("cancel")}
              </Button>
              <Button type="submit" disabled={isSubmitting || mutation.isPending}>
                {isSubmitting || mutation.isPending ? t("saving") : t("save")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
