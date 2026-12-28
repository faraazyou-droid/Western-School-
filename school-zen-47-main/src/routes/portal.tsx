import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { IndianRupee, Receipt as ReceiptIcon } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchLedger, fetchMyChildren, fetchPayments } from "@/lib/erp/api";
import { lineBalance, lineStatus, totalsFor, type LedgerLine } from "@/lib/erp/fees";
import { inr, shortDate } from "@/lib/erp/format";
import { createPaymentOrder } from "@/lib/erp/razorpay.functions";

export const Route = createFileRoute("/portal")({
  head: () => ({ meta: [{ title: "Parent Portal — Fees" }] }),
  component: () => (
    <AppShell>
      <PortalPage />
    </AppShell>
  ),
});

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => { open: () => void };
  }
}

function loadCheckout(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

function PortalPage() {
  const queryClient = useQueryClient();
  const createOrder = useServerFn(createPaymentOrder);
  const { data: children = [] } = useQuery({ queryKey: ["portal", "children"], queryFn: fetchMyChildren });
  const [selected, setSelected] = useState<string | null>(null);
  const [amount, setAmount] = useState("");

  const studentId = selected ?? children[0]?.id ?? null;
  const student = children.find((child) => child.id === studentId);

  const { data: ledger = [] } = useQuery({
    queryKey: ["portal", "ledger", studentId],
    queryFn: () => fetchLedger(studentId!),
    enabled: !!studentId,
  });
  const { data: payments = [] } = useQuery({
    queryKey: ["portal", "payments", studentId],
    queryFn: () => fetchPayments(studentId!),
    enabled: !!studentId,
  });

  const lines = ledger as unknown as LedgerLine[];
  const totals = totalsFor(lines);
  useEffect(() => setAmount(totals.balance ? String(totals.balance) : ""), [totals.balance, studentId]);

  const pay = useMutation({
    mutationFn: async () => {
      const value = Number(amount);
      if (!studentId || !(value > 0)) throw new Error("Enter a valid amount");
      if (!(await loadCheckout())) throw new Error("Could not load payment window");
      const order = await createOrder({ data: { studentId, amount: value } });
      await new Promise<void>((resolve, reject) => {
        const checkout = new window.Razorpay!({
          key: order.keyId,
          order_id: order.orderId,
          amount: Math.round(order.amount * 100),
          currency: "INR",
          name: "School Fees",
          description: `Fees — ${student?.first_name ?? ""}`,
          handler: () => resolve(),
          modal: { ondismiss: () => reject(new Error("Payment cancelled")) },
        });
        checkout.open();
      });
    },
    onSuccess: () => {
      toast.success("Payment received. Your receipt will appear in a few seconds.");
      // The receipt is created by the webhook; refresh a few times while it lands.
      [2000, 5000, 10000].forEach((ms) => setTimeout(() => queryClient.invalidateQueries({ queryKey: ["portal"] }), ms));
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!children.length) {
    return (
      <div className="space-y-4">
        <PageHeader title="Parent Portal" />
        <Card>
          <CardContent className="p-6 text-sm text-muted-foreground">
            No students are linked to your account yet. Ask the school office to link your child to this login.
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Fees & Receipts" description="View dues and pay online securely." />

      {children.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {children.map((child) => (
            <Button key={child.id} size="sm" variant={child.id === studentId ? "default" : "outline"} onClick={() => setSelected(child.id)}>
              {child.first_name} {child.last_name}
            </Button>
          ))}
        </div>
      )}

      {student && (
        <p className="text-sm text-muted-foreground">
          {student.first_name} {student.last_name} · Adm. {student.admission_no} · {student.classes?.name} {student.sections?.name}
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Total payable" value={inr(totals.netPayable)} icon={<IndianRupee className="size-4" />} />
        <StatCard label="Paid" value={inr(totals.paid)} tone="success" />
        <StatCard label="Balance" value={inr(totals.balance)} tone={totals.overdue > 0 ? "destructive" : "warning"} hint={totals.overdue > 0 ? `${inr(totals.overdue)} overdue` : undefined} />
      </div>

      {totals.balance > 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-end gap-3 p-4">
            <div className="grow sm:max-w-xs">
              <label className="text-xs font-medium text-muted-foreground">Amount to pay (₹)</label>
              <Input type="number" min={1} max={totals.balance} value={amount} onChange={(e) => setAmount(e.target.value)} />
            </div>
            <Button onClick={() => pay.mutate()} disabled={pay.isPending}>
              {pay.isPending ? "Opening…" : "Pay online"}
            </Button>
            <p className="w-full text-xs text-muted-foreground">Partial payments are allowed. UPI, cards and net banking supported.</p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader><CardTitle className="text-base">Fee ledger</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader>
              <TableRow><TableHead>Fee</TableHead><TableHead>Period</TableHead><TableHead>Due</TableHead><TableHead className="text-right">Balance</TableHead><TableHead>Status</TableHead></TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((line) => (
                <TableRow key={line.id}>
                  <TableCell>{(line as unknown as { fee_categories?: { name: string } }).fee_categories?.name}</TableCell>
                  <TableCell>{line.period_label}</TableCell>
                  <TableCell>{shortDate(line.due_date)}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(lineBalance(line))}</TableCell>
                  <TableCell className="capitalize">{lineStatus(line)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><ReceiptIcon className="size-4" /> Payment history</CardTitle></CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Date</TableHead><TableHead>Receipt</TableHead><TableHead>Method</TableHead><TableHead className="text-right">Amount</TableHead></TableRow></TableHeader>
            <TableBody>
              {payments.map((payment) => (
                <TableRow key={payment.id}>
                  <TableCell>{shortDate(payment.paid_on)}</TableCell>
                  <TableCell>
                    {payment.receipts?.[0]?.receipt_no ?? "—"}
                  </TableCell>
                  <TableCell className="uppercase">{payment.method}</TableCell>
                  <TableCell className="text-right tabular-nums">{inr(Number(payment.amount))}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
