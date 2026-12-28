import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  deleteTimetableSlot,
  applyTeacherAssignments,
  fetchSubjects,
  fetchTimetableEntries,
  saveTimetableSlot,
  type TeacherRow,
  type TimetableEntryRow,
  type TimetablePeriod,
} from "@/lib/erp/api";
import {
  autoAssignTeachers,
  dayLabel,
  type AutoAssignResult,
  type PlannerEntry,
  type PlannerTeacher,
  WEEK_DAYS,
} from "@/lib/erp/timetable";

const NONE = "none";

interface Props {
  classId: string;
  sectionId: string | null;
  academicYearId: string | null;
  periods: TimetablePeriod[];
  teachers: TeacherRow[];
  entries: TimetableEntryRow[];
  allEntries: TimetableEntryRow[];
  canEdit: boolean;
}

/** Weekly grid for one class-section: periods down, weekdays across. */
export function TimetableGrid({
  classId,
  sectionId,
  academicYearId,
  periods,
  teachers,
  entries,
  allEntries,
  canEdit,
}: Props) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ day: number; period: TimetablePeriod } | null>(null);
  const [subjectId, setSubjectId] = useState(NONE);
  const [teacherId, setTeacherId] = useState(NONE);
  const [room, setRoom] = useState("");
  const [autoPlan, setAutoPlan] = useState<AutoAssignResult | null>(null);

  const { data: subjects = [] } = useQuery({ queryKey: ["subjects"], queryFn: fetchSubjects });

  const bySlot = useMemo(() => {
    const map = new Map<string, TimetableEntryRow>();
    for (const entry of entries) map.set(`${entry.day_of_week}::${entry.period_id}`, entry);
    return map;
  }, [entries]);

  const current = editing ? bySlot.get(`${editing.day}::${editing.period.id}`) : undefined;

  const plannerTeachers: PlannerTeacher[] = useMemo(
    () =>
      teachers.map((teacher) => ({
        id: teacher.id,
        fullName: teacher.full_name,
        maxPeriodsPerWeek: teacher.max_periods_per_week,
        isActive: teacher.is_active,
        subjectIds: teacher.teacher_subjects.map((row) => row.subject_id),
      })),
    [teachers],
  );

  const plannerEntries: PlannerEntry[] = useMemo(
    () =>
      allEntries.map((entry) => ({
        id: entry.id,
        dayOfWeek: entry.day_of_week,
        periodId: entry.period_id,
        subjectId: entry.subject_id,
        teacherId: entry.teacher_id,
        label: `${entry.classes?.name ?? "Class"}${entry.sections?.name ? `-${entry.sections.name}` : ""} · ${
          entry.subjects?.name ?? "Subject"
        }`,
      })),
    [allEntries],
  );

  const autoAssign = useMutation({
    mutationFn: async () => {
      const targetIds = entries.filter((entry) => entry.subject_id && !entry.teacher_id).map((entry) => entry.id);
      return autoAssignTeachers(plannerEntries, plannerTeachers, targetIds);
    },
    onSuccess: (result) => {
      if (result.moves.length === 0) {
        toast.info(
          result.unfilled.length > 0
            ? "No qualified teacher is free for the unassigned lessons."
            : "All lessons in this timetable already have teachers.",
        );
        return;
      }
      setAutoPlan(result);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const applyAutoPlan = useMutation({
    mutationFn: async () =>
      autoPlan
        ? applyTeacherAssignments(autoPlan.moves.map((move) => ({ entryId: move.entryId, toTeacherId: move.toTeacherId })))
        : 0,
    onSuccess: async (changed) => {
      await queryClient.invalidateQueries({ queryKey: ["timetable-entries"] });
      setAutoPlan(null);
      toast.success(`${changed} teacher${changed === 1 ? "" : "s"} assigned automatically`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      await saveTimetableSlot({
        ...(current?.id ? { id: current.id } : {}),
        classId,
        sectionId,
        academicYearId,
        dayOfWeek: editing.day,
        periodId: editing.period.id,
        subjectId: subjectId === NONE ? null : subjectId,
        teacherId: teacherId === NONE ? null : teacherId,
        room: room.trim() || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["timetable-entries"] });
      setEditing(null);
      toast.success("Timetable slot saved");
    },
    onError: (error: Error) =>
      toast.error(
        error.message.includes("teacher_slot")
          ? "That teacher is already teaching another class in this period."
          : error.message,
      ),
  });

  const clear = useMutation({
    mutationFn: async () => {
      if (current?.id) await deleteTimetableSlot(current.id);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["timetable-entries"] });
      setEditing(null);
      toast.success("Slot cleared");
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function openSlot(day: number, period: TimetablePeriod) {
    if (!canEdit || period.is_break) return;
    const entry = bySlot.get(`${day}::${period.id}`);
    setSubjectId(entry?.subject_id ?? NONE);
    setTeacherId(entry?.teacher_id ?? NONE);
    setRoom(entry?.room ?? "");
    setEditing({ day, period });
  }

  return (
    <Card className="border-border/60 bg-card/70 backdrop-blur">
      <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-center sm:justify-between">
        <CardTitle className="text-base">Weekly timetable</CardTitle>
        {canEdit && (
          <Button variant="outline" size="sm" onClick={() => autoAssign.mutate()} disabled={autoAssign.isPending}>
            {autoAssign.isPending ? <Loader2 className="mr-2 size-4 animate-spin" /> : <Sparkles className="mr-2 size-4" />}
            Auto-assign teachers
          </Button>
        )}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <div className="min-w-[820px]">
          <div
            className="grid gap-1"
            style={{ gridTemplateColumns: `140px repeat(${WEEK_DAYS.length}, minmax(110px, 1fr))` }}
          >
            <div className="px-2 py-1 text-xs font-medium text-muted-foreground">Period</div>
            {WEEK_DAYS.map((day) => (
              <div key={day.value} className="px-2 py-1 text-xs font-medium text-muted-foreground">
                {day.short}
              </div>
            ))}

            {periods.map((period) => (
              <div key={period.id} className="contents">
                <div className="rounded-md bg-muted/50 px-2 py-2">
                  <p className="text-sm font-medium leading-tight">{period.label}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {period.start_time.slice(0, 5)}–{period.end_time.slice(0, 5)}
                  </p>
                </div>

                {period.is_break
                  ? WEEK_DAYS.map((day) => (
                      <div
                        key={`${period.id}-${day.value}`}
                        className="rounded-md border border-dashed border-border/60 px-2 py-2 text-center text-[11px] text-muted-foreground"
                      >
                        Break
                      </div>
                    ))
                  : WEEK_DAYS.map((day) => {
                      const entry = bySlot.get(`${day.value}::${period.id}`);
                      return (
                        <button
                          key={`${period.id}-${day.value}`}
                          type="button"
                          onClick={() => openSlot(day.value, period)}
                          disabled={!canEdit}
                          className={`min-h-[62px] rounded-md border px-2 py-1.5 text-left transition ${
                            entry
                              ? "border-primary/30 bg-primary/5 hover:bg-primary/10"
                              : "border-border/60 bg-background/60 hover:bg-muted/60"
                          } ${canEdit ? "cursor-pointer" : "cursor-default"}`}
                        >
                          {entry ? (
                            <>
                              <p className="truncate text-xs font-semibold">{entry.subjects?.name ?? "—"}</p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {entry.teachers?.full_name ?? "Unassigned"}
                              </p>
                              {entry.room && (
                                <p className="truncate text-[10px] text-muted-foreground">Room {entry.room}</p>
                              )}
                            </>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">{canEdit ? "+ Add" : "—"}</span>
                          )}
                        </button>
                      );
                    })}
              </div>
            ))}
          </div>
        </div>
      </CardContent>

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing ? `${WEEK_DAYS.find((d) => d.value === editing.day)?.label} · ${editing.period.label}` : ""}
            </DialogTitle>
            <DialogDescription>Pick the subject and the teacher who takes this period.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label>Subject</Label>
              <Select value={subjectId} onValueChange={setSubjectId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select subject" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>No subject</SelectItem>
                  {subjects.map((subject) => (
                    <SelectItem key={subject.id} value={subject.id}>
                      {subject.name} ({subject.code})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-1.5">
              <Label>Teacher</Label>
              <Select value={teacherId} onValueChange={setTeacherId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select teacher" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE}>Leave unassigned</SelectItem>
                  {teachers
                    .filter((teacher) => teacher.is_active)
                    .map((teacher) => (
                      <SelectItem key={teacher.id} value={teacher.id}>
                        {teacher.full_name} · {teacher.code}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <div className="text-xs text-muted-foreground">
                Leave unassigned and use <Badge variant="secondary">Auto-assign teachers</Badge> to balance the current workload.
              </div>
            </div>

            <div className="grid gap-1.5">
              <Label>Room (optional)</Label>
              <Input value={room} onChange={(event) => setRoom(event.target.value)} placeholder="e.g. 204" />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            {current?.id ? (
              <Button variant="outline" onClick={() => clear.mutate()} disabled={clear.isPending}>
                <Trash2 className="mr-2 size-4" /> Clear slot
              </Button>
            ) : (
              <span />
            )}
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              {save.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              Save slot
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(autoPlan)} onOpenChange={(open) => !open && setAutoPlan(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Automatic teacher assignment</DialogTitle>
            <DialogDescription>
              {autoPlan
                ? `${autoPlan.moves.length} unassigned lesson${autoPlan.moves.length === 1 ? "" : "s"} will be distributed using each teacher's current workload and subject qualification.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[48vh] overflow-y-auto rounded-md border">
            {autoPlan?.moves.map((move) => (
              <div key={move.entryId} className="grid gap-1 border-b px-3 py-2 last:border-b-0 sm:grid-cols-[1fr_auto] sm:items-center">
                <div>
                  <p className="text-sm font-medium">{move.label}</p>
                  <p className="text-xs text-muted-foreground">{dayLabel(move.dayOfWeek)} · {move.periodId}</p>
                </div>
                <Badge variant="secondary">{move.toTeacherName}</Badge>
              </div>
            ))}
          </div>
          {autoPlan && autoPlan.unfilled.length > 0 && (
            <div className="rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-muted-foreground">
              {autoPlan.unfilled.length} lesson{autoPlan.unfilled.length === 1 ? "" : "s"} could not be assigned because no qualified teacher is free or under capacity.
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setAutoPlan(null)}>Cancel</Button>
            <Button onClick={() => applyAutoPlan.mutate()} disabled={applyAutoPlan.isPending}>
              {applyAutoPlan.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              Apply assignments
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
