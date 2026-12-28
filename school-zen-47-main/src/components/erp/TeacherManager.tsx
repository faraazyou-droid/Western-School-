import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Pencil, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { fetchSubjects, saveTeacher, setTeacherActive, type TeacherRow } from "@/lib/erp/api";

const schema = z.object({
  fullName: z.string().trim().min(2, "Enter the teacher's full name"),
  code: z.string().trim().min(2, "Enter a staff code"),
  email: z.string().trim().email("Enter a valid email").or(z.literal("")),
  phone: z.string().trim().max(20).or(z.literal("")),
  maxPeriodsPerWeek: z.coerce.number().int().min(1, "At least 1").max(60, "Too high"),
});

const empty = { fullName: "", code: "", email: "", phone: "", maxPeriodsPerWeek: "30" };

/** Add, edit and retire teachers, including weekly capacity and subjects. */
export function TeacherManager({ teachers, canEdit }: { teachers: TeacherRow[]; canEdit: boolean }) {
  const queryClient = useQueryClient();
  const { data: subjects = [] } = useQuery({ queryKey: ["subjects"], queryFn: fetchSubjects });

  const [open, setOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState(empty);
  const [isActive, setIsActive] = useState(true);
  const [subjectIds, setSubjectIds] = useState<string[]>([]);

  function openNew() {
    setEditingId(null);
    setForm(empty);
    setIsActive(true);
    setSubjectIds([]);
    setOpen(true);
  }

  function openEdit(teacher: TeacherRow) {
    setEditingId(teacher.id);
    setForm({
      fullName: teacher.full_name,
      code: teacher.code,
      email: teacher.email ?? "",
      phone: teacher.phone ?? "",
      maxPeriodsPerWeek: String(teacher.max_periods_per_week),
    });
    setIsActive(teacher.is_active);
    setSubjectIds(teacher.teacher_subjects.map((row) => row.subject_id));
    setOpen(true);
  }

  const save = useMutation({
    mutationFn: async () => {
      const parsed = schema.safeParse(form);
      if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? "Invalid details");
      return saveTeacher({
        ...(editingId ? { id: editingId } : {}),
        fullName: parsed.data.fullName,
        code: parsed.data.code,
        email: parsed.data.email || null,
        phone: parsed.data.phone || null,
        maxPeriodsPerWeek: parsed.data.maxPeriodsPerWeek,
        isActive,
        subjectIds,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teachers"] });
      setOpen(false);
      toast.success(editingId ? "Teacher updated" : "Teacher added");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setTeacherActive(id, active),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["teachers"] });
      toast.success("Teacher status updated");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  return (
    <Card className="border-border/60 bg-card/70 backdrop-blur">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <CardTitle className="text-base">Teachers</CardTitle>
          <CardDescription>
            Set each teacher's weekly period capacity and subjects — the balancer uses both.
          </CardDescription>
        </div>
        {canEdit && (
          <Button size="sm" onClick={openNew}>
            <UserPlus className="mr-2 size-4" /> Add teacher
          </Button>
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Subjects</TableHead>
              <TableHead className="text-right">Capacity/week</TableHead>
              <TableHead className="text-right">Active</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {teachers.map((teacher) => (
              <TableRow key={teacher.id}>
                <TableCell className="font-medium">
                  {teacher.full_name}
                  <p className="text-xs text-muted-foreground">{teacher.email ?? "—"}</p>
                </TableCell>
                <TableCell className="text-sm">{teacher.code}</TableCell>
                <TableCell>
                  {teacher.teacher_subjects.length === 0 ? (
                    <Badge variant="secondary">Any subject</Badge>
                  ) : (
                    <span className="text-xs text-muted-foreground">
                      {teacher.teacher_subjects
                        .map((row) => subjects.find((subject) => subject.id === row.subject_id)?.name ?? "—")
                        .join(", ")}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right tabular-nums">{teacher.max_periods_per_week}</TableCell>
                <TableCell className="text-right">
                  <Switch
                    checked={teacher.is_active}
                    disabled={!canEdit || toggle.isPending}
                    onCheckedChange={(checked) => toggle.mutate({ id: teacher.id, active: checked })}
                  />
                </TableCell>
                <TableCell className="text-right">
                  {canEdit && (
                    <Button variant="ghost" size="icon" onClick={() => openEdit(teacher)}>
                      <Pencil className="size-4" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {teachers.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="py-8 text-center text-muted-foreground">
                  No teachers yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? "Edit teacher" : "Add teacher"}</DialogTitle>
            <DialogDescription>
              Capacity caps the weekly periods a teacher can take; subjects limit what they can be assigned.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label>Full name</Label>
              <Input
                value={form.fullName}
                onChange={(event) => setForm({ ...form, fullName: event.target.value })}
                placeholder="e.g. Anita Deshmukh"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Staff code</Label>
              <Input value={form.code} onChange={(event) => setForm({ ...form, code: event.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>Capacity (periods/week)</Label>
              <Input
                type="number"
                min={1}
                max={60}
                value={form.maxPeriodsPerWeek}
                onChange={(event) => setForm({ ...form, maxPeriodsPerWeek: event.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Email</Label>
              <Input value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>Phone</Label>
              <Input value={form.phone} onChange={(event) => setForm({ ...form, phone: event.target.value })} />
            </div>

            <div className="sm:col-span-2">
              <Label>Subjects (leave empty for any subject)</Label>
              <ScrollArea className="mt-2 h-40 rounded-md border p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  {subjects.map((subject) => (
                    <label key={subject.id} className="flex items-center gap-2 text-sm">
                      <Checkbox
                        checked={subjectIds.includes(subject.id)}
                        onCheckedChange={(checked) =>
                          setSubjectIds((prev) =>
                            checked ? [...prev, subject.id] : prev.filter((id) => id !== subject.id),
                          )
                        }
                      />
                      <span className="truncate">
                        {subject.name}
                        <span className="text-muted-foreground"> · {subject.code}</span>
                      </span>
                    </label>
                  ))}
                  {subjects.length === 0 && (
                    <p className="text-sm text-muted-foreground">No subjects created yet.</p>
                  )}
                </div>
              </ScrollArea>
            </div>

            <div className="flex items-center gap-2 sm:col-span-2">
              <Switch checked={isActive} onCheckedChange={setIsActive} id="teacher-active" />
              <Label htmlFor="teacher-active">Active (included in load balancing)</Label>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              Save teacher
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
