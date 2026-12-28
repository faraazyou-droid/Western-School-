import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Download, Plus, Users } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { createStudent, fetchAcademicYears, fetchClasses, fetchSections, fetchStudents } from "@/lib/erp/api";
import { exportExcel } from "@/lib/erp/export";
import { isoDate, shortDate, titleCase } from "@/lib/erp/format";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/students")({
  head: () => ({
    meta: [
      { title: "Students — Western English School ERP" },
      {
        name: "description",
        content: "Student directory with admission numbers, class and section allocation, guardian contacts and admissions.",
      },
      { property: "og:title", content: "Student Directory" },
      { property: "og:description", content: "Search students, admit new students and jump straight to their fee ledger." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <StudentsPage />
    </AppShell>
  ),
});

const ANY = "any";

const studentSchema = z.object({
  admission_no: z.string().trim().min(1).max(30),
  student_code: z.string().trim().min(1).max(30),
  first_name: z.string().trim().min(1).max(60),
  last_name: z.string().trim().max(60),
  father_name: z.string().trim().max(80),
  guardian_phone: z.string().trim().max(20),
  roll_no: z.string().trim().max(20),
});

function StudentsPage() {
  const queryClient = useQueryClient();
  const { canManageMasters } = useSession();
  const [term, setTerm] = useState("");
  const [classFilter, setClassFilter] = useState(ANY);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    admission_no: "",
    student_code: "",
    first_name: "",
    last_name: "",
    father_name: "",
    guardian_phone: "",
    roll_no: "",
    class_id: "",
    section_id: "",
  });

  const { data: students = [], isPending } = useQuery({
    queryKey: ["students", term],
    queryFn: () => fetchStudents(term),
  });
  const { data: classes = [] } = useQuery({ queryKey: ["classes"], queryFn: fetchClasses });
  const { data: sections = [] } = useQuery({ queryKey: ["sections"], queryFn: fetchSections });
  const { data: years = [] } = useQuery({ queryKey: ["academic-years"], queryFn: fetchAcademicYears });

  const rows = useMemo(
    () => students.filter((student) => classFilter === ANY || student.class_id === classFilter),
    [students, classFilter],
  );

  const formSections = useMemo(
    () => sections.filter((section) => section.class_id === form.class_id),
    [sections, form.class_id],
  );

  const admit = useMutation({
    mutationFn: async () => {
      const parsed = studentSchema.safeParse(form);
      if (!parsed.success) throw new Error("Admission number, student code and first name are required");
      const currentYear = years.find((year) => year.is_current) ?? years[0];
      return createStudent({
        ...parsed.data,
        last_name: parsed.data.last_name || "",
        admission_date: isoDate(),
        class_id: form.class_id || null,
        section_id: form.section_id || null,
        academic_year_id: currentYear?.id ?? null,
      });
    },
    onSuccess: () => {
      toast.success("Student admitted and fee ledger generated");
      setOpen(false);
      setForm({
        admission_no: "",
        student_code: "",
        first_name: "",
        last_name: "",
        father_name: "",
        guardian_phone: "",
        roll_no: "",
        class_id: "",
        section_id: "",
      });
      queryClient.invalidateQueries({ queryKey: ["students"] });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  function exportList() {
    exportExcel(
      rows.map((student) => ({
        "Admission No": student.admission_no,
        Name: `${student.first_name} ${student.last_name}`.trim(),
        Class: student.classes?.name ?? "—",
        Section: student.sections?.name ?? "—",
        "Roll No": student.roll_no ?? "—",
        Father: student.father_name ?? "—",
        Phone: student.guardian_phone ?? "—",
        Status: titleCase(student.status),
        Admitted: shortDate(student.admission_date),
      })),
      "students",
      "Students",
    );
  }

  return (
    <>
      <PageHeader
        title="Students"
        description="Search the directory, admit new students and open any student's fee ledger."
        actions={
          <>
            <Button variant="outline" size="sm" onClick={exportList} disabled={rows.length === 0}>
              <Download className="mr-2 size-4" /> Export
            </Button>
            {canManageMasters && (
              <Dialog open={open} onOpenChange={setOpen}>
                <DialogTrigger asChild>
                  <Button size="sm">
                    <Plus className="mr-2 size-4" /> Admit student
                  </Button>
                </DialogTrigger>
                <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
                  <DialogHeader>
                    <DialogTitle>Admit a student</DialogTitle>
                  </DialogHeader>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="grid gap-1.5">
                      <Label>Admission no</Label>
                      <Input
                        value={form.admission_no}
                        maxLength={30}
                        onChange={(event) => setForm({ ...form, admission_no: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Student code</Label>
                      <Input
                        value={form.student_code}
                        maxLength={30}
                        onChange={(event) => setForm({ ...form, student_code: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>First name</Label>
                      <Input
                        value={form.first_name}
                        maxLength={60}
                        onChange={(event) => setForm({ ...form, first_name: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Last name</Label>
                      <Input
                        value={form.last_name}
                        maxLength={60}
                        onChange={(event) => setForm({ ...form, last_name: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Class</Label>
                      <Select
                        value={form.class_id}
                        onValueChange={(value) => setForm({ ...form, class_id: value, section_id: "" })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select class" />
                        </SelectTrigger>
                        <SelectContent>
                          {classes.map((item) => (
                            <SelectItem key={item.id} value={item.id}>
                              {item.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Section</Label>
                      <Select
                        value={form.section_id}
                        onValueChange={(value) => setForm({ ...form, section_id: value })}
                        disabled={formSections.length === 0}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select section" />
                        </SelectTrigger>
                        <SelectContent>
                          {formSections.map((section) => (
                            <SelectItem key={section.id} value={section.id}>
                              Section {section.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Father / guardian</Label>
                      <Input
                        value={form.father_name}
                        maxLength={80}
                        onChange={(event) => setForm({ ...form, father_name: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Guardian phone</Label>
                      <Input
                        value={form.guardian_phone}
                        maxLength={20}
                        onChange={(event) => setForm({ ...form, guardian_phone: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-1.5">
                      <Label>Roll no</Label>
                      <Input
                        value={form.roll_no}
                        maxLength={20}
                        onChange={(event) => setForm({ ...form, roll_no: event.target.value })}
                      />
                    </div>
                  </div>
                  <DialogFooter>
                    <Button onClick={() => admit.mutate()} disabled={admit.isPending}>
                      {admit.isPending ? "Saving…" : "Admit student"}
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            )}
          </>
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label="Students listed" value={String(rows.length)} icon={<Users className="size-4" />} tone="primary" />
        <StatCard
          label="Active"
          value={String(rows.filter((student) => student.status === "active").length)}
          tone="success"
        />
        <StatCard label="Classes" value={String(classes.length)} />
      </div>

      <div className="panel grid gap-3 p-4 sm:grid-cols-[1fr_220px]">
        <div className="grid gap-1.5">
          <Label htmlFor="student-search">Search</Label>
          <Input
            id="student-search"
            value={term}
            maxLength={60}
            placeholder="Name, admission no, phone…"
            onChange={(event) => setTerm(event.target.value)}
          />
        </div>
        <div className="grid gap-1.5">
          <Label>Class</Label>
          <Select value={classFilter} onValueChange={setClassFilter}>
            <SelectTrigger>
              <SelectValue placeholder="All classes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>All classes</SelectItem>
              {classes.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="panel overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Admission no</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Class</TableHead>
              <TableHead>Guardian</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Fees</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((student) => (
              <TableRow key={student.id}>
                <TableCell className="font-medium tabular-nums">{student.admission_no}</TableCell>
                <TableCell>{`${student.first_name} ${student.last_name}`.trim()}</TableCell>
                <TableCell>
                  {student.classes?.name ?? "—"}
                  {student.sections?.name ? ` · ${student.sections.name}` : ""}
                </TableCell>
                <TableCell className="text-sm text-muted-foreground">
                  {student.father_name ?? "—"}
                  {student.guardian_phone ? ` · ${student.guardian_phone}` : ""}
                </TableCell>
                <TableCell>
                  <Badge variant={student.status === "active" ? "secondary" : "outline"}>
                    {titleCase(student.status)}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/fees" search={{ student: student.id }}>
                      Open ledger
                    </Link>
                  </Button>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-10 text-center text-muted-foreground">
                  {isPending ? "Loading students…" : "No students match these filters yet."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
