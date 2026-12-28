import { useMemo, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Scale, Sparkles, UserRoundCheck, Wand2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { applyTeacherAssignments, type TeacherRow, type TimetableEntryRow, type TimetablePeriod } from "@/lib/erp/api";
import {
  balanceTeachingLoad,
  computeLoads,
  dayLabel,
  findAvailableTeachers,
  loadSpread,
  type BalanceResult,
  type PlannerEntry,
  type PlannerTeacher,
} from "@/lib/erp/timetable";

interface Props {
  teachers: TeacherRow[];
  /** Every timetable entry in the school — load is school-wide, not per class. */
  entries: TimetableEntryRow[];
  periods: TimetablePeriod[];
  canEdit: boolean;
}

/** Teacher workload dashboard with one-click load equalisation. */
export function TeacherLoadPanel({ teachers, entries, periods, canEdit }: Props) {
  const queryClient = useQueryClient();
  const [plan, setPlan] = useState<BalanceResult | null>(null);
  const [absenceDay, setAbsenceDay] = useState("1");
  const [absencePeriod, setAbsencePeriod] = useState("");
  const [absentTeacherId, setAbsentTeacherId] = useState("");

  const periodLabel = useMemo(() => {
    const map = new Map(periods.map((period) => [period.id, period.label]));
    return (id: string) => map.get(id) ?? "Period";
  }, [periods]);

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
      entries.map((entry) => ({
        id: entry.id,
        dayOfWeek: entry.day_of_week,
        periodId: entry.period_id,
        subjectId: entry.subject_id,
        teacherId: entry.teacher_id,
        label: `${entry.classes?.name ?? "Class"}${entry.sections?.name ? `-${entry.sections.name}` : ""} · ${
          entry.subjects?.name ?? "Subject"
        }`,
      })),
    [entries],
  );

  const loads = useMemo(() => computeLoads(plannerEntries, plannerTeachers), [plannerEntries, plannerTeachers]);
  const activeLoads = loads.filter((load) =>
    plannerTeachers.some((teacher) => teacher.id === load.teacherId && teacher.isActive),
  );
  const totalPeriods = plannerEntries.filter((entry) => entry.teacherId).length;
  const unassigned = plannerEntries.length - totalPeriods;
  const spread = loadSpread(activeLoads);

  const teachablePeriods = useMemo(() => periods.filter((period) => !period.is_break), [periods]);
  const selectedPeriodId = absencePeriod || teachablePeriods[0]?.id || "";
  const selectedAbsentTeacherId = absentTeacherId || teachers.find((teacher) => teacher.is_active)?.id || "";
  const absentLesson = plannerEntries.find(
    (entry) =>
      entry.teacherId === selectedAbsentTeacherId &&
      entry.dayOfWeek === Number(absenceDay) &&
      entry.periodId === selectedPeriodId,
  );
  const availableTeachers = useMemo(
    () =>
      findAvailableTeachers(plannerEntries, plannerTeachers, {
        dayOfWeek: Number(absenceDay),
        periodId: selectedPeriodId,
        absentTeacherId: selectedAbsentTeacherId,
        subjectId: absentLesson?.subjectId ?? null,
      }),
    [absenceDay, absentLesson?.subjectId, plannerEntries, plannerTeachers, selectedAbsentTeacherId, selectedPeriodId],
  );

  const apply = useMutation({
    mutationFn: async () => {
      if (!plan) return 0;
      return applyTeacherAssignments(plan.moves.map((move) => ({ entryId: move.entryId, toTeacherId: move.toTeacherId })));
    },
    onSuccess: async (changed) => {
      await queryClient.invalidateQueries({ queryKey: ["timetable-entries"] });
      setPlan(null);
      toast.success(`${changed} period${changed === 1 ? "" : "s"} reassigned`);
    },
    onError: (error: Error) => toast.error(error.message),
  });

  function buildPlan(options: { fillEmpty: boolean; rebalance: boolean }) {
    const result = balanceTeachingLoad(plannerEntries, plannerTeachers, options);
    if (result.moves.length === 0) {
      toast.info(
        options.rebalance
          ? "Load is already as even as the timetable allows."
          : "Every period already has a teacher.",
      );
      return;
    }
    setPlan(result);
  }

  return (
    <div className="grid gap-4">
      <Card className="border-border/60 bg-card/70 backdrop-blur">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Scale className="size-4 text-primary" /> Teaching load
            </CardTitle>
            <CardDescription>
              {totalPeriods} assigned periods/week across {activeLoads.length} active teachers · {unassigned} unassigned ·
              spread {spread.toFixed(1)} periods
            </CardDescription>
          </div>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={() => buildPlan({ fillEmpty: true, rebalance: false })}>
                <Wand2 className="mr-2 size-4" /> Fill empty periods
              </Button>
              <Button size="sm" onClick={() => buildPlan({ fillEmpty: true, rebalance: true })}>
                <Sparkles className="mr-2 size-4" /> Equalize load
              </Button>
            </div>
          )}
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Teacher</TableHead>
                <TableHead className="text-right">Periods/week</TableHead>
                <TableHead className="text-right">Fair share</TableHead>
                <TableHead className="text-right">Difference</TableHead>
                <TableHead className="w-[200px]">Capacity used</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loads.map((load) => {
                const isActive = plannerTeachers.find((teacher) => teacher.id === load.teacherId)?.isActive;
                return (
                  <TableRow key={load.teacherId} className={isActive ? "" : "opacity-55"}>
                    <TableCell className="font-medium">
                      {load.name}
                      {!isActive && (
                        <Badge variant="outline" className="ml-2">
                          Inactive
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{load.periods}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">
                      {load.target.toFixed(1)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      <span
                        className={
                          load.deviation > 1
                            ? "text-destructive"
                            : load.deviation < -1
                              ? "text-primary"
                              : "text-muted-foreground"
                        }
                      >
                        {load.deviation > 0 ? "+" : ""}
                        {load.deviation.toFixed(1)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        <Progress value={Math.min(100, load.utilisation * 100)} className="h-2" />
                        <span className="w-16 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                          {load.periods}/{load.capacity}
                        </span>
                      </div>
                      {load.overCapacity && <p className="mt-1 text-[11px] text-destructive">Over capacity</p>}
                    </TableCell>
                  </TableRow>
                );
              })}
              {loads.length === 0 && (
                <TableRow>
                  <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                    No teachers yet — add teachers to start planning.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Card className="border-border/60 bg-card/70 backdrop-blur">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <UserRoundCheck className="size-4 text-primary" /> Absent teacher coverage
          </CardTitle>
          <CardDescription>
            Select the absent teacher and period to see qualified teachers who are free right now, ranked by workload.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="grid gap-1.5">
              <Label>Absent teacher</Label>
              <Select value={selectedAbsentTeacherId} onValueChange={setAbsentTeacherId}>
                <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
                <SelectContent>
                  {teachers.filter((teacher) => teacher.is_active).map((teacher) => (
                    <SelectItem key={teacher.id} value={teacher.id}>{teacher.full_name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Day</Label>
              <Select value={absenceDay} onValueChange={setAbsenceDay}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.values({ 1: "Monday", 2: "Tuesday", 3: "Wednesday", 4: "Thursday", 5: "Friday", 6: "Saturday" }).map((label, index) => (
                    <SelectItem key={index + 1} value={String(index + 1)}>{label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Period</Label>
              <Select value={selectedPeriodId} onValueChange={setAbsencePeriod}>
                <SelectTrigger><SelectValue placeholder="Select period" /></SelectTrigger>
                <SelectContent>
                  {teachablePeriods.map((period) => (
                    <SelectItem key={period.id} value={period.id}>{period.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="rounded-md border bg-muted/20 px-3 py-2 text-sm">
            {absentLesson ? (
              <span>{absentLesson.label} · {dayLabel(Number(absenceDay))}</span>
            ) : (
              <span className="text-muted-foreground">No scheduled lesson for this teacher in the selected slot.</span>
            )}
          </div>

          <div className="grid gap-2">
            {availableTeachers.map((teacher) => (
              <div key={teacher.id} className="flex flex-col gap-2 rounded-md border px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="text-sm font-medium">{teacher.fullName}</p>
                  <p className="text-xs text-muted-foreground">{teacher.periods}/{teacher.maxPeriodsPerWeek} periods · {teacher.sameDayPeriods} on this day</p>
                </div>
                <Badge variant="secondary">Free now</Badge>
              </div>
            ))}
            {absentLesson && availableTeachers.length === 0 && (
              <p className="py-3 text-sm text-muted-foreground">No qualified teacher is free in this period.</p>
            )}
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(plan)} onOpenChange={(open) => !open && setPlan(null)}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle>Proposed reassignments</DialogTitle>
            <DialogDescription>
              {plan
                ? `${plan.moves.length} period${plan.moves.length === 1 ? "" : "s"} will move. Load spread improves from ${loadSpread(
                    plan.before,
                  ).toFixed(1)} to ${loadSpread(plan.after).toFixed(1)} periods.`
                : ""}
            </DialogDescription>
          </DialogHeader>

          <ScrollArea className="max-h-[52vh] pr-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lesson</TableHead>
                  <TableHead>Slot</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {plan?.moves.map((move) => (
                  <TableRow key={move.entryId}>
                    <TableCell className="text-sm">{move.label}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {dayLabel(move.dayOfWeek)} · {periodLabel(move.periodId)}
                    </TableCell>
                    <TableCell className="text-sm">{move.fromTeacherName}</TableCell>
                    <TableCell className="text-sm font-medium">{move.toTeacherName}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {plan && plan.unfilled.length > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {plan.unfilled.length} period(s) could not be filled — no qualified teacher is free in those slots.
              </p>
            )}
          </ScrollArea>

          <DialogFooter>
            <Button variant="outline" onClick={() => setPlan(null)}>
              Cancel
            </Button>
            <Button onClick={() => apply.mutate()} disabled={apply.isPending}>
              {apply.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              Apply changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
