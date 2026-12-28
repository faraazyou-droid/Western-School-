/**
 * Timetable helpers: weekday model, teaching-load maths and the load
 * equalisation planner used by the timetable builder.
 *
 * The planner is a pure function — it never touches the database. It proposes a
 * list of reassignments which the UI can preview and then apply.
 */

export const WEEK_DAYS = [
  { value: 1, label: "Monday", short: "Mon" },
  { value: 2, label: "Tuesday", short: "Tue" },
  { value: 3, label: "Wednesday", short: "Wed" },
  { value: 4, label: "Thursday", short: "Thu" },
  { value: 5, label: "Friday", short: "Fri" },
  { value: 6, label: "Saturday", short: "Sat" },
] as const;

export function dayLabel(day: number): string {
  return WEEK_DAYS.find((entry) => entry.value === day)?.label ?? `Day ${day}`;
}

export interface PlannerTeacher {
  id: string;
  fullName: string;
  maxPeriodsPerWeek: number;
  isActive: boolean;
  /** Subject ids the teacher is qualified for. Empty = can teach anything. */
  subjectIds: string[];
}

export interface PlannerEntry {
  id: string;
  dayOfWeek: number;
  periodId: string;
  subjectId: string | null;
  teacherId: string | null;
  label: string;
}

export interface TeacherLoad {
  teacherId: string;
  name: string;
  periods: number;
  capacity: number;
  /** Fair share of the total teaching periods, weighted by capacity. */
  target: number;
  /** periods - target. Positive = overloaded. */
  deviation: number;
  utilisation: number;
  overCapacity: boolean;
  perDay: Record<number, number>;
}

/** Can this teacher take this subject? Teachers with no mapping are generalists. */
export function canTeach(teacher: PlannerTeacher, subjectId: string | null): boolean {
  if (!teacher.isActive) return false;
  if (!subjectId) return true;
  if (teacher.subjectIds.length === 0) return true;
  return teacher.subjectIds.includes(subjectId);
}

function slotKey(entry: { dayOfWeek: number; periodId: string }): string {
  return `${entry.dayOfWeek}::${entry.periodId}`;
}

/** Teaching load per teacher, plus each teacher's capacity-weighted fair share. */
export function computeLoads(entries: PlannerEntry[], teachers: PlannerTeacher[]): TeacherLoad[] {
  const active = teachers.filter((teacher) => teacher.isActive);
  const assigned = entries.filter((entry) => entry.teacherId);
  const totalPeriods = assigned.length;
  const totalCapacity = active.reduce((sum, teacher) => sum + Math.max(1, teacher.maxPeriodsPerWeek), 0);

  return teachers
    .map((teacher) => {
      const own = assigned.filter((entry) => entry.teacherId === teacher.id);
      const capacity = Math.max(1, teacher.maxPeriodsPerWeek);
      const target =
        teacher.isActive && totalCapacity > 0 ? (totalPeriods * capacity) / totalCapacity : 0;
      const perDay: Record<number, number> = {};
      for (const day of WEEK_DAYS) perDay[day.value] = 0;
      for (const entry of own) perDay[entry.dayOfWeek] = (perDay[entry.dayOfWeek] ?? 0) + 1;

      return {
        teacherId: teacher.id,
        name: teacher.fullName,
        periods: own.length,
        capacity,
        target,
        deviation: own.length - target,
        utilisation: capacity > 0 ? own.length / capacity : 0,
        overCapacity: own.length > capacity,
        perDay,
      } satisfies TeacherLoad;
    })
    .sort((a, b) => b.periods - a.periods);
}

export interface PlannedMove {
  entryId: string;
  label: string;
  dayOfWeek: number;
  periodId: string;
  fromTeacherId: string | null;
  fromTeacherName: string;
  toTeacherId: string;
  toTeacherName: string;
  reason: "fill" | "rebalance";
}

export interface BalanceResult {
  moves: PlannedMove[];
  unfilled: PlannerEntry[];
  before: TeacherLoad[];
  after: TeacherLoad[];
}

export interface AvailableTeacher extends PlannerTeacher {
  periods: number;
  utilisation: number;
  sameDayPeriods: number;
}

export interface AutoAssignResult {
  moves: PlannedMove[];
  unfilled: PlannerEntry[];
  before: TeacherLoad[];
  after: TeacherLoad[];
}

/**
 * Finds active teachers who are free for a specific timetable slot, ordered by
 * current utilisation so the first result is the fairest replacement.
 */
export function findAvailableTeachers(
  entries: PlannerEntry[],
  teachers: PlannerTeacher[],
  options: { dayOfWeek: number; periodId: string; absentTeacherId?: string | null; subjectId?: string | null },
): AvailableTeacher[] {
  const assigned = entries.filter((entry) => entry.teacherId);
  const busy = new Set(
    assigned
      .filter((entry) => entry.teacherId)
      .map((entry) => `${entry.teacherId}::${slotKey(entry)}`),
  );

  return teachers
    .filter((teacher) => teacher.isActive && teacher.id !== options.absentTeacherId)
    .filter((teacher) => canTeach(teacher, options.subjectId ?? null))
    .filter((teacher) => !busy.has(`${teacher.id}::${options.dayOfWeek}::${options.periodId}`))
    .map((teacher) => {
      const own = assigned.filter((entry) => entry.teacherId === teacher.id);
      const capacity = Math.max(1, teacher.maxPeriodsPerWeek);
      return {
        ...teacher,
        periods: own.length,
        utilisation: own.length / capacity,
        sameDayPeriods: own.filter((entry) => entry.dayOfWeek === options.dayOfWeek).length,
      };
    })
    .filter((teacher) => teacher.periods < Math.max(1, teacher.maxPeriodsPerWeek))
    .sort(
      (a, b) =>
        a.utilisation - b.utilisation ||
        a.sameDayPeriods - b.sameDayPeriods ||
        a.fullName.localeCompare(b.fullName),
    );
}

/** Automatically assigns only the selected class's unassigned lessons. */
export function autoAssignTeachers(
  entries: PlannerEntry[],
  teachers: PlannerTeacher[],
  targetEntryIds: string[],
): AutoAssignResult {
  const before = computeLoads(entries, teachers);
  const working = entries.map((entry) => ({ ...entry }));
  const targets = new Set(targetEntryIds);
  const moves: PlannedMove[] = [];
  const unfilled: PlannerEntry[] = [];
  const count = new Map(teachers.map((teacher) => [teacher.id, 0]));
  const busy = new Map(teachers.map((teacher) => [teacher.id, new Set<string>()]));
  const active = teachers.filter((teacher) => teacher.isActive);
  const totalScheduled = entries.filter((entry) => entry.teacherId || targets.has(entry.id)).length;
  const totalCapacity = active.reduce((sum, teacher) => sum + Math.max(1, teacher.maxPeriodsPerWeek), 0);
  const nameOf = (id: string | null) =>
    (id && teachers.find((teacher) => teacher.id === id)?.fullName) || "Unassigned";

  for (const entry of working) {
    if (!entry.teacherId) continue;
    count.set(entry.teacherId, (count.get(entry.teacherId) ?? 0) + 1);
    busy.get(entry.teacherId)?.add(slotKey(entry));
  }

  const candidateScore = (teacher: PlannerTeacher) => {
    const capacity = Math.max(1, teacher.maxPeriodsPerWeek);
    const target = totalCapacity > 0 ? (totalScheduled * capacity) / totalCapacity : 0;
    return (count.get(teacher.id) ?? 0) - target;
  };

  for (const entry of working.filter((row) => targets.has(row.id) && !row.teacherId)) {
    const candidate = active
      .filter((teacher) => canTeach(teacher, entry.subjectId))
      .filter((teacher) => !busy.get(teacher.id)?.has(slotKey(entry)))
      .filter((teacher) => (count.get(teacher.id) ?? 0) < Math.max(1, teacher.maxPeriodsPerWeek))
      .sort((a, b) => candidateScore(a) - candidateScore(b) || a.fullName.localeCompare(b.fullName))[0];

    if (!candidate) {
      unfilled.push(entry);
      continue;
    }

    entry.teacherId = candidate.id;
    count.set(candidate.id, (count.get(candidate.id) ?? 0) + 1);
    busy.get(candidate.id)?.add(slotKey(entry));
    moves.push({
      entryId: entry.id,
      label: entry.label,
      dayOfWeek: entry.dayOfWeek,
      periodId: entry.periodId,
      fromTeacherId: null,
      fromTeacherName: nameOf(null),
      toTeacherId: candidate.id,
      toTeacherName: candidate.fullName,
      reason: "fill",
    });
  }

  return { moves, unfilled, before, after: computeLoads(working, teachers) };
}

/**
 * Equalises teaching load across the active teachers.
 *
 * 1. Every unassigned lesson goes to the qualified, free teacher who is
 *    furthest below their fair share.
 * 2. Lessons are then moved from over-loaded to under-loaded teachers as long
 *    as each move genuinely reduces the spread, never double-booking anyone and
 *    never exceeding a teacher's weekly capacity.
 */
export function balanceTeachingLoad(
  entries: PlannerEntry[],
  teachers: PlannerTeacher[],
  options: { fillEmpty?: boolean; rebalance?: boolean } = {},
): BalanceResult {
  const { fillEmpty = true, rebalance = true } = options;
  const active = teachers.filter((teacher) => teacher.isActive);
  const before = computeLoads(entries, teachers);
  const working = entries.map((entry) => ({ ...entry }));
  const moves: PlannedMove[] = [];

  const nameOf = (id: string | null): string =>
    (id && teachers.find((teacher) => teacher.id === id)?.fullName) || "Unassigned";

  // Slot occupancy per teacher, so we never double-book.
  const busy = new Map<string, Set<string>>();
  for (const teacher of teachers) busy.set(teacher.id, new Set());
  for (const entry of working) {
    if (entry.teacherId) busy.get(entry.teacherId)?.add(slotKey(entry));
  }

  const count = new Map<string, number>();
  for (const teacher of teachers) {
    count.set(teacher.id, working.filter((entry) => entry.teacherId === teacher.id).length);
  }

  const targets = new Map(before.map((load) => [load.teacherId, load.target]));
  const gap = (teacherId: string): number => (count.get(teacherId) ?? 0) - (targets.get(teacherId) ?? 0);

  function assign(entry: PlannerEntry, toId: string, reason: PlannedMove["reason"]) {
    const fromId = entry.teacherId;
    if (fromId) {
      busy.get(fromId)?.delete(slotKey(entry));
      count.set(fromId, (count.get(fromId) ?? 1) - 1);
    }
    entry.teacherId = toId;
    busy.get(toId)?.add(slotKey(entry));
    count.set(toId, (count.get(toId) ?? 0) + 1);
    moves.push({
      entryId: entry.id,
      label: entry.label,
      dayOfWeek: entry.dayOfWeek,
      periodId: entry.periodId,
      fromTeacherId: fromId,
      fromTeacherName: nameOf(fromId),
      toTeacherId: toId,
      toTeacherName: nameOf(toId),
      reason,
    });
  }

  function candidatesFor(entry: PlannerEntry): PlannerTeacher[] {
    return active
      .filter((teacher) => teacher.id !== entry.teacherId)
      .filter((teacher) => canTeach(teacher, entry.subjectId))
      .filter((teacher) => !busy.get(teacher.id)?.has(slotKey(entry)))
      .filter((teacher) => (count.get(teacher.id) ?? 0) < Math.max(1, teacher.maxPeriodsPerWeek))
      .sort((a, b) => gap(a.id) - gap(b.id));
  }

  const unfilled: PlannerEntry[] = [];

  if (fillEmpty) {
    for (const entry of working.filter((row) => !row.teacherId)) {
      const best = candidatesFor(entry)[0];
      if (best) assign(entry, best.id, "fill");
      else unfilled.push(entry);
    }
  }

  if (rebalance && active.length > 1) {
    const maxIterations = working.length * 4 + 50;
    for (let i = 0; i < maxIterations; i += 1) {
      const ranked = [...active].sort((a, b) => gap(b.id) - gap(a.id));
      const heaviest = ranked[0];
      const lightest = ranked[ranked.length - 1];
      if (!heaviest || !lightest) break;

      const spread = gap(heaviest.id) - gap(lightest.id);
      if (spread <= 1) break;

      let moved = false;
      for (const donor of ranked) {
        if (gap(donor.id) <= 0) break;
        const donorEntries = working.filter((entry) => entry.teacherId === donor.id);
        for (const entry of donorEntries) {
          const receiver = candidatesFor(entry).find((teacher) => gap(donor.id) - gap(teacher.id) > 1);
          if (!receiver) continue;
          assign(entry, receiver.id, "rebalance");
          moved = true;
          break;
        }
        if (moved) break;
      }
      if (!moved) break;
    }
  }

  return { moves, unfilled, before, after: computeLoads(working, teachers) };
}

/** Spread of the load distribution — lower is better balanced. */
export function loadSpread(loads: TeacherLoad[]): number {
  const active = loads.filter((load) => load.capacity > 0);
  if (active.length === 0) return 0;
  const deviations = active.map((load) => load.deviation);
  return Math.max(...deviations) - Math.min(...deviations);
}
