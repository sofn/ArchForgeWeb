import type { ColumnDef } from "@tanstack/react-table";
import { Activity, Bell, Calendar } from "lucide-react";
import { useMemo, useState } from "react";
import { DataTable } from "@/components/shared/DataTable";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { WebOperationLogResponse } from "@/lib/api";
import { formatDateTime } from "@/lib/date";
import { useI18n } from "@/lib/i18n";
import { useNotices, useOperationLogs } from "@/lib/query/hooks";

export default function NotificationsPage() {
  const { locale, t } = useI18n();
  const [moduleFilter, setModuleFilter] = useState<string>("all");

  const noticesQuery = useNotices();
  const logsQuery = useOperationLogs();

  const notices = noticesQuery.data ?? [];
  const allLogs = useMemo(() => logsQuery.data ?? [], [logsQuery.data]);

  const modules = useMemo(() => {
    const set = new Set<string>();
    for (const item of allLogs) {
      if (item.module) set.add(item.module);
    }
    return Array.from(set);
  }, [allLogs]);

  const filteredLogs = useMemo(() => {
    if (moduleFilter === "all") return allLogs;
    return allLogs.filter((l) => l.module === moduleFilter);
  }, [allLogs, moduleFilter]);

  const columns = useMemo<ColumnDef<WebOperationLogResponse>[]>(
    () => [
      {
        accessorKey: "module",
        header: t("notifications.colModule"),
        cell: ({ row }) => (
          <Badge variant="default" className="font-medium">
            {row.original.module || "—"}
          </Badge>
        ),
      },
      {
        accessorKey: "summary",
        header: t("articles.colTitle"),
        cell: ({ row }) => (
          <span className="text-foreground font-medium">{row.original.summary || "—"}</span>
        ),
      },
      {
        accessorKey: "username",
        header: t("login.username"),
        cell: ({ row }) => (
          <span className="text-muted-foreground font-mono text-xs">
            @{row.original.username || "—"}
          </span>
        ),
      },
      {
        accessorKey: "operatingTime",
        header: t("notifications.colTime"),
        cell: ({ row }) => (
          <span className="text-muted-foreground text-xs tabular-nums">
            {formatDateTime(row.original.operatingTime, locale)}
          </span>
        ),
      },
    ],
    [locale, t]
  );

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-3xl font-bold tracking-tight">{t("notifications.title")}</h1>
        <p className="text-muted-foreground text-sm">{t("notifications.subtitle")}</p>
      </div>

      <Tabs defaultValue="notices" className="space-y-4">
        <TabsList>
          <TabsTrigger value="notices">
            <Bell className="h-4 w-4" />
            {t("notifications.systemNotices")}
            <Badge variant="secondary" className="ml-1 px-1.5 text-[10px]">
              {notices.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="logs">
            <Activity className="h-4 w-4" />
            {t("notifications.operationLogs")}
            <Badge variant="secondary" className="ml-1 px-1.5 text-[10px]">
              {allLogs.length}
            </Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="notices">
          {noticesQuery.isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-2xl" />
              ))}
            </div>
          ) : notices.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
                <Bell className="text-muted-foreground/40 h-8 w-8" />
                <p className="text-muted-foreground text-sm">{t("notifications.noNotices")}</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {notices.map((notice) => (
                <Card key={notice.id} className="hover:border-primary/30 transition-colors">
                  <CardContent className="p-5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <h3 className="text-foreground text-base font-semibold">{notice.title}</h3>
                      <span className="text-muted-foreground inline-flex items-center gap-1 text-xs tabular-nums">
                        <Calendar className="h-3.5 w-3.5" />
                        {formatDateTime(notice.createTime, locale)}
                      </span>
                    </div>
                    {notice.content && (
                      <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                        {notice.content}
                      </p>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="logs">
          <DataTable
            columns={columns}
            data={filteredLogs}
            loading={logsQuery.isLoading}
            pageSize={10}
            toolbarExtra={
              modules.length > 0 ? (
                <div className="border-border bg-card flex flex-wrap items-center gap-1 rounded-lg border p-0.5">
                  <Button
                    type="button"
                    size="sm"
                    variant={moduleFilter === "all" ? "secondary" : "ghost"}
                    className="h-8 px-2.5 text-xs"
                    onClick={() => setModuleFilter("all")}
                  >
                    {t("common.all")}
                  </Button>
                  {modules.slice(0, 5).map((mod) => (
                    <Button
                      key={mod}
                      type="button"
                      size="sm"
                      variant={moduleFilter === mod ? "secondary" : "ghost"}
                      className="h-8 px-2.5 text-xs"
                      onClick={() => setModuleFilter(mod)}
                    >
                      {mod}
                    </Button>
                  ))}
                </div>
              ) : undefined
            }
            emptyState={
              <div className="text-muted-foreground flex flex-col items-center gap-2 py-4">
                <Activity className="h-7 w-7 opacity-40" />
                <p className="text-sm">{t("notifications.noLogs")}</p>
              </div>
            }
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
