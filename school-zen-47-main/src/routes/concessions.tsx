import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  approveConcession, fetchConcessionTypes, fetchStudentConcessions, rejectConcession, requestConcession,
} from "@/lib/erp/api";
import { useSession } from "@/hooks/useSession";
import { inr, shortDate } from "@/lib/erp/format";

export const Route = createFileRoute("/concessions")({
  head: () => ({ meta: [{ title: "Concessions — School ERP" }] }),
  component: () => (
    <AppShell>
      <ConcessionsPage />
    </AppShell>
  ),
});

function ConcessionsPage() {
  const queryClient = useQueryClient();
  const { session } = useSession();
  const canApprove = session?.role === "super_admin" || session?.role === "principal";
  const { data: types = [] } = useQuery({ queryKey: ["concession-types"], queryFn: fetchConcessionTypes });
  const { data: rows = [] } = useQuery({ queryKey: ["student-concessions"], queryFn: fetchStudentConcessions });
  const [admissionNo, setAdmissionNo] = useState("");
  const [typeId, setTypeId] = useState("");
  const refresh = () => queryClient.invalidateQueries();

  const request = useMutation({
    mutationFn: () => requestConcession(admissionNo, typeId || types[0]?.id),
    onSuccess: () => { toast.success("Concession requested — awaiting approval"); setAdmissionNo(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const approve = useMutation({
    mutationFn: approveConcession,
    onSuccess: () => { toast.success("Approved. Discount applied to unpaid fee lines."); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const reject = useMutation({ mutationFn: rejectConcession, onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });

  const pending = rows.filter((r) => r.status === "pending");

  return (
    <div className="space-y-6">
      <PageHeader title="Concessions" description="Request discounts for students; the principal approves them." />

      <Card>
        <CardHeader><CardTitle className="text-base">New request</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5"><Label>Admission no.</Label><Input className="w-40" value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Concession</Label>
            <select className="h-9 rounded-md border bg-background px-2 text-sm" value={typeId || types[0]?.id || ""} onChange={(e) => setTypeId(e.target.value)}>
              {types.map((t) => <option key={t.id} value={t.id}>{t.name} ({t.calc_type === "percent" ? `${t.value}%` : inr(Number(t.value))})</option>)}
            </select></div>
          <Button onClick={() => request.mutate()} disabled={!admissionNo.trim() || !types.length || request.isPending}>Request</Button>
          {!types.length && <p className="text-xs text-muted-foreground">Create concession types in Settings first.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Requests ({pending.length} pending)</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Student</TableHead><TableHead>Concession</TableHead><TableHead>Status</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.id}>
                  <TableCell>{shortDate(r.created_at)}</TableCell>
                  <TableCell>{r.students?.first_name} {r.students?.last_name} <span className="text-xs text-muted-foreground">{r.students?.admission_no}</span></TableCell>
                  <TableCell>{r.concession_types?.name}</TableCell>
                  <TableCell className="capitalize">{r.status}</TableCell>
                  <TableCell className="text-right">
                    {r.status === "pending" && canApprove && (
                      <>
                        <Button size="sm" onClick={() => approve.mutate(r.id)} disabled={approve.isPending}>Approve</Button>
                        <Button size="sm" variant="ghost" onClick={() => reject.mutate(r.id)}>Reject</Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && <TableRow><TableCell colSpan={5} className="py-8 text-center text-muted-foreground">No concession requests.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <p className="text-xs text-muted-foreground">Approval discounts only fee lines with nothing paid yet, so past receipts are never altered.</p>
    </div>
  );
}
