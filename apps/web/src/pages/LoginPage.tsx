import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n";
import { useLoginMutation } from "@/lib/query/hooks";
import { safeInternalPath } from "@/lib/routes";
import { loginSchema, type LoginValues } from "@/lib/validation/auth";
import { useAuthStore } from "@/stores/authStore";

export default function LoginPage() {
  const { t, localePath } = useI18n("login");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const setSession = useAuthStore((s) => s.setSession);
  const loginMutation = useLoginMutation();

  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState("");

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { username: "", password: "" },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError("");
    try {
      const user = await loginMutation.mutateAsync(values);
      setSession(user);
      const target = safeInternalPath(searchParams.get("from"));
      void navigate(target ?? localePath("/"), { replace: true });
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
            <Label htmlFor="login-username">{t("username")}</Label>
            <Input
              id="login-username"
              autoComplete="username"
              placeholder={t("usernamePlaceholder")}
              {...register("username")}
            />
            {errors.username && (
              <p className="text-xs text-destructive">{t("error_missing")}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="login-password">{t("password")}</Label>
              <Link
                to={localePath("/forgot-password")}
                className="text-xs font-medium text-primary hover:underline"
              >
                {t("forgotPassword")}
              </Link>
            </div>
            <div className="relative">
              <Input
                id="login-password"
                type={showPassword ? "text" : "password"}
                autoComplete="current-password"
                placeholder={t("passwordPlaceholder")}
                className="pr-10"
                {...register("password")}
              />
              <button
                type="button"
                aria-label="Toggle visibility"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute top-1/2 right-3 -translate-y-1/2 cursor-pointer text-muted-foreground hover:text-foreground"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {errors.password && (
              <p className="text-xs text-destructive">{t("error_missing")}</p>
            )}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={isSubmitting || loginMutation.isPending}
          >
            {isSubmitting || loginMutation.isPending ? t("submitting") : t("submit")}
          </Button>
        </form>

        <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
          <Link
            to={localePath("/")}
            className="inline-flex items-center gap-1 hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {t("backToHome")}
          </Link>
          <span>
            {t("noAccount")}{" "}
            <Link to={localePath("/register")} className="font-medium text-primary hover:underline">
              {t("register")}
            </Link>
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
