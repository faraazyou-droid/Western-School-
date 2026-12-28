import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { ReceiptView, type ReceiptData } from "@/components/erp/ReceiptView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { collectFee, fetchLedger, fetchReceipt, fetchStudents, type PaymentMethod } from "@/lib/erp/api";
import { lineBalance, lineNet, lineStatus, totalsFor, type LedgerLine } from "@/lib/erp/fees";
import { inr, isoDate, shortDate, titleCase } from "@/lib/erp/format";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/fees")({
  validateSearch: (search: Record<string, unknown>) => ({
    student: typeof search["student"] === "string" ? (search["student"] as string) : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Fee Ledger & Collection — Western English School ERP" },
      { name: "description", content: "Student fee ledger, instalments, dues and instant receipt generation." },
      { property: "og:title", content: "Fee Ledger & Collection" },
      { property: "og:description", content: "Collect fees, track balances and issue QR-verified receipts." },
    ],
  }),
  component: () => (
    <AppShell>
      <FeesPage />
    </AppShell>
  ),
});

const METHODS: PaymentMethod[] = ["cash", "cheque", "upi", "card", "bank_transfer"];

function FeesPage() {
  const { student: studentParam } = Route.useSearch();
  const navigate = Route.useNavigate();
  const queryClient = useQueryClient();
  const { session, canCollectFees } = useSession();

  const [term, setTerm] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("cash");
  const [paidOn, setPaidOn] = useState(isoDate());
  const [reference, setReference] = useState("");
  const [remarks, setRemarks] = useState("");
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const { data: students = [] } = useQuery({ queryKey: ["students", term], queryFn: () => fetchStudents(term) });
  const selectedId = studentParam ?? students[0]?.id;
  const student = students.find((row) => row.id === selectedId);

  const { data: ledger = [] } = useQuery({
    queryKey: ["ledger", selectedId],
    queryFn: () => fetchLedger(selectedId!),
    enabled: Boolean(selectedId),
  });

  const lines = ledger as unknown as (LedgerLine & { fee_categories?: { name: string } | null })[];
  const totals = useMemo(() => totalsFor(lines), [lines]);

  const { data: receipt } = useQuery({
    queryKey: ["receipt", receiptId],
    queryFn: () => fetchReceipt(receiptId!),
    enabled: Boolean(receiptId),
  });

  const collect = useMutation({
    mutationFn: async () => {
      const parsed = z.coerce.number().positive().max(1_000_000).safeParse(amount);
      if (!parsed.success) throw new Error("Enter a valid amount");
      if (!selectedId) throw new Error("Select a student first");
      return collectFee({
        studentId: selectedId,
        amount: parsed.data,
        method,
        paidOn,
        referenceNo: reference.trim().slice(0, 60),
        remarks: remarks.trim().slice(0, 300),
        collectedByName: session?.fullName ?? "Accounts Office",
        ...(session?.userId ? { collectedBy: session.userId } : {}),
      });
    },
    onSuccess: (created) => {
      toast.success(`Receipt ${created.receipt_no} generated`);
      setAmount("");
      setReference("");
      setRemarks("");
      setReceiptId(created.id);
      queryClient.invalidateQueries({ queryKey: ["ledger", selectedId] });
      queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      queryClient.invalidateQueries({ queryKey: ["receipts"] });
    },
    onError: (mutationError) => toast.error((mutationError as Error).message),
  });

  const receiptData: ReceiptData | null = receipt
    ? {
        receiptNo: receipt.receipt_no,
        issuedOn: receipt.issued_on,
        studentName: `${receipt.students?.first_name ?? ""} ${receipt.students?.last_name ?? ""}`.trim(),
        admissionNo: receipt.students?.admission_no ?? "—",
        className: receipt.students?.classes?.name ?? "—",
        sectionName: receipt.students?.sections?.name ?? "",
        fatherName: receipt.students?.father_name ?? "—",
        method: titleCase(receipt.fee_payments?.method ?? "cash"),
        referenceNo: receipt.fee_payments?.reference_no,
        remarks: receipt.fee_payments?.remarks,
        collectedBy: receipt.fee_payments?.collected_by_name,
        lines: (receipt.fee_payments?.payment_allocations ?? []).map((allocation) => ({
          label: `${allocation.fee_assignments?.fee_categories?.name ?? "Fee"} · ${allocation.fee_assignments?.period_label ?? ""}`,
          amount: Number(allocation.amount),
        })),
        paidAmount: Number(receipt.total_amount),
        balance: Number(receipt.balance_after),
      }
    : null;

  return (
    <>
      <PageHeader title="Fee Ledger & Collection" description="Search a student, review the ledger and record a payment." />

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="panel space-y-3 p-4">
          <Label htmlFor="search">Find student</Label>
          <Input
            id="search"
            value={term}
            maxLength={60}
            placeholder="Admission no, name, phone…"
            onChange={(event) => setTerm(event.target.value)}
          />
          <ul className="max-h-[420px] space-y-1 overflow-y-auto">
            {students.slice(0, 60).map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  onClick={() => navigate({ to: ".", search: { student: row.id } })}
                  className={`w-full rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-accent ${row.id === selectedId ? "bg-secondary font-medium" : ""}`}
                >
                  <span className="block truncate">
                    {row.first_name} {row.last_name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {row.admission_no} · {row.classes?.name ?? "—"} {row.sections?.name ?? ""}
                  </span>
                </button>
              </li>
            ))}
            {students.length === 0 && <li className="text-sm text-muted-foreground">No students found.</li>}
          </ul>
        </div>

        <div className="space-y-4">
          {student && (
            <div className="panel p-4">
              <h2 className="font-display text-lg font-semibold">
                {student.first_name} {student.last_name}
              </h2>
              <p className="text-sm text-muted-foreground">
                {student.admission_no} · {student.classes?.name ?? "—"} {student.sections?.name ?? ""} · Father:{" "}
                {student.father_name ?? "—"} · {student.guardian_phone ?? "—"}
              </p>
            </div>
          )}

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Net payable" value={inr(totals.netPayable)} />
            <StatCard label="Paid" value={inr(totals.paid)} tone="success" />
            <StatCard label="Balance" value={inr(totals.balance)} tone="warning" />
            <StatCard label="Overdue" value={inr(totals.overdue)} tone="destructive" />
          </div>

          {canCollectFees && selectedId && (
            <form
              className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3"
              onSubmit={(event) => {
                event.preventDefault();
                collect.mutate();
              }}
            >
              <div className="space-y-1">
                <Label htmlFor="amount">Amount (INR)</Label>
                <Input id="amount" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="method">Method</Label>
                <Select value={method} onValueChange={(value) => setMethod(value as PaymentMethod)}>
                  <SelectTrigger id="method">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {METHODS.map((option) => (
                      <SelectItem key={option} value={option}>
                        {titleCase(option)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="paid-on">Paid on</Label>
                <Input id="paid-on" type="date" value={paidOn} onChange={(event) => setPaidOn(event.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="reference">Reference no</Label>
                <Input id="reference" maxLength={60} value={reference} onChange={(event) => setReference(event.target.value)} />
              </div>
              <div className="space-y-1 sm:col-span-2">
                <Label htmlFor="remarks">Remarks</Label>
                <Input id="remarks" maxLength={300} value={remarks} onChange={(event) => setRemarks(event.target.value)} />
              </div>
              <div className="flex items-end sm:col-span-2 lg:col-span-3">
                <Button type="submit" disabled={collect.isPending}>
                  {collect.isPending ? "Recording…" : "Collect fee & issue receipt"}
                </Button>
              </div>
            </form>
          )}

          <div className="panel overflow-x-auto p-0">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-muted/60 text-left">
                  <th className="px-3 py-2 font-medium">Particulars</th>
                  <th className="px-3 py-2 font-medium">Period</th>
                  <th className="px-3 py-2 font-medium">Due date</th>
                  <th className="px-3 py-2 text-right font-medium">Payable</th>
                  <th className="px-3 py-2 text-right font-medium">Paid</th>
                  <th className="px-3 py-2 text-right font-medium">Balance</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                </tr>
              </thead>
              <tbody>
                {lines.map((line) => {
                  const status = lineStatus(line);
                  return (
                    <tr key={line.id} className="border-b last:border-0">
                      <td className="px-3 py-2">{line.fee_categories?.name ?? "Fee"}</td>
                      <td className="px-3 py-2">{line.period_label}</td>
                      <td className="px-3 py-2">{shortDate(line.due_date)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{inr(lineNet(line))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{inr(Number(line.paid_amount))}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{inr(lineBalance(line))}</td>
                      <td className="px-3 py-2">
                        <Badge variant={status === "paid" ? "secondary" : status === "overdue" ? "destructive" : "outline"}>
                          {titleCase(status)}
                        </Badge>
                      </td>
                    </tr>
                  );
                })}
                {lines.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-3 py-6 text-center text-sm text-muted-foreground">
                      No ledger lines for this student yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <Dialog open={Boolean(receiptId)} onOpenChange={(open) => !open && setReceiptId(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Fee receipt</DialogTitle>
          </DialogHeader>
          {receiptData ? <ReceiptView receipt={receiptData} /> : <p className="text-sm text-muted-foreground">Preparing receipt…</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
