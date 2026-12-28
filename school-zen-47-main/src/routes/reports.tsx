import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BarChart3, Download, FileSpreadsheet, IndianRupee, Users } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { fetchDashboard, fetchOutstandingReport, fetchPayments } from "@/lib/erp/api";
import { exportCsv, exportExcel } from "@/lib/erp/export";
import { inr, shortDate, titleCase } from "@/lib/erp/format";

export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Western English School ERP" },
      {
        name: "description",
        content: "Collection summary, day book and outstanding dues reports with Excel and CSV export for the school office.",
      },
      { property: "og:title", content: "School Reports" },
      { property: "og:description", content: "Collection summaries, day book and outstanding dues, ready to export." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <ReportsPage />
    </AppShell>
  ),
});

function ReportsPage() {
  const { data: dashboard } = useQuery({ queryKey: ["dashboard"], queryFn: fetchDashboard });
  const { data: payments = [] } = useQuery({ queryKey: ["payments", "all"], queryFn: () => fetchPayments() });
  const { data: outstanding = [] } = useQuery({
    queryKey: ["outstanding", "report-page"],
    queryFn: () => fetchOutstandingReport(),
  });

  const dayBook = payments.slice(0, 50);
  const totalOutstanding = outstanding.reduce((sum, row) => sum + row.balance, 0);

  function exportDayBook() {
    exportExcel(
      payments.map((row) => ({
        Date: shortDate(row.paid_on),
        Receipt: row.receipts?.[0]?.receipt_no ?? "—",
        Student: `${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim(),
        "Admission No": row.students?.admission_no ?? "—",
        Method: titleCase(row.method),
        Amount: Number(row.amount),
      })),
      "day-book",
      "Payments",
    );
  }

  function exportOutstanding() {
    exportCsv(
      outstanding.map((row) => ({
        "Admission No": row.admissionNo,
        Student: row.name,
        Class: row.className,
        Section: row.sectionName,
        Outstanding: row.balance,
        Overdue: row.overdue,
      })),
      "outstanding-dues",
    );
  }

  return (
    <>
      <PageHeader title="Reports" description="Collection performance, day book and dues — all exportable." />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Collected today"
          value={inr(dashboard?.todayCollection ?? 0)}
          icon={<IndianRupee className="size-4" />}
          tone="success"
        />
        <StatCard label="Collected this month" value={inr(dashboard?.monthCollection ?? 0)} tone="primary" />
        <StatCard label="Total outstanding" value={inr(totalOutstanding)} tone="destructive" />
        <StatCard
          label="Students with dues"
          value={String(outstanding.length)}
          icon={<Users className="size-4" />}
          tone="warning"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-border/60 bg-card/70 backdrop-blur">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Fee day book</CardTitle>
            <Button variant="outline" size="sm" onClick={exportDayBook} disabled={payments.length === 0}>
              <FileSpreadsheet className="mr-2 size-4" /> Excel
            </Button>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Receipt</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {dayBook.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>{shortDate(row.paid_on)}</TableCell>
                    <TableCell>{row.receipts?.[0]?.receipt_no ?? "—"}</TableCell>
                    <TableCell>
                      {`${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim() || "—"}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{inr(Number(row.amount))}</TableCell>
                  </TableRow>
                ))}
                {dayBook.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                      No payments recorded yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        <Card className="border-border/60 bg-card/70 backdrop-blur">
          <CardHeader className="flex flex-row items-center justify-between gap-2">
            <CardTitle className="text-base">Top outstanding balances</CardTitle>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={exportOutstanding} disabled={outstanding.length === 0}>
                <Download className="mr-2 size-4" /> CSV
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link to="/outstanding">
                  <BarChart3 className="mr-2 size-4" /> Full report
                </Link>
              </Button>
            </div>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Student</TableHead>
                  <TableHead>Class</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...outstanding]
                  .sort((a, b) => b.balance - a.balance)
                  .slice(0, 12)
                  .map((row) => (
                    <TableRow key={row.studentId}>
                      <TableCell>
                        {row.name}
                        <span className="ml-1 text-xs text-muted-foreground">{row.admissionNo}</span>
                      </TableCell>
                      <TableCell>{row.className}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(row.balance)}</TableCell>
                    </TableRow>
                  ))}
                {outstanding.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                      No outstanding dues — everything is collected.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
