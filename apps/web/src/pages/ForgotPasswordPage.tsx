import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useForgotPasswordMutation, useResetPasswordMutation } from "@/lib/query/hooks";
import {
  resetPasswordSchema,
  sendCodeSchema,
  type ResetPasswordValues,
} from "@/lib/validation/auth";

export default function ForgotPasswordPage() {
  const { t, localePath } = useI18n("forgotPassword");
  const navigate = useNavigate();

  const forgotMutation = useForgotPasswordMutation();
  const resetMutation = useResetPasswordMutation();

  const [countdown, setCountdown] = useState(0);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((c) => c - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const {
    register,
    getValues,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { email: "", code: "", newPassword: "", confirmPassword: "" },
  });

  const handleSendCode = async () => {
    setFormError("");
    const email = getValues("email");
    const parsed = sendCodeSchema.safeParse({ email });
    if (!parsed.success) {
      setFormError(t("error_invalid_email"));
      return;
    }
    try {
      await forgotMutation.mutateAsync(email);
      setCountdown(60);
      toast.success(t("codeSent"));
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_send_code"));
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError("");
    try {
      await resetMutation.mutateAsync({
        email: values.email,
        code: values.code,
        newPassword: values.newPassword,
        confirmPassword: values.confirmPassword,
      });
      toast.success(t("success"));
      void navigate(localePath("/login"), { replace: true });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_failed"));
    }
  });

  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="space-y-1.5">
        <h1 className="text-2xl font-bold leading-snug tracking-tight">{t("title")}</h1>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {formError && <Alert variant="destructive">{formError}</Alert>}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fp-email">{t("email")}</Label>
            <Input id="fp-email" type="email" autoComplete="email" {...register("email")} />
            {errors.email && (
              <p className="text-xs text-destructive">{t("error_invalid_email")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fp-code">{t("code")}</Label>
            <div className="flex gap-2">
              <Input id="fp-code" {...register("code")} />
              <Button
                type="button"
                variant="outline"
                disabled={countdown > 0 || forgotMutation.isPending}
                onClick={() => void handleSendCode()}
                className="shrink-0"
              >
                {countdown > 0 ? t("countdown", { seconds: countdown }) : t("sendCode")}
              </Button>
            </div>
            {errors.code && (
              <p className="text-xs text-destructive">{t("error_code_required")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fp-password">{t("newPassword")}</Label>
            <Input
              id="fp-password"
              type="password"
              autoComplete="new-password"
              {...register("newPassword")}
            />
            {errors.newPassword && (
              <p className="text-xs text-destructive">{t("error_password_weak")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fp-confirm">{t("confirmPassword")}</Label>
            <Input
              id="fp-confirm"
              type="password"
              autoComplete="new-password"
              {...register("confirmPassword")}
            />
            {errors.confirmPassword && (
              <p className="text-xs text-destructive">{t("error_password_mismatch")}</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting || resetMutation.isPending}
          >
            {isSubmitting || resetMutation.isPending ? t("submitting") : t("submit")}
          </Button>
        </form>

        <p className="text-center text-xs text-muted-foreground">
          <Link to={localePath("/login")} className="font-medium text-primary hover:underline">
            {t("backToLogin")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
