import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Send, MessageCircle } from "lucide-react";
import { useServerFn } from "@tanstack/react-start";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  applyLateFees,
  fetchOutstandingReport,
  fetchReminderLog,
  fetchReminderTemplates,
  fetchSchoolSettings,
  markReminderSent,
  queueReminders,
  renderTemplate,
  requeueFailedReminders,
  whatsappUrl,
} from "@/lib/erp/api";
import { inr, shortDate } from "@/lib/erp/format";
import { sendQueuedReminders } from "@/lib/erp/reminders.functions";

export const Route = createFileRoute("/reminders")({
  head: () => ({ meta: [{ title: "Fee Reminders" }] }),
  component: () => (
    <AppShell>
      <RemindersPage />
    </AppShell>
  ),
});

function RemindersPage() {
  const queryClient = useQueryClient();
  const { data: templates = [] } = useQuery({ queryKey: ["reminder-templates"], queryFn: fetchReminderTemplates });
  const { data: outstanding = [] } = useQuery({ queryKey: ["outstanding", "reminders"], queryFn: () => fetchOutstandingReport() });
  const { data: log = [] } = useQuery({ queryKey: ["reminder-log"], queryFn: fetchReminderLog });
  const { data: school } = useQuery({ queryKey: ["school"], queryFn: fetchSchoolSettings });
  const sendFn = useServerFn(sendQueuedReminders);
  const [templateId, setTemplateId] = useState("");
  const [onlyOverdue, setOnlyOverdue] = useState(true);

  const template = templates.find((t) => t.id === (templateId || templates[0]?.id));
  const targets = useMemo(() => outstanding.filter((row) => (onlyOverdue ? row.overdue > 0 : true)), [outstanding, onlyOverdue]);
  const preview = template && targets[0]
    ? renderTemplate(template.body, {
        student: targets[0].name, parent: targets[0].fatherName,
        balance: Math.round(targets[0].balance).toLocaleString("en-IN"),
        due_date: targets[0].oldestDueDate ?? "", school: school?.name ?? "",
      })
    : "";

  const queue = useMutation({
    mutationFn: () => queueReminders(template!.id, targets, school?.name ?? ""),
    onSuccess: (count) => {
      toast.success(`${count} reminders queued`);
      queryClient.invalidateQueries({ queryKey: ["reminder-log"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const toSend = log.filter((r) => r.status === "queued" && !r.payment_link_id).length;
  const failedCount = log.filter((r) => r.status === "failed").length;
  const send = useMutation({
    mutationFn: async () => {
      let sent = 0, failed = 0, remaining = 1;
      while (remaining > 0) {
        const result = await sendFn();
        sent += result.sent; failed += result.failed; remaining = result.remaining;
        if (result.sent + result.failed === 0) break; // nothing progressed: avoid looping forever
      }
      return { sent, failed };
    },
    onSuccess: ({ sent, failed }) => {
      toast.success(`${sent} payment links created${failed ? `, ${failed} failed (see log)` : ""}`);
      queryClient.invalidateQueries({ queryKey: ["reminder-log"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });
  const retry = useMutation({
    mutationFn: requeueFailedReminders,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reminder-log"] }),
    onError: (error: Error) => toast.error(error.message),
  });
  const markSent = useMutation({
    mutationFn: markReminderSent,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["reminder-log"] }),
  });
  const lateFees = useMutation({
    mutationFn: applyLateFees,
    onSuccess: (count) => {
      toast.success(`Late fees updated on ${count} ledger lines`);
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title="Fee Reminders"
        description="Queue WhatsApp / SMS reminders for pending dues and refresh late fees."
        actions={<Button variant="outline" onClick={() => lateFees.mutate()} disabled={lateFees.isPending}>Recalculate late fees</Button>}
      />

      <Card>
        <CardHeader><CardTitle className="text-base">New campaign</CardTitle></CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={templateId || templates[0]?.id || ""} onChange={(e) => setTemplateId(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.channel})</option>)}
            </select>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} /> Overdue only
            </label>
            <span className="text-sm text-muted-foreground">{targets.length} students · {inr(targets.reduce((s, r) => s + r.balance, 0))} pending</span>
          </div>
          {preview && <p className="rounded-md bg-secondary p-3 text-sm">{preview}</p>}
          <Button onClick={() => queue.mutate()} disabled={!template || !targets.length || queue.isPending}>
            <Send className="mr-2 size-4" /> Queue {targets.length} reminders
          </Button>
          <p className="text-xs text-muted-foreground">Step 2 below creates a Razorpay payment link for each queued reminder. SMS and email are sent by Razorpay; WhatsApp ones open a ready-to-send chat.</p>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Button onClick={() => send.mutate()} disabled={!toSend || send.isPending}>
            <Send className="mr-2 size-4" /> {send.isPending ? "Creating links…" : `Send ${toSend} queued via Razorpay`}
          </Button>
          {failedCount > 0 && <Button variant="outline" onClick={() => retry.mutate()}>Retry {failedCount} failed</Button>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Send log</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Student</TableHead><TableHead>To</TableHead><TableHead>Channel</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {log.map((row) => (
                <TableRow key={row.id}>
                  <TableCell>{shortDate(row.created_at)}</TableCell>
                  <TableCell>{row.students?.first_name} {row.students?.last_name}</TableCell>
                  <TableCell>{row.to_address ?? "—"}</TableCell>
                  <TableCell className="capitalize">{row.channel}</TableCell>
                  <TableCell>
                    <span className="capitalize">{row.paid_at ? "Paid ✓" : row.payment_link_id && row.status === "queued" ? "Link ready" : row.status}</span>
                    {row.error && <span className="ml-1 text-xs text-destructive">{row.error}</span>}
                  </TableCell>
                  <TableCell className="text-right">
                    {row.channel === "whatsapp" && row.payment_link_id && row.status === "queued" && (
                      <>
                        {whatsappUrl(row.to_address, row.body, row.payment_link_url) && (
                          <a className="mr-2 inline-flex items-center text-sm text-primary underline" target="_blank" rel="noreferrer"
                             href={whatsappUrl(row.to_address, row.body, row.payment_link_url)!}>
                            <MessageCircle className="mr-1 size-4" /> Open WhatsApp
                          </a>
                        )}
                        <Button size="sm" variant="ghost" onClick={() => markSent.mutate(row.id)}>Mark sent</Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
