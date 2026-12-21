import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import { isRouteErrorResponse, Link, useRouteError } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

export function RouteError() {
  const error = useRouteError();
  const { t, localePath } = useI18n("errors");
  const message = isRouteErrorResponse(error)
    ? `${error.status} ${error.statusText}`
    : error instanceof Error
      ? error.message
      : t("description");

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-md border-destructive/20">
        <CardContent className="flex flex-col items-center p-8 text-center">
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold">{t("title")}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{message}</p>
          <div className="mt-6 flex items-center gap-3">
            <Button variant="outline" onClick={() => window.location.reload()}>
              <RotateCcw className="h-4 w-4" />
              {t("retry")}
            </Button>
            <Button asChild>
              <Link to={localePath("/")}>
                <Home className="h-4 w-4" />
                {t("back_home")}
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
