import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { IndianRupee, TrendingUp, Users, AlertTriangle } from "lucide-react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AppShell } from "@/components/erp/AppShell";
import { StatCard, PageHeader } from "@/components/erp/StatCard";
import { fetchDashboard } from "@/lib/erp/api";
import { inr, shortDate, titleCase } from "@/lib/erp/format";

export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Dashboard — Western English School ERP" },
      { name: "description", content: "Live fee collection, dues, attendance and admission overview." },
      { property: "og:title", content: "Dashboard — Western English School ERP" },
      { property: "og:description", content: "Live fee collection, dues, attendance and admission overview." },
    ],
  }),
  component: () => (
    <AppShell>
      <DashboardPage />
    </AppShell>
  ),
});

function DashboardPage() {
  const { data, isPending, error } = useQuery({ queryKey: ["dashboard"], queryFn: fetchDashboard });

  if (error) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  if (isPending || !data) return <p className="text-sm text-muted-foreground">Loading dashboard…</p>;

  return (
    <>
      <PageHeader title="Dashboard" description="Today's collection, outstanding dues and school activity." />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Collected today" value={inr(data.todayCollection)} tone="success" icon={<IndianRupee className="size-4" />} />
        <StatCard label="This month" value={inr(data.monthCollection)} tone="primary" icon={<TrendingUp className="size-4" />} />
        <StatCard label="Pending dues" value={inr(data.totals.pending)} hint={`${inr(data.totals.overdue)} overdue`} tone="warning" icon={<AlertTriangle className="size-4" />} />
        <StatCard label="Active students" value={String(data.studentCount)} icon={<Users className="size-4" />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="panel p-4 lg:col-span-2">
          <h2 className="font-display text-base font-semibold">Monthly collection</h2>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.monthlySeries}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="month" fontSize={12} />
                <YAxis fontSize={12} tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`} />
                <Tooltip formatter={(value) => inr(Number(value))} />
                <Bar dataKey="total" fill="var(--color-primary)" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel p-4">
          <h2 className="font-display text-base font-semibold">Recent payments</h2>
          <ul className="mt-3 space-y-3">
            {data.recentPayments.map((payment, index) => (
              <li key={index} className="flex items-center justify-between gap-3 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {payment.students?.first_name} {payment.students?.last_name}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {shortDate(payment.paid_on)} · {titleCase(payment.method)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums font-medium">{inr(Number(payment.amount))}</span>
              </li>
            ))}
            {data.recentPayments.length === 0 && <li className="text-sm text-muted-foreground">No payments yet.</li>}
          </ul>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="panel p-4">
          <h2 className="font-display text-base font-semibold">Attendance today</h2>
          <div className="mt-3 flex flex-wrap gap-4 text-sm">
            {Object.entries(data.attendanceSummary).map(([status, count]) => (
              <span key={status} className="rounded-lg bg-secondary px-3 py-2">
                {titleCase(status)}: <strong className="tabular-nums">{count}</strong>
              </span>
            ))}
            {Object.keys(data.attendanceSummary).length === 0 && (
              <p className="text-sm text-muted-foreground">Attendance not marked yet today.</p>
            )}
          </div>
        </div>
        <div className="panel p-4">
          <h2 className="font-display text-base font-semibold">Recent admissions</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {data.recentAdmissions.map((student) => (
              <li key={student.id} className="flex justify-between gap-3">
                <span className="truncate">
                  {student.first_name} {student.last_name} · {student.admission_no}
                </span>
                <span className="shrink-0 text-xs text-muted-foreground">{shortDate(student.admission_date)}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </>
  );
}
