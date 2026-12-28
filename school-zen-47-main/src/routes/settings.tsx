import { useEffect, useState } from "react";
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
  deleteConcessionType, deleteLateFeeRule, fetchConcessionTypes, fetchLateFeeRules, fetchSchoolSettings,
  saveConcessionType, saveLateFeeRule, setLateFeeRuleActive, updateSchoolSettings,
} from "@/lib/erp/api";
import { supabase } from "@/integrations/supabase/client";
import { inr } from "@/lib/erp/format";

export const Route = createFileRoute("/settings")({
  head: () => ({ meta: [{ title: "Settings — School ERP" }] }),
  component: () => (
    <AppShell>
      <SettingsPage />
    </AppShell>
  ),
});

const select = "h-9 rounded-md border bg-background px-2 text-sm";

function useCategories() {
  return useQuery({
    queryKey: ["fee-categories"],
    queryFn: async () => {
      const { data, error } = await supabase.from("fee_categories").select("id, name").order("name");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

function SettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" description="School details, late-fee rules and concession types." />
      <SchoolCard />
      <LateFeeCard />
      <ConcessionTypesCard />
    </div>
  );
}

function SchoolCard() {
  const queryClient = useQueryClient();
  const { data } = useQuery({ queryKey: ["school"], queryFn: fetchSchoolSettings });
  const [form, setForm] = useState({ name: "", tagline: "", address: "", phone: "", email: "", receipt_footer: "" });
  useEffect(() => {
    if (data)
      setForm({
        name: data.name ?? "", tagline: data.tagline ?? "", address: data.address ?? "",
        phone: data.phone ?? "", email: data.email ?? "", receipt_footer: data.receipt_footer ?? "",
      });
  }, [data]);
  const save = useMutation({
    mutationFn: () => updateSchoolSettings(form),
    onSuccess: () => { toast.success("School details saved"); queryClient.invalidateQueries({ queryKey: ["school"] }); },
    onError: (e: Error) => toast.error(e.message),
  });
  const fields: [keyof typeof form, string][] = [
    ["name", "School name"], ["tagline", "Tagline"], ["address", "Address"],
    ["phone", "Phone"], ["email", "Email"], ["receipt_footer", "Receipt footer note"],
  ];
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">School details (shown on receipts)</CardTitle></CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          {fields.map(([key, label]) => (
            <div key={key} className="grid gap-1.5">
              <Label>{label}</Label>
              <Input value={form[key]} maxLength={200} onChange={(e) => setForm({ ...form, [key]: e.target.value })} />
            </div>
          ))}
        </div>
        <Button onClick={() => save.mutate()} disabled={!form.name.trim() || save.isPending}>Save</Button>
        <p className="text-xs text-muted-foreground">Only the super admin can change these.</p>
      </CardContent>
    </Card>
  );
}

function LateFeeCard() {
  const queryClient = useQueryClient();
  const { data: rules = [] } = useQuery({ queryKey: ["late-fee-rules"], queryFn: fetchLateFeeRules });
  const { data: categories = [] } = useCategories();
  const [f, setF] = useState({ name: "", category: "", grace: "0", type: "per_day", value: "", max: "" });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["late-fee-rules"] });
  const add = useMutation({
    mutationFn: () =>
      saveLateFeeRule({
        name: f.name.trim(), category_id: f.category || null, grace_days: Number(f.grace) || 0,
        calc_type: f.type as "flat" | "per_day" | "percent", value: Number(f.value),
        max_amount: f.max ? Number(f.max) : null,
      }),
    onSuccess: () => { toast.success("Rule added"); setF({ ...f, name: "", value: "", max: "" }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const toggle = useMutation({ mutationFn: (r: { id: string; on: boolean }) => setLateFeeRuleActive(r.id, r.on), onSuccess: refresh });
  const remove = useMutation({ mutationFn: deleteLateFeeRule, onSuccess: refresh });
  const describe = (r: (typeof rules)[number]) =>
    r.calc_type === "flat" ? `${inr(Number(r.value))} flat` : r.calc_type === "per_day" ? `${inr(Number(r.value))} per day` : `${r.value}% of balance`;

  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Late-fee rules</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5"><Label>Name</Label><Input className="w-40" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label>Applies to</Label>
            <select className={select} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">All fee heads</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
          <div className="grid gap-1.5"><Label>Grace days</Label><Input className="w-20" type="number" min={0} value={f.grace} onChange={(e) => setF({ ...f, grace: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label>Type</Label>
            <select className={select} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              <option value="flat">Flat</option><option value="per_day">Per day</option><option value="percent">Percent</option>
            </select></div>
          <div className="grid gap-1.5"><Label>Value</Label><Input className="w-24" type="number" min={0} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label>Cap (₹)</Label><Input className="w-24" type="number" min={0} value={f.max} onChange={(e) => setF({ ...f, max: e.target.value })} /></div>
          <Button onClick={() => add.mutate()} disabled={!f.name.trim() || !(Number(f.value) > 0) || add.isPending}>Add rule</Button>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Rule</TableHead><TableHead>Applies to</TableHead><TableHead>Grace</TableHead><TableHead>Charge</TableHead><TableHead>Cap</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {rules.map((r) => (
                <TableRow key={r.id} className={r.is_active ? "" : "opacity-50"}>
                  <TableCell className="font-medium">{r.name}</TableCell>
                  <TableCell>{r.fee_categories?.name ?? "All"}</TableCell>
                  <TableCell>{r.grace_days} d</TableCell>
                  <TableCell>{describe(r)}</TableCell>
                  <TableCell>{r.max_amount ? inr(Number(r.max_amount)) : "—"}</TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" onClick={() => toggle.mutate({ id: r.id, on: !r.is_active })}>{r.is_active ? "Disable" : "Enable"}</Button>
                    <Button variant="ghost" size="sm" className="text-destructive" onClick={() => remove.mutate(r.id)}>Delete</Button>
                  </TableCell>
                </TableRow>
              ))}
              {rules.length === 0 && <TableRow><TableCell colSpan={6} className="py-6 text-center text-muted-foreground">No rules yet — late fees stay at zero.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
        <p className="text-xs text-muted-foreground">A category-specific rule wins over an "All fee heads" rule. Apply changes from Fee Reminders → Recalculate late fees.</p>
      </CardContent>
    </Card>
  );
}

function ConcessionTypesCard() {
  const queryClient = useQueryClient();
  const { data: types = [] } = useQuery({ queryKey: ["concession-types"], queryFn: fetchConcessionTypes });
  const { data: categories = [] } = useCategories();
  const [f, setF] = useState({ name: "", type: "percent", value: "", category: "" });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["concession-types"] });
  const add = useMutation({
    mutationFn: () => saveConcessionType({ name: f.name.trim(), calc_type: f.type as "flat" | "percent", value: Number(f.value), category_id: f.category || null }),
    onSuccess: () => { toast.success("Concession type added"); setF({ ...f, name: "", value: "" }); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const remove = useMutation({ mutationFn: deleteConcessionType, onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });
  return (
    <Card>
      <CardHeader><CardTitle className="text-base">Concession types</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap items-end gap-2">
          <div className="grid gap-1.5"><Label>Name</Label><Input className="w-44" placeholder="Sibling discount" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label>Type</Label>
            <select className={select} value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}><option value="percent">Percent</option><option value="flat">Flat ₹</option></select></div>
          <div className="grid gap-1.5"><Label>Value</Label><Input className="w-24" type="number" min={0} value={f.value} onChange={(e) => setF({ ...f, value: e.target.value })} /></div>
          <div className="grid gap-1.5"><Label>Applies to</Label>
            <select className={select} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
              <option value="">All fee heads</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></div>
          <Button onClick={() => add.mutate()} disabled={!f.name.trim() || !(Number(f.value) > 0) || (f.type === "percent" && Number(f.value) > 100) || add.isPending}>Add</Button>
        </div>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Discount</TableHead><TableHead>Applies to</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {types.map((t) => (
                <TableRow key={t.id}>
                  <TableCell className="font-medium">{t.name}</TableCell>
                  <TableCell>{t.calc_type === "percent" ? `${t.value}%` : inr(Number(t.value))}</TableCell>
                  <TableCell>{t.fee_categories?.name ?? "All"}</TableCell>
                  <TableCell className="text-right"><Button variant="ghost" size="sm" className="text-destructive" onClick={() => remove.mutate(t.id)}>Delete</Button></TableCell>
                </TableRow>
              ))}
              {types.length === 0 && <TableRow><TableCell colSpan={4} className="py-6 text-center text-muted-foreground">No concession types yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </div>
      </CardContent>
    </Card>
  );
}
