import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarCheck, Save } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  fetchAttendance,
  fetchClasses,
  fetchSections,
  fetchStudents,
  markAttendance,
  type AttendanceStatus,
} from "@/lib/erp/api";
import { isoDate } from "@/lib/erp/format";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/attendance")({
  head: () => ({
    meta: [
      { title: "Attendance — Western English School ERP" },
      {
        name: "description",
        content: "Mark daily class attendance, review present, absent, late and leave counts and save the register in one click.",
      },
      { property: "og:title", content: "Daily Attendance Register" },
      { property: "og:description", content: "Take class-wise attendance for any date and save it instantly." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <AttendancePage />
    </AppShell>
  ),
});

const ALL_SECTIONS = "all";
const STATUSES: AttendanceStatus[] = ["present", "absent", "late", "half_day"];

function AttendancePage() {
  const queryClient = useQueryClient();
  const { isStaff } = useSession();
  const [date, setDate] = useState(isoDate());
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState(ALL_SECTIONS);
  const [draft, setDraft] = useState<Record<string, AttendanceStatus>>({});

  const { data: classes = [] } = useQuery({ queryKey: ["classes"], queryFn: fetchClasses });
  const { data: sections = [] } = useQuery({ queryKey: ["sections"], queryFn: fetchSections });
  const { data: students = [] } = useQuery({ queryKey: ["students", ""], queryFn: () => fetchStudents("") });
  const { data: existing = [] } = useQuery({
    queryKey: ["attendance", date],
    queryFn: () => fetchAttendance({ date }),
  });

  useEffect(() => {
    if (!classId && classes.length > 0) setClassId(classes[0]!.id);
  }, [classId, classes]);

  useEffect(() => {
    setSectionId(ALL_SECTIONS);
  }, [classId]);

  const classSections = useMemo(
    () => sections.filter((section) => section.class_id === classId),
    [sections, classId],
  );

  const roster = useMemo(
    () =>
      students.filter(
        (student) =>
          student.class_id === classId &&
          student.status === "active" &&
          (sectionId === ALL_SECTIONS || student.section_id === sectionId),
      ),
    [students, classId, sectionId],
  );

  const savedByStudent = useMemo(() => {
    const map: Record<string, AttendanceStatus> = {};
    for (const row of existing) map[row.student_id] = row.status;
    return map;
  }, [existing]);

  useEffect(() => {
    setDraft({});
  }, [date, classId, sectionId]);

  function statusFor(studentId: string): AttendanceStatus {
    return draft[studentId] ?? savedByStudent[studentId] ?? "present";
  }

  const counts = useMemo(() => {
    const tally: Record<AttendanceStatus, number> = { present: 0, absent: 0, late: 0, half_day: 0 };
    for (const student of roster) tally[statusFor(student.id)] += 1;
    return tally;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roster, draft, savedByStudent]);

  const save = useMutation({
    mutationFn: async () => {
      if (roster.length === 0) throw new Error("No students in this class yet");
      return markAttendance(
        roster.map((student) => ({ student_id: student.id, date, status: statusFor(student.id) })),
      );
    },
    onSuccess: () => {
      toast.success("Attendance saved");
      setDraft({});
      queryClient.invalidateQueries({ queryKey: ["attendance"] });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  return (
    <>
      <PageHeader
        title="Attendance"
        description="Mark the daily register class by class. Saved entries load back automatically."
        actions={
          isStaff && (
            <Button size="sm" onClick={() => save.mutate()} disabled={save.isPending || roster.length === 0}>
              <Save className="mr-2 size-4" /> {save.isPending ? "Saving…" : "Save register"}
            </Button>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Students on roll"
          value={String(roster.length)}
          icon={<CalendarCheck className="size-4" />}
          tone="primary"
        />
        <StatCard label="Present" value={String(counts.present)} tone="success" />
        <StatCard label="Absent" value={String(counts.absent)} tone="destructive" />
        <StatCard label="Late / half day" value={String(counts.late + counts.half_day)} tone="warning" />
      </div>

      <div className="panel grid gap-3 p-4 sm:grid-cols-3">
        <div className="grid gap-1.5">
          <Label htmlFor="attendance-date">Date</Label>
          <Input id="attendance-date" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
        </div>
        <div className="grid gap-1.5">
          <Label>Class</Label>
          <Select value={classId} onValueChange={setClassId}>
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
          <Select value={sectionId} onValueChange={setSectionId}>
            <SelectTrigger>
              <SelectValue placeholder="All sections" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_SECTIONS}>All sections</SelectItem>
              {classSections.map((section) => (
                <SelectItem key={section.id} value={section.id}>
                  Section {section.name}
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
              <TableHead>Student</TableHead>
              <TableHead>Section</TableHead>
              <TableHead className="text-right">Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {roster.map((student) => (
              <TableRow key={student.id}>
                <TableCell className="tabular-nums">{student.admission_no}</TableCell>
                <TableCell>{`${student.first_name} ${student.last_name}`.trim()}</TableCell>
                <TableCell>{student.sections?.name ?? "—"}</TableCell>
                <TableCell className="text-right">
                  <ToggleGroup
                    type="single"
                    value={statusFor(student.id)}
                    onValueChange={(value) => {
                      if (!value) return;
                      setDraft((prev) => ({ ...prev, [student.id]: value as AttendanceStatus }));
                    }}
                    className="justify-end"
                    disabled={!isStaff}
                  >
                    {STATUSES.map((status) => (
                      <ToggleGroupItem key={status} value={status} className="px-2 text-xs capitalize">
                        {status.replace("_", " ")}
                      </ToggleGroupItem>
                    ))}
                  </ToggleGroup>
                </TableCell>
              </TableRow>
            ))}
            {roster.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                  No active students in this class and section yet.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
