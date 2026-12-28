import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { Printer, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { inr, shortDate } from "@/lib/erp/format";
import { useSchool } from "@/lib/erp/useSchool";
import { exportNodeAsPdf } from "@/lib/erp/export";

export interface ReceiptData {
  receiptNo: string;
  issuedOn: string;
  studentName: string;
  admissionNo: string;
  className: string;
  sectionName: string;
  fatherName: string;
  method: string;
  referenceNo?: string | null;
  remarks?: string | null;
  collectedBy?: string | null;
  lines: { label: string; amount: number }[];
  paidAmount: number;
  balance: number;
}

/** Printable / downloadable fee receipt with QR verification code. */
export function ReceiptView({ receipt }: { receipt: ReceiptData }) {
  const SCHOOL = useSchool();
  const [qr, setQr] = useState<string>("");
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    QRCode.toDataURL(
      `${SCHOOL.name}|Receipt:${receipt.receiptNo}|Adm:${receipt.admissionNo}|Amt:${receipt.paidAmount}|Date:${receipt.issuedOn}`,
      { margin: 1, width: 160 },
    )
      .then(setQr)
      .catch(() => setQr(""));
  }, [receipt]);

  return (
    <div className="space-y-3">
      <div className="flex justify-end gap-2 print:hidden">
        <Button variant="outline" size="sm" onClick={() => window.print()}>
          <Printer className="mr-2 size-4" /> Print
        </Button>
        <Button
          size="sm"
          onClick={() => sheetRef.current && exportNodeAsPdf(sheetRef.current, `Receipt-${receipt.receiptNo}`)}
        >
          <Download className="mr-2 size-4" /> Download PDF
        </Button>
      </div>

      <div id="printable-receipt" ref={sheetRef} className="panel space-y-4 p-6 text-sm">
        <div className="flex items-start justify-between gap-4 border-b pb-4">
          <div className="flex items-center gap-3">
            <div className="brand-gradient flex size-12 items-center justify-center rounded-xl font-display text-lg font-bold text-primary-foreground">
              WES
            </div>
            <div>
              <p className="font-display text-lg font-semibold">{SCHOOL.name}</p>
              <p className="text-xs text-muted-foreground">{SCHOOL.address}</p>
              <p className="text-xs text-muted-foreground">
                {SCHOOL.phone} · {SCHOOL.email}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="font-semibold uppercase tracking-wide">Fee Receipt</p>
            <p className="text-xs text-muted-foreground">No. {receipt.receiptNo}</p>
            <p className="text-xs text-muted-foreground">Date {shortDate(receipt.issuedOn)}</p>
          </div>
        </div>

        <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
          <Field label="Student" value={receipt.studentName} />
          <Field label="Admission No" value={receipt.admissionNo} />
          <Field label="Class / Section" value={`${receipt.className} ${receipt.sectionName}`.trim()} />
          <Field label="Father's Name" value={receipt.fatherName} />
          <Field label="Payment Mode" value={receipt.method} />
          <Field label="Reference" value={receipt.referenceNo || "—"} />
        </div>

        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-y bg-muted/60 text-left">
              <th className="px-2 py-2 font-medium">Particulars</th>
              <th className="px-2 py-2 text-right font-medium">Amount</th>
            </tr>
          </thead>
          <tbody>
            {receipt.lines.length === 0 && (
              <tr className="border-b">
                <td className="px-2 py-2">Fee payment</td>
                <td className="px-2 py-2 text-right tabular-nums">{inr(receipt.paidAmount)}</td>
              </tr>
            )}
            {receipt.lines.map((line, index) => (
              <tr key={`${line.label}-${index}`} className="border-b">
                <td className="px-2 py-2">{line.label}</td>
                <td className="px-2 py-2 text-right tabular-nums">{inr(line.amount)}</td>
              </tr>
            ))}
            <tr className="border-b font-semibold">
              <td className="px-2 py-2">Amount Paid</td>
              <td className="px-2 py-2 text-right tabular-nums">{inr(receipt.paidAmount)}</td>
            </tr>
            <tr>
              <td className="px-2 py-2">Balance Outstanding</td>
              <td className="px-2 py-2 text-right tabular-nums">{inr(receipt.balance)}</td>
            </tr>
          </tbody>
        </table>

        <div className="flex items-end justify-between gap-4 pt-2">
          <div className="space-y-1">
            {qr && <img src={qr} alt={`Verification QR code for receipt ${receipt.receiptNo}`} className="size-24" />}
            <p className="text-[10px] text-muted-foreground">Scan to verify this receipt</p>
            {receipt.remarks && <p className="text-xs text-muted-foreground">Remarks: {receipt.remarks}</p>}
          </div>
          <div className="text-right">
            <div className="mb-1 h-10" />
            <p className="border-t pt-1 text-xs">Authorised Signature</p>
            <p className="text-[10px] text-muted-foreground">Collected by {receipt.collectedBy || "Accounts Office"}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <p className="flex gap-2">
      <span className="w-32 shrink-0 text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </p>
  );
}
