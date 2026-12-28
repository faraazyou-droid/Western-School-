import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Download, Receipt as ReceiptIcon } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { ReceiptView, type ReceiptData } from "@/components/erp/ReceiptView";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cancelReceipt, fetchReceipt, fetchReceipts } from "@/lib/erp/api";
import { useSession } from "@/hooks/useSession";
import { exportExcel } from "@/lib/erp/export";
import { inr, shortDate, titleCase } from "@/lib/erp/format";

export const Route = createFileRoute("/receipts")({
  head: () => ({
    meta: [
      { title: "Receipts — Western English School ERP" },
      {
        name: "description",
        content: "Search issued fee receipts, reprint QR-verified copies and export the collection register.",
      },
      { property: "og:title", content: "Fee Receipts Register" },
      { property: "og:description", content: "Find any receipt by number and reprint or download it instantly." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <ReceiptsPage />
    </AppShell>
  ),
});

function ReceiptsPage() {
  const [term, setTerm] = useState("");
  const [receiptId, setReceiptId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const queryClient = useQueryClient();
  const { session } = useSession();
  const canCancel = session?.role === "super_admin" || session?.role === "principal";

  const cancel = useMutation({
    mutationFn: () => cancelReceipt(cancelId!, reason),
    onSuccess: () => {
      toast.success("Receipt cancelled and the amount returned to the student's dues");
      setCancelId(null);
      setReason("");
      queryClient.invalidateQueries();
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const { data: receipts = [], isPending } = useQuery({
    queryKey: ["receipts", term],
    queryFn: () => fetchReceipts(term),
  });

  const { data: receipt } = useQuery({
    queryKey: ["receipt", receiptId],
    queryFn: () => fetchReceipt(receiptId!),
    enabled: Boolean(receiptId),
  });

  const isCancelled = (row: { status?: string }) => row.status === "cancelled";
  const total = receipts.filter((row) => !isCancelled(row)).reduce((sum, row) => sum + Number(row.total_amount), 0);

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

  function exportRegister() {
    exportExcel(
      receipts.map((row) => ({
        Receipt: row.receipt_no,
        Date: shortDate(row.issued_on),
        Student: `${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim(),
        "Admission No": row.students?.admission_no ?? "—",
        Class: row.students?.classes?.name ?? "—",
        Method: titleCase(row.fee_payments?.method ?? "—"),
        Amount: Number(row.total_amount),
        "Balance after": Number(row.balance_after),
      })),
      "receipts-register",
      "Receipts",
    );
  }

  return (
    <>
      <PageHeader
        title="Receipts"
        description="Every receipt issued by the fee counter, searchable by receipt number."
        actions={
          <Button variant="outline" size="sm" onClick={exportRegister} disabled={receipts.length === 0}>
            <Download className="mr-2 size-4" /> Export register
          </Button>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Receipts listed"
          value={String(receipts.length)}
          icon={<ReceiptIcon className="size-4" />}
          tone="primary"
        />
        <StatCard label="Amount collected" value={inr(total)} tone="success" />
        <StatCard
          label="Latest receipt"
          value={receipts[0]?.receipt_no ?? "—"}
          {...(receipts[0] ? { hint: shortDate(receipts[0].issued_on) } : {})}
        />
      </div>

      <div className="panel grid gap-1.5 p-4">
        <Label htmlFor="receipt-search">Search receipt number</Label>
        <Input
          id="receipt-search"
          value={term}
          maxLength={40}
          placeholder="e.g. RCP-000123"
          onChange={(event) => setTerm(event.target.value)}
        />
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Receipt</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Student</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Method</TableHead>
              <TableHead className="text-right">Amount</TableHead>
              <TableHead className="text-right">Balance</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {receipts.map((row) => (
              <TableRow key={row.id} className={isCancelled(row) ? "opacity-60 line-through" : ""}>
                <TableCell className="font-medium">{row.receipt_no}{isCancelled(row) && <span className="ml-2 text-xs font-normal text-destructive no-underline">CANCELLED</span>}</TableCell>
                <TableCell>{shortDate(row.issued_on)}</TableCell>
                <TableCell>
                  {`${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim() || "—"}
                  <span className="ml-1 text-xs text-muted-foreground">{row.students?.admission_no ?? ""}</span>
                </TableCell>
                <TableCell>{row.students?.classes?.name ?? "—"}</TableCell>
                <TableCell>{titleCase(row.fee_payments?.method ?? "—")}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(Number(row.total_amount))}</TableCell>
                <TableCell className="text-right tabular-nums">{inr(Number(row.balance_after))}</TableCell>
                <TableCell className="text-right">
                  <Button variant="ghost" size="sm" onClick={() => setReceiptId(row.id)}>
                    View
                  </Button>
                  {canCancel && !isCancelled(row) && (
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => setCancelId(row.id)}>
                      Cancel
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {receipts.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  {isPending ? "Loading receipts…" : "No receipts issued yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={Boolean(cancelId)} onOpenChange={(next) => !next && setCancelId(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Cancel receipt</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            The payment is reversed and the amount becomes due again. This is recorded in the audit log.
          </p>
          <Label htmlFor="cancel-reason">Reason (required)</Label>
          <Input id="cancel-reason" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
          <Button variant="destructive" disabled={!reason.trim() || cancel.isPending} onClick={() => cancel.mutate()}>
            {cancel.isPending ? "Cancelling…" : "Cancel this receipt"}
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(receiptId)} onOpenChange={(next) => !next && setReceiptId(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Fee receipt</DialogTitle>
          </DialogHeader>
          {receiptData ? <ReceiptView receipt={receiptData} /> : <p className="text-muted-foreground">Loading…</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}
