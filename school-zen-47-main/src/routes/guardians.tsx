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
import { fetchGuardianLinks, linkGuardianByEmail, unlinkGuardian } from "@/lib/erp/api";

export const Route = createFileRoute("/guardians")({
  head: () => ({ meta: [{ title: "Parent Links — School ERP" }] }),
  component: () => (
    <AppShell>
      <GuardiansPage />
    </AppShell>
  ),
});

function GuardiansPage() {
  const queryClient = useQueryClient();
  const { data: links = [] } = useQuery({ queryKey: ["guardian-links"], queryFn: fetchGuardianLinks });
  const [email, setEmail] = useState("");
  const [admissionNo, setAdmissionNo] = useState("");
  const [relation, setRelation] = useState("Parent");
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["guardian-links"] });

  const link = useMutation({
    mutationFn: () => linkGuardianByEmail(email, admissionNo, relation),
    onSuccess: (name) => { toast.success(`Linked${name ? ` ${name}` : ""}`); setAdmissionNo(""); refresh(); },
    onError: (e: Error) => toast.error(e.message),
  });
  const unlink = useMutation({ mutationFn: unlinkGuardian, onSuccess: refresh, onError: (e: Error) => toast.error(e.message) });

  return (
    <div className="space-y-6">
      <PageHeader title="Parent Links" description="Give a parent portal access to their child's fees. One parent can have several children." />
      <Card>
        <CardHeader><CardTitle className="text-base">Link a parent login to a student</CardTitle></CardHeader>
        <CardContent className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5"><Label>Parent's sign-up email</Label><Input className="w-64" type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Student admission no.</Label><Input className="w-40" value={admissionNo} onChange={(e) => setAdmissionNo(e.target.value)} /></div>
          <div className="grid gap-1.5"><Label>Relation</Label><Input className="w-32" value={relation} onChange={(e) => setRelation(e.target.value)} /></div>
          <Button onClick={() => link.mutate()} disabled={!email.trim() || !admissionNo.trim() || link.isPending}>Link</Button>
          <p className="w-full text-xs text-muted-foreground">The parent must create an account first; new accounts get the Parent role automatically.</p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Class</TableHead><TableHead>Relation</TableHead><TableHead /></TableRow></TableHeader>
            <TableBody>
              {links.map((l) => (
                <TableRow key={l.id}>
                  <TableCell>{l.students?.first_name} {l.students?.last_name} <span className="text-xs text-muted-foreground">{l.students?.admission_no}</span></TableCell>
                  <TableCell>{l.students?.classes?.name ?? "—"}</TableCell>
                  <TableCell>{l.relation ?? "—"}</TableCell>
                  <TableCell className="text-right"><Button variant="ghost" size="sm" className="text-destructive" onClick={() => unlink.mutate(l.id)}>Unlink</Button></TableCell>
                </TableRow>
              ))}
              {links.length === 0 && <TableRow><TableCell colSpan={4} className="py-8 text-center text-muted-foreground">No parents linked yet.</TableCell></TableRow>}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
