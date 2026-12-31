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
import { authLandingPath, restrictedLandingGuard } from "@/lib/password-lifecycle";
import { useRegisterMutation, useSendVerificationCodeMutation } from "@/lib/query/hooks";
import { registerSchema, sendCodeSchema, type RegisterValues } from "@/lib/validation/auth";
import { useAuthStore } from "@/stores/authStore";

export default function RegisterPage() {
  const { t, localePath } = useI18n("register");
  const navigate = useNavigate();
  const setSession = useAuthStore((s) => s.setSession);
  const authenticated = useAuthStore((s) => s.authenticated);
  const passwordChangeRequired = useAuthStore((s) => s.user?.passwordChangeRequired === true);

  const registerMutation = useRegisterMutation();
  const sendCodeMutation = useSendVerificationCodeMutation();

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
  } = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { email: "", code: "", password: "", confirmPassword: "" },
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
      await sendCodeMutation.mutateAsync({ email, purpose: "REGISTER" });
      setCountdown(60);
      toast.success(t("codeSent"));
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_send_code"));
    }
  };

  const onSubmit = handleSubmit(async (values) => {
    setFormError("");
    try {
      const user = await registerMutation.mutateAsync({
        email: values.email,
        code: values.code,
        password: values.password,
        confirmPassword: values.confirmPassword,
      });
      setSession(user);
      toast.success(t("success"));
      void navigate(authLandingPath(user.passwordChangeRequired, localePath("/"), localePath), {
        replace: true,
      });
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : t("error_failed"));
    }
  });

  const restrictedGuard = restrictedLandingGuard(authenticated, passwordChangeRequired, localePath);
  if (restrictedGuard) return restrictedGuard;

  return (
    <Card className="border-border/80 shadow-sm">
      <CardHeader className="space-y-1.5">
        <h1 className="text-2xl leading-snug font-bold tracking-tight">{t("title")}</h1>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {formError && <Alert variant="destructive">{formError}</Alert>}

        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="reg-email">{t("email")}</Label>
            <Input
              id="reg-email"
              type="email"
              autoComplete="email"
              placeholder={t("emailPlaceholder")}
              {...register("email")}
            />
            {errors.email && <p className="text-destructive text-xs">{t("error_invalid_email")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-code">{t("code")}</Label>
            <div className="flex gap-2">
              <Input id="reg-code" placeholder={t("codePlaceholder")} {...register("code")} />
              <Button
                type="button"
                variant="outline"
                disabled={countdown > 0 || sendCodeMutation.isPending}
                onClick={() => void handleSendCode()}
                className="shrink-0"
              >
                {countdown > 0 ? t("countdown", { seconds: countdown }) : t("sendCode")}
              </Button>
            </div>
            {errors.code && <p className="text-destructive text-xs">{t("error_code_required")}</p>}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-password">{t("password")}</Label>
            <Input
              id="reg-password"
              type="password"
              autoComplete="new-password"
              placeholder={t("passwordPlaceholder")}
              {...register("password")}
            />
            {errors.password && (
              <p className="text-destructive text-xs">{t("error_password_weak")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="reg-confirm">{t("confirmPassword")}</Label>
            <Input
              id="reg-confirm"
              type="password"
              autoComplete="new-password"
              placeholder={t("confirmPlaceholder")}
              {...register("confirmPassword")}
            />
            {errors.confirmPassword && (
              <p className="text-destructive text-xs">{t("error_password_mismatch")}</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting || registerMutation.isPending}
          >
            {isSubmitting || registerMutation.isPending ? t("submitting") : t("submit")}
          </Button>
        </form>

        <p className="text-muted-foreground text-center text-xs">
          {t("hasAccount")}{" "}
          <Link to={localePath("/login")} className="text-primary font-medium hover:underline">
            {t("login")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
