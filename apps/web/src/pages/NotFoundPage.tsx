import { Home } from "lucide-react";
import { Link } from "react-router";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/lib/i18n";

export default function NotFoundPage() {
  const { t, localePath } = useI18n("errors");

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-6">
      <Card className="w-full max-w-md text-center">
        <CardContent className="space-y-4 p-8">
          <p className="text-primary text-5xl font-extrabold tracking-tight">404</p>
          <p className="text-muted-foreground text-sm">{t("not_found")}</p>
          <Button asChild>
            <Link to={localePath("/")}>
              <Home className="h-4 w-4" />
              {t("back_home")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
