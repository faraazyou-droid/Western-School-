import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Download, FileSpreadsheet, FileText, IndianRupee, Users } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  fetchClasses,
  fetchOutstandingReport,
  fetchSections,
  type OutstandingFilters,
  type OutstandingRow,
} from "@/lib/erp/api";
import { exportCsv, exportExcel, exportPdfTable, type Row } from "@/lib/erp/export";
import { inr, shortDate } from "@/lib/erp/format";

export const Route = createFileRoute("/outstanding")({
  head: () => ({
    meta: [
      { title: "Outstanding Fee Report — Western English School ERP" },
      {
        name: "description",
        content: "Student-wise outstanding and overdue fee dues with class filters and Excel, CSV and PDF exports.",
      },
      { property: "og:title", content: "Outstanding Fee Report" },
      { property: "og:description", content: "Track pending and overdue student fee dues across every class." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <OutstandingPage />
    </AppShell>
  ),
});

type Filter = "all" | "overdue";

function OutstandingPage() {
  const [term, setTerm] = useState("");
  const [classId, setClassId] = useState("all");
  const [sectionId, setSectionId] = useState("all");
  const [dueFrom, setDueFrom] = useState("");
  const [dueTo, setDueTo] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [minBalance, setMinBalance] = useState("");

  const serverFilters: OutstandingFilters = {
    ...(classId !== "all" ? { classId } : {}),
    ...(sectionId !== "all" ? { sectionId } : {}),
    ...(dueFrom ? { dueFrom } : {}),
    ...(dueTo ? { dueTo } : {}),
  };

  const { data: rows = [], isPending } = useQuery({
    queryKey: ["outstanding-report", classId, sectionId, dueFrom, dueTo],
    queryFn: () => fetchOutstandingReport(serverFilters),
  });
  const { data: classes = [] } = useQuery({ queryKey: ["classes"], queryFn: fetchClasses });
  const { data: sections = [] } = useQuery({ queryKey: ["sections"], queryFn: fetchSections });

  const classSections = useMemo(
    () => (classId === "all" ? sections : sections.filter((row) => row.class_id === classId)),
    [sections, classId],
  );

  const filtered = useMemo(() => {
    const search = term.trim().toLowerCase();
    const floor = Number(minBalance) || 0;
    return rows.filter((row) => {
      if (filter === "overdue" && row.overdue <= 0) return false;
      if (row.balance < floor) return false;
      if (!search) return true;
      return [row.name, row.admissionNo, row.fatherName, row.guardianPhone, row.className]
        .join(" ")
        .toLowerCase()
        .includes(search);
    });
  }, [rows, term, filter, minBalance]);

  const totals = useMemo(
    () =>
      filtered.reduce(
        (acc, row) => {
          acc.balance += row.balance;
          acc.overdue += row.overdue;
          if (row.overdue > 0) acc.defaulters += 1;
          return acc;
        },
        { balance: 0, overdue: 0, defaulters: 0 },
      ),
    [filtered],
  );

  const exportRows: Row[] = filtered.map((row) => ({
    "Admission No": row.admissionNo,
    Student: row.name,
    Class: `${row.className} ${row.sectionName}`.trim(),
    Father: row.fatherName,
    Phone: row.guardianPhone,
    "Net Payable": Math.round(row.netPayable),
    Paid: Math.round(row.paid),
    Outstanding: Math.round(row.balance),
    Overdue: Math.round(row.overdue),
    "Pending Instalments": row.pendingLines,
    "Oldest Due": row.oldestDueDate ? shortDate(row.oldestDueDate) : "—",
  }));

  return (
    <>
      <PageHeader
        title="Outstanding Fee Report"
        description="Student-wise pending dues, overdue amounts and the oldest unpaid instalment."
        actions={
          <>
            <Button variant="outline" size="sm" disabled={!exportRows.length} onClick={() => exportExcel(exportRows, "outstanding-fees", "Outstanding")}>
              <FileSpreadsheet className="mr-2 size-4" /> Excel
            </Button>
            <Button variant="outline" size="sm" disabled={!exportRows.length} onClick={() => exportCsv(exportRows, "outstanding-fees")}>
              <Download className="mr-2 size-4" /> CSV
            </Button>
            <Button variant="outline" size="sm" disabled={!exportRows.length} onClick={() => exportPdfTable("Outstanding Fee Report", exportRows, "outstanding-fees")}>
              <FileText className="mr-2 size-4" /> PDF
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Students with dues" value={String(filtered.length)} icon={<Users className="size-4" />} tone="primary" />
        <StatCard label="Total outstanding" value={inr(totals.balance)} icon={<IndianRupee className="size-4" />} tone="warning" />
        <StatCard label="Overdue amount" value={inr(totals.overdue)} icon={<AlertTriangle className="size-4" />} tone="destructive" />
        <StatCard
          label="Defaulters"
          value={String(totals.defaulters)}
          hint="Students with at least one overdue instalment"
        />
      </div>

      <div className="panel grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <Label htmlFor="search">Search</Label>
          <Input
            id="search"
            value={term}
            maxLength={60}
            placeholder="Name, admission no, phone…"
            onChange={(event) => setTerm(event.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="class">Class</Label>
          <Select
            value={classId}
            onValueChange={(value) => {
              setClassId(value);
              setSectionId("all");
            }}
          >
            <SelectTrigger id="class">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All classes</SelectItem>
              {classes.map((row) => (
                <SelectItem key={row.id} value={row.id}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="section">Section</Label>
          <Select value={sectionId} onValueChange={setSectionId}>
            <SelectTrigger id="section">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All sections</SelectItem>
              {classSections.map((row) => (
                <SelectItem key={row.id} value={row.id}>
                  {row.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="due-from">Due date from</Label>
          <Input id="due-from" type="date" value={dueFrom} max={dueTo || undefined} onChange={(event) => setDueFrom(event.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="due-to">Due date to</Label>
          <Input id="due-to" type="date" value={dueTo} min={dueFrom || undefined} onChange={(event) => setDueTo(event.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="filter">Dues type</Label>
          <Select value={filter} onValueChange={(value) => setFilter(value as Filter)}>
            <SelectTrigger id="filter">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All pending dues</SelectItem>
              <SelectItem value="overdue">Overdue only</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="min">Minimum outstanding</Label>
          <Input
            id="min"
            inputMode="numeric"
            value={minBalance}
            placeholder="0"
            onChange={(event) => setMinBalance(event.target.value.replace(/[^\d]/g, ""))}
          />
        </div>
        <div className="flex items-end">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setTerm("");
              setClassId("all");
              setSectionId("all");
              setDueFrom("");
              setDueTo("");
              setFilter("all");
              setMinBalance("");
            }}
          >
            Reset filters
          </Button>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Student</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Guardian</TableHead>
              <TableHead className="text-right">Net payable</TableHead>
              <TableHead className="text-right">Paid</TableHead>
              <TableHead className="text-right">Outstanding</TableHead>
              <TableHead className="text-right">Overdue</TableHead>
              <TableHead>Oldest due</TableHead>
              <TableHead className="text-right">Action</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {filtered.map((row) => (
              <OutstandingTableRow key={row.studentId} row={row} />
            ))}
            {!filtered.length && (
              <TableRow>
                <TableCell colSpan={9} className="py-10 text-center text-sm text-muted-foreground">
                  {isPending ? "Loading outstanding dues…" : "No pending dues for the selected filters."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

function OutstandingTableRow({ row }: { row: OutstandingRow }) {
  return (
    <TableRow>
      <TableCell>
        <span className="block font-medium">{row.name}</span>
        <span className="text-xs text-muted-foreground">{row.admissionNo}</span>
      </TableCell>
      <TableCell className="whitespace-nowrap">
        {row.className} {row.sectionName}
      </TableCell>
      <TableCell>
        <span className="block text-sm">{row.fatherName}</span>
        <span className="text-xs text-muted-foreground">{row.guardianPhone}</span>
      </TableCell>
      <TableCell className="text-right tabular-nums">{inr(row.netPayable)}</TableCell>
      <TableCell className="text-right tabular-nums text-success">{inr(row.paid)}</TableCell>
      <TableCell className="text-right font-medium tabular-nums text-warning">{inr(row.balance)}</TableCell>
      <TableCell className="text-right tabular-nums">
        {row.overdue > 0 ? (
          <Badge variant="destructive">{inr(row.overdue)}</Badge>
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap text-sm">
        {row.oldestDueDate ? shortDate(row.oldestDueDate) : "—"}
        <span className="ml-1 text-xs text-muted-foreground">({row.pendingLines})</span>
      </TableCell>
      <TableCell className="text-right">
        <Button asChild variant="outline" size="sm">
          <Link to="/fees" search={{ student: row.studentId }}>
            Collect
          </Link>
        </Button>
      </TableCell>
    </TableRow>
  );
}
