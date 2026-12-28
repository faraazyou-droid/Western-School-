import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Download, ShieldCheck } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchAuditLogs } from "@/lib/erp/api";
import { exportCsv } from "@/lib/erp/export";
import { shortDate, titleCase } from "@/lib/erp/format";

export const Route = createFileRoute("/audit")({
  head: () => ({
    meta: [
      { title: "Audit Log — Western English School ERP" },
      {
        name: "description",
        content: "Trail of every fee collection, student change and master-data edit, with the user and timestamp behind it.",
      },
      { property: "og:title", content: "ERP Audit Log" },
      { property: "og:description", content: "See who changed what, and when, across the whole school ERP." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <AuditPage />
    </AppShell>
  ),
});

function AuditPage() {
  const [term, setTerm] = useState("");
  const { data: logs = [], isPending } = useQuery({ queryKey: ["audit-logs"], queryFn: fetchAuditLogs });

  const rows = useMemo(() => {
    const needle = term.trim().toLowerCase();
    if (!needle) return logs;
    return logs.filter((log) =>
      [log.action, log.entity, log.user_name ?? ""].join(" ").toLowerCase().includes(needle),
    );
  }, [logs, term]);

  function exportLog() {
    exportCsv(
      rows.map((log) => ({
        When: shortDate(log.created_at),
        User: log.user_name ?? "System",
        Action: log.action,
        Entity: log.entity,
        "Entity ID": log.entity_id ?? "—",
      })),
      "audit-log",
    );
  }

  return (
    <>
      <PageHeader
        title="Audit Log"
        description="Immutable trail of collections, edits and master-data changes."
        actions={
          <Button variant="outline" size="sm" onClick={exportLog} disabled={rows.length === 0}>
            <Download className="mr-2 size-4" /> Export
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Entries shown"
          value={String(rows.length)}
          icon={<ShieldCheck className="size-4" />}
          tone="primary"
        />
        <StatCard
          label="Fee actions"
          value={String(rows.filter((log) => log.entity.includes("fee") || log.entity === "receipt").length)}
          tone="success"
        />
        <StatCard label="Latest activity" value={rows[0] ? shortDate(rows[0].created_at) : "—"} />
      </div>

      <div className="panel grid gap-1.5 p-4">
        <Label htmlFor="audit-search">Filter</Label>
        <Input
          id="audit-search"
          value={term}
          maxLength={60}
          placeholder="Action, entity or user…"
          onChange={(event) => setTerm(event.target.value)}
        />
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>User</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Entity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((log) => (
              <TableRow key={log.id}>
                <TableCell className="whitespace-nowrap">{shortDate(log.created_at)}</TableCell>
                <TableCell className="text-sm text-muted-foreground">{log.user_name ?? "System"}</TableCell>
                <TableCell>
                  <Badge variant="secondary">{titleCase(log.action)}</Badge>
                </TableCell>
                <TableCell>{titleCase(log.entity)}</TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  {isPending ? "Loading audit log…" : "No audit entries match this filter."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
