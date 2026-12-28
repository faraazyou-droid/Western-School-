/**
 * Data access layer. All reads/writes go through the browser Supabase client,
 * so Row Level Security applies as the signed-in user.
 */
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { isoDate } from "./format";

export type PaymentMethod = Database["public"]["Enums"]["payment_method"];
export type AttendanceStatus = Database["public"]["Enums"]["attendance_status"];
export type AppRole = Database["public"]["Enums"]["app_role"];
export type Student = Database["public"]["Tables"]["students"]["Row"];
export type FeeCategory = Database["public"]["Tables"]["fee_categories"]["Row"];

function unwrap<T>({ data, error }: { data: T; error: { message: string } | null }): NonNullable<T> {
  if (error) throw new Error(error.message);
  return data as NonNullable<T>;
}

/* ------------------------------- master data ------------------------------ */

export async function fetchClasses() {
  return unwrap(await supabase.from("classes").select("*").order("sort_order"));
}

export async function fetchSections() {
  return unwrap(await supabase.from("sections").select("*").order("name"));
}

export async function fetchAcademicYears() {
  return unwrap(await supabase.from("academic_years").select("*").order("start_date", { ascending: false }));
}

export async function fetchFeeCategories() {
  return unwrap(await supabase.from("fee_categories").select("*").order("sort_order"));
}

export async function fetchFeeStructures() {
  return unwrap(
    await supabase
      .from("fee_structures")
      .select("*, classes(name), academic_years(name), fee_structure_items(*, fee_categories(name, code))")
      .order("created_at"),
  );
}

export async function fetchSubjects() {
  return unwrap(await supabase.from("subjects").select("*, classes(name)").order("name"));
}

export async function fetchExams() {
  return unwrap(await supabase.from("exams").select("*").order("start_date"));
}

/* --------------------------------- students -------------------------------- */

const STUDENT_SELECT = "*, classes(name), sections(name)";

export async function fetchStudents(search = "") {
  let query = supabase.from("students").select(STUDENT_SELECT).order("admission_no").limit(300);
  const term = search.trim();
  if (term) {
    const like = `%${term}%`;
    query = query.or(
      [
        `admission_no.ilike.${like}`,
        `student_code.ilike.${like}`,
        `first_name.ilike.${like}`,
        `last_name.ilike.${like}`,
        `father_name.ilike.${like}`,
        `mother_name.ilike.${like}`,
        `guardian_phone.ilike.${like}`,
        `roll_no.ilike.${like}`,
      ].join(","),
    );
  }
  return unwrap(await query);
}

export async function fetchStudent(id: string) {
  return unwrap(await supabase.from("students").select(STUDENT_SELECT).eq("id", id).maybeSingle());
}

export async function createStudent(payload: Database["public"]["Tables"]["students"]["Insert"]) {
  const row = unwrap(await supabase.from("students").insert(payload).select("id").single());
  await logAudit("create", "student", row.id, { admission_no: payload.admission_no });
  await assignStructureToStudent(row.id, payload.class_id ?? null, payload.academic_year_id ?? null);
  return row;
}

export async function updateStudent(id: string, payload: Database["public"]["Tables"]["students"]["Update"]) {
  unwrap(await supabase.from("students").update(payload).eq("id", id).select("id").single());
  await logAudit("update", "student", id, payload as Record<string, unknown>);
}

/** Generates ledger lines for a newly admitted student from their class fee structure. */
async function assignStructureToStudent(studentId: string, classId: string | null, yearId: string | null) {
  if (!classId) return;
  const structures = unwrap(
    await supabase.from("fee_structures").select("id, academic_year_id, fee_structure_items(*)").eq("class_id", classId),
  );
  const structure = structures.find((s) => !yearId || s.academic_year_id === yearId) ?? structures[0];
  if (!structure) return;

  const rows: Database["public"]["Tables"]["fee_assignments"]["Insert"][] = [];
  const baseYear = new Date().getFullYear();
  for (const item of structure.fee_structure_items) {
    const periods =
      item.frequency === "monthly" ? 12 : item.frequency === "quarterly" ? 4 : item.frequency === "half_yearly" ? 2 : 1;
    for (let index = 0; index < periods; index += 1) {
      const monthStep = item.frequency === "monthly" ? index : item.frequency === "quarterly" ? index * 3 : index * 6;
      const due = new Date(baseYear, 3 + monthStep, item.due_day);
      rows.push({
        student_id: studentId,
        category_id: item.category_id,
        structure_id: structure.id,
        academic_year_id: structure.academic_year_id,
        amount: item.amount,
        due_date: isoDate(due),
        period_label:
          periods === 12
            ? due.toLocaleDateString("en-IN", { month: "short", year: "numeric" })
            : periods === 4
              ? `Q${index + 1}`
              : periods === 2
                ? `H${index + 1}`
                : item.frequency === "one_time"
                  ? "One Time"
                  : "Annual",
      });
    }
  }
  if (rows.length) unwrap(await supabase.from("fee_assignments").insert(rows).select("id"));
}

/* ----------------------------------- fees ---------------------------------- */

export async function fetchLedger(studentId: string) {
  return unwrap(
    await supabase
      .from("fee_assignments")
      .select("*, fee_categories(name, code, default_frequency)")
      .eq("student_id", studentId)
      .order("due_date"),
  );
}

export async function fetchPayments(studentId?: string) {
  let query = supabase
    .from("fee_payments")
    .select("*, students(first_name, last_name, admission_no), receipts(receipt_no, id, balance_after)")
    .neq("status", "cancelled")
    .order("paid_on", { ascending: false })
    .limit(500);
  if (studentId) query = query.eq("student_id", studentId);
  return unwrap(await query);
}

export async function fetchReceipts(search = "") {
  let query = supabase
    .from("receipts")
    .select(
      "*, students(first_name, last_name, admission_no, class_id, classes(name)), fee_payments(method, paid_on, amount, remarks, collected_by_name, reference_no)",
    )
    .order("issued_on", { ascending: false })
    .limit(500);
  const term = search.trim();
  if (term) query = query.ilike("receipt_no", `%${term}%`);
  return unwrap(await query);
}

export async function fetchReceipt(id: string) {
  return unwrap(
    await supabase
      .from("receipts")
      .select(
        "*, students(*, classes(name), sections(name)), fee_payments(*, payment_allocations(amount, fee_assignments(period_label, fee_categories(name))))",
      )
      .eq("id", id)
      .maybeSingle(),
  );
}

export interface CollectFeeInput {
  studentId: string;
  amount: number;
  method: PaymentMethod;
  paidOn: string;
  referenceNo?: string;
  remarks?: string;
  collectedByName: string;
  collectedBy?: string;
}

/**
 * Records a payment, allocates it oldest-due-first, stores any excess as advance and
 * issues a receipt — all inside ONE database transaction (collect_fee RPC), so a
 * failure can never leave a payment without a receipt.
 */
export async function collectFee(input: CollectFeeInput) {
  const rows = unwrap(
    await supabase.rpc("collect_fee", {
      _student: input.studentId,
      _amount: input.amount,
      _method: input.method,
      _paid_on: input.paidOn,
      _reference: input.referenceNo ?? "",
      _remarks: input.remarks ?? "",
      _collector_name: input.collectedByName,
    }),
  ) as { receipt_id: string; receipt_no: string }[];
  const row = rows[0];
  if (!row) throw new Error("Payment failed: no receipt returned");
  return { id: row.receipt_id, receipt_no: row.receipt_no };
}

export async function updateLedgerLine(
  id: string,
  payload: Database["public"]["Tables"]["fee_assignments"]["Update"],
) {
  unwrap(await supabase.from("fee_assignments").update(payload).eq("id", id).select("id").single());
  await logAudit("update", "fee_assignment", id, payload as Record<string, unknown>);
}

export async function createFeeStructure(payload: {
  name: string;
  academic_year_id: string;
  class_id: string;
  items: { category_id: string; amount: number; frequency: Database["public"]["Enums"]["fee_frequency"]; due_day: number }[];
}) {
  const structure = unwrap(
    await supabase
      .from("fee_structures")
      .insert({ name: payload.name, academic_year_id: payload.academic_year_id, class_id: payload.class_id })
      .select("id")
      .single(),
  );
  if (payload.items.length) {
    unwrap(
      await supabase
        .from("fee_structure_items")
        .insert(payload.items.map((item) => ({ ...item, structure_id: structure.id })))
        .select("id"),
    );
  }
  await logAudit("create", "fee_structure", structure.id, { name: payload.name });
  return structure;
}

/* -------------------------------- attendance ------------------------------- */

export async function fetchAttendance(params: { date?: string; from?: string; to?: string; studentId?: string }) {
  let query = supabase
    .from("attendance")
    .select("*, students(first_name, last_name, admission_no, class_id, section_id)")
    .order("date", { ascending: false })
    .limit(2000);
  if (params.date) query = query.eq("date", params.date);
  if (params.from) query = query.gte("date", params.from);
  if (params.to) query = query.lte("date", params.to);
  if (params.studentId) query = query.eq("student_id", params.studentId);
  return unwrap(await query);
}

export async function markAttendance(rows: { student_id: string; date: string; status: AttendanceStatus }[]) {
  unwrap(await supabase.from("attendance").upsert(rows, { onConflict: "student_id,date" }).select("id"));
  await logAudit("mark_attendance", "attendance", null, { count: rows.length, date: rows[0]?.date });
}

/* --------------------------------- academics ------------------------------- */

export async function fetchMarks(examId: string) {
  return unwrap(
    await supabase
      .from("marks")
      .select("*, students(first_name, last_name, admission_no, class_id), subjects(name, code)")
      .eq("exam_id", examId)
      .limit(3000),
  );
}

/* ------------------------------ notifications ------------------------------ */

export async function fetchNotifications() {
  return unwrap(await supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(100));
}

export async function createNotification(payload: Database["public"]["Tables"]["notifications"]["Insert"]) {
  unwrap(await supabase.from("notifications").insert(payload).select("id").single());
  await logAudit("create", "notification", null, { title: payload.title });
}

/* -------------------------------- dashboard -------------------------------- */

export async function fetchDashboard() {
  const today = isoDate();
  const monthStart = isoDate(new Date(new Date().getFullYear(), new Date().getMonth(), 1));

  const [students, ledger, payments, attendanceToday, admissions] = await Promise.all([
    supabase.from("students").select("id", { count: "exact", head: true }).eq("status", "active"),
    supabase.from("fee_assignments").select("amount, discount, scholarship, fine, late_fee, paid_amount, due_date"),
    supabase
      .from("fee_payments")
      .select("amount, paid_on, method, students(first_name, last_name, admission_no)")
      .neq("status", "cancelled")
      .order("paid_on", { ascending: false })
      .limit(400),
    supabase.from("attendance").select("status").eq("date", today),
    supabase
      .from("students")
      .select("id, first_name, last_name, admission_no, admission_date, classes(name)")
      .order("admission_date", { ascending: false })
      .limit(6),
  ]);

  if (ledger.error) throw new Error(ledger.error.message);
  if (payments.error) throw new Error(payments.error.message);

  const lines = ledger.data ?? [];
  const totals = lines.reduce(
    (acc, line) => {
      const net =
        Number(line.amount) + Number(line.fine) + Number(line.late_fee) - Number(line.discount) - Number(line.scholarship);
      const balance = Math.max(0, net - Number(line.paid_amount));
      acc.billed += net;
      acc.collected += Number(line.paid_amount);
      acc.pending += balance;
      if (balance > 0 && line.due_date < today) acc.overdue += balance;
      return acc;
    },
    { billed: 0, collected: 0, pending: 0, overdue: 0 },
  );

  const paymentRows = payments.data ?? [];
  const todayCollection = paymentRows
    .filter((row) => row.paid_on === today)
    .reduce((sum, row) => sum + Number(row.amount), 0);
  const monthCollection = paymentRows
    .filter((row) => row.paid_on >= monthStart)
    .reduce((sum, row) => sum + Number(row.amount), 0);

  const monthly = new Map<string, number>();
  for (const row of paymentRows) {
    const key = row.paid_on.slice(0, 7);
    monthly.set(key, (monthly.get(key) ?? 0) + Number(row.amount));
  }

  const attendanceRows = attendanceToday.data ?? [];
  const attendanceSummary = attendanceRows.reduce<Record<string, number>>((acc, row) => {
    acc[row.status] = (acc[row.status] ?? 0) + 1;
    return acc;
  }, {});

  const byMethod = paymentRows.reduce<Record<string, number>>((acc, row) => {
    acc[row.method] = (acc[row.method] ?? 0) + Number(row.amount);
    return acc;
  }, {});

  return {
    studentCount: students.count ?? 0,
    totals,
    todayCollection,
    monthCollection,
    monthlySeries: [...monthly.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([month, total]) => ({ month, total })),
    recentPayments: paymentRows.slice(0, 8),
    recentAdmissions: admissions.data ?? [],
    attendanceSummary,
    byMethod,
  };
}

/* -------------------------------- audit log -------------------------------- */

export async function logAudit(action: string, entity: string, entityId: string | null, details?: unknown) {
  const { data } = await supabase.auth.getUser();
  await supabase.from("audit_logs").insert({
    user_id: data.user?.id ?? null,
    user_name: data.user?.email ?? null,
    action,
    entity,
    entity_id: entityId,
    details: (details ?? null) as never,
  });
}

export async function fetchAuditLogs() {
  return unwrap(await supabase.from("audit_logs").select("*").order("created_at", { ascending: false }).limit(200));
}

/* ---------------------------- outstanding report --------------------------- */

export interface OutstandingRow {
  studentId: string;
  admissionNo: string;
  name: string;
  className: string;
  sectionName: string;
  classId: string | null;
  sectionId: string | null;
  fatherName: string;
  guardianPhone: string;
  netPayable: number;
  paid: number;
  balance: number;
  overdue: number;
  oldestDueDate: string | null;
  pendingLines: number;
}

export interface OutstandingFilters {
  classId?: string | undefined;
  sectionId?: string | undefined;
  /** Inclusive due-date window applied to ledger lines. */
  dueFrom?: string | undefined;
  dueTo?: string | undefined;
}

interface OutstandingQueryRow {
  student_id: string;
  amount: number;
  discount: number;
  scholarship: number;
  fine: number;
  late_fee: number;
  paid_amount: number;
  due_date: string;
  students: {
    admission_no: string;
    first_name: string;
    last_name: string;
    father_name: string | null;
    guardian_phone: string | null;
    class_id: string | null;
    section_id: string | null;
    classes: { name: string } | null;
    sections: { name: string } | null;
  } | null;
}

const sel = (value: string): string => value;

/** Students with pending fee dues, aggregated from their ledger lines. */
export async function fetchOutstandingReport(filters: OutstandingFilters = {}): Promise<OutstandingRow[]> {
  const today = isoDate();
  let query = supabase
    .from("fee_assignments")
    .select(
      sel(
        "student_id, amount, discount, scholarship, fine, late_fee, paid_amount, due_date, students!inner(admission_no, first_name, last_name, father_name, guardian_phone, status, class_id, section_id, classes(name), sections(name))",
      ),
    )
    .eq("students.status", "active")
    .limit(20000);

  if (filters.classId) query = query.eq("students.class_id", filters.classId);
  if (filters.sectionId) query = query.eq("students.section_id", filters.sectionId);
  if (filters.dueFrom) query = query.gte("due_date", filters.dueFrom);
  if (filters.dueTo) query = query.lte("due_date", filters.dueTo);

  const rows = unwrap(await query.returns<OutstandingQueryRow[]>());

  const map = new Map<string, OutstandingRow>();
  for (const row of rows) {
    const student = row.students;
    if (!student) continue;
    const net =
      Number(row.amount) + Number(row.fine) + Number(row.late_fee) - Number(row.discount) - Number(row.scholarship);
    const balance = Math.max(0, net - Number(row.paid_amount));

    const current =
      map.get(row.student_id) ??
      ({
        studentId: row.student_id,
        admissionNo: student.admission_no,
        name: `${student.first_name} ${student.last_name}`.trim(),
        className: student.classes?.name ?? "—",
        sectionName: student.sections?.name ?? "",
        classId: student.class_id,
        sectionId: student.section_id,
        fatherName: student.father_name ?? "—",
        guardianPhone: student.guardian_phone ?? "—",
        netPayable: 0,
        paid: 0,
        balance: 0,
        overdue: 0,
        oldestDueDate: null,
        pendingLines: 0,
      } satisfies OutstandingRow);

    current.netPayable += net;
    current.paid += Number(row.paid_amount);
    current.balance += balance;
    if (balance > 0) {
      current.pendingLines += 1;
      if (row.due_date < today) current.overdue += balance;
      if (!current.oldestDueDate || row.due_date < current.oldestDueDate) current.oldestDueDate = row.due_date;
    }
    map.set(row.student_id, current);
  }

  return [...map.values()].filter((row) => row.balance > 0).sort((a, b) => b.balance - a.balance);
}

/* -------------------------------- timetable -------------------------------- */

export type TimetablePeriod = Database["public"]["Tables"]["timetable_periods"]["Row"];
export type TeacherRow = Database["public"]["Tables"]["teachers"]["Row"] & {
  teacher_subjects: { id: string; subject_id: string }[];
};
export type TimetableEntryRow = Database["public"]["Tables"]["timetable_entries"]["Row"] & {
  subjects: { name: string; code: string } | null;
  teachers: { full_name: string; code: string } | null;
  classes: { name: string } | null;
  sections: { name: string } | null;
};

export async function fetchTeachers() {
  return unwrap(
    await supabase
      .from("teachers")
      .select("*, teacher_subjects(id, subject_id)")
      .order("full_name")
      .returns<TeacherRow[]>(),
  );
}

export async function fetchTimetablePeriods() {
  return unwrap(await supabase.from("timetable_periods").select("*").order("period_no"));
}

const TIMETABLE_SELECT =
  "*, subjects(name, code), teachers(full_name, code), classes(name), sections(name)";

export async function fetchTimetableEntries(filters: { classId?: string; sectionId?: string } = {}) {
  let query = supabase.from("timetable_entries").select(sel(TIMETABLE_SELECT)).limit(10000);
  if (filters.classId) query = query.eq("class_id", filters.classId);
  if (filters.sectionId) query = query.eq("section_id", filters.sectionId);
  return unwrap(await query.returns<TimetableEntryRow[]>());
}

export interface TimetableSlotInput {
  id?: string;
  classId: string;
  sectionId: string | null;
  academicYearId?: string | null;
  dayOfWeek: number;
  periodId: string;
  subjectId: string | null;
  teacherId: string | null;
  room?: string | null;
}

/** Create or update a single timetable slot. Empty subject + teacher clears it. */
export async function saveTimetableSlot(input: TimetableSlotInput) {
  if (!input.subjectId && !input.teacherId) {
    if (input.id) await deleteTimetableSlot(input.id);
    return null;
  }

  const payload = {
    class_id: input.classId,
    section_id: input.sectionId,
    academic_year_id: input.academicYearId ?? null,
    day_of_week: input.dayOfWeek,
    period_id: input.periodId,
    subject_id: input.subjectId,
    teacher_id: input.teacherId,
    room: input.room ?? null,
  };

  if (input.id) {
    return unwrap(await supabase.from("timetable_entries").update(payload).eq("id", input.id).select("id").single());
  }
  return unwrap(await supabase.from("timetable_entries").insert(payload).select("id").single());
}

export async function deleteTimetableSlot(id: string) {
  const { error } = await supabase.from("timetable_entries").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Apply a batch of teacher reassignments produced by the load planner. */
export async function applyTeacherAssignments(moves: { entryId: string; toTeacherId: string }[]) {
  for (const move of moves) {
    const { error } = await supabase
      .from("timetable_entries")
      .update({ teacher_id: move.toTeacherId })
      .eq("id", move.entryId);
    if (error) throw new Error(error.message);
  }
  return moves.length;
}

export interface TeacherInput {
  id?: string;
  fullName: string;
  code: string;
  email?: string | null;
  phone?: string | null;
  maxPeriodsPerWeek: number;
  isActive: boolean;
  subjectIds: string[];
}

export async function saveTeacher(input: TeacherInput) {
  const payload = {
    full_name: input.fullName,
    code: input.code,
    email: input.email ?? null,
    phone: input.phone ?? null,
    max_periods_per_week: input.maxPeriodsPerWeek,
    is_active: input.isActive,
  };

  const teacher = input.id
    ? unwrap(await supabase.from("teachers").update(payload).eq("id", input.id).select("id").single())
    : unwrap(await supabase.from("teachers").insert(payload).select("id").single());

  const { error: clearError } = await supabase.from("teacher_subjects").delete().eq("teacher_id", teacher.id);
  if (clearError) throw new Error(clearError.message);

  if (input.subjectIds.length > 0) {
    const { error } = await supabase
      .from("teacher_subjects")
      .insert(input.subjectIds.map((subjectId) => ({ teacher_id: teacher.id, subject_id: subjectId })));
    if (error) throw new Error(error.message);
  }
  return teacher.id;
}

export async function setTeacherActive(id: string, isActive: boolean) {
  const { error } = await supabase.from("teachers").update({ is_active: isActive }).eq("id", id);
  if (error) throw new Error(error.message);
}


/* ============================ v2: OnFees-style features ============================ */

export async function fetchSchoolSettings() {
  return unwrap(await supabase.from("school_settings").select("*").eq("id", 1).maybeSingle());
}

export async function cancelReceipt(receiptId: string, reason: string) {
  const { error } = await supabase.rpc("cancel_receipt", { _receipt: receiptId, _reason: reason });
  if (error) throw new Error(error.message);
}

export async function applyLateFees(): Promise<number> {
  const { data, error } = await supabase.rpc("apply_late_fees");
  if (error) throw new Error(error.message);
  return Number(data ?? 0);
}

/* ---- parent portal ---- */

/** Children linked to the signed-in parent (RLS restricts rows to them). */
export async function fetchMyChildren() {
  const { data: auth } = await supabase.auth.getUser();
  const links = unwrap(
    await supabase.from("guardian_students").select("student_id").eq("user_id", auth.user?.id ?? ""),
  );
  if (!links.length) return [];
  return unwrap(
    await supabase
      .from("students")
      .select(STUDENT_SELECT)
      .in("id", links.map((l) => l.student_id)),
  );
}

export async function linkGuardian(userId: string, studentId: string, relation?: string) {
  const { error } = await supabase
    .from("guardian_students")
    .insert({ user_id: userId, student_id: studentId, relation: relation ?? null });
  if (error) throw new Error(error.message);
}

/* ---- reminders ---- */

export async function fetchReminderTemplates() {
  return unwrap(await supabase.from("reminder_templates").select("*").order("name"));
}

export async function fetchReminderLog() {
  return unwrap(
    await supabase
      .from("reminder_log")
      .select("*, students(first_name, last_name, admission_no)")
      .order("created_at", { ascending: false })
      .limit(200),
  );
}

export function renderTemplate(body: string, vars: Record<string, string>): string {
  return body.replace(/{{\s*(\w+)\s*}}/g, (_, key: string) => vars[key] ?? "");
}

/** Queues one reminder per outstanding student using the chosen template. */
export async function queueReminders(templateId: string, rows: OutstandingRow[], schoolName: string) {
  const template = unwrap(await supabase.from("reminder_templates").select("*").eq("id", templateId).single());
  const items = rows
    .filter((row) => row.guardianPhone && row.guardianPhone !== "\u2014")
    .map((row) => ({
      student_id: row.studentId,
      channel: template.channel,
      to_address: row.guardianPhone,
      status: "queued" as const,
      body: renderTemplate(template.body, {
        student: row.name,
        parent: row.fatherName,
        balance: Math.round(row.balance).toLocaleString("en-IN"),
        due_date: row.oldestDueDate ?? "",
        school: schoolName,
      }),
    }));
  if (items.length) unwrap(await supabase.from("reminder_log").insert(items).select("id"));
  await logAudit("queue_reminders", "reminder", null, { count: items.length, template: template.name });
  return items.length;
}

/* ---- admin tools: settings, late-fee rules, concessions, guardians ---- */

export async function updateSchoolSettings(values: {
  name: string; tagline: string; address: string; phone: string; email: string; receipt_footer: string;
}) {
  const { error } = await supabase
    .from("school_settings")
    .update({ ...values, updated_at: new Date().toISOString() })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  await logAudit("update_school_settings", "school_settings", null, values);
}

export async function fetchLateFeeRules() {
  return unwrap(await supabase.from("late_fee_rules").select("*, fee_categories(name)").order("name"));
}

export interface LateFeeRuleInput {
  name: string; category_id: string | null; grace_days: number;
  calc_type: "flat" | "per_day" | "percent"; value: number; max_amount: number | null;
}
export async function saveLateFeeRule(input: LateFeeRuleInput) {
  const { error } = await supabase.from("late_fee_rules").insert(input);
  if (error) throw new Error(error.message);
}
export async function setLateFeeRuleActive(id: string, isActive: boolean) {
  const { error } = await supabase.from("late_fee_rules").update({ is_active: isActive }).eq("id", id);
  if (error) throw new Error(error.message);
}
export async function deleteLateFeeRule(id: string) {
  const { error } = await supabase.from("late_fee_rules").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function fetchConcessionTypes() {
  return unwrap(await supabase.from("concession_types").select("*, fee_categories(name)").order("name"));
}
export async function saveConcessionType(input: {
  name: string; calc_type: "flat" | "percent"; value: number; category_id: string | null;
}) {
  const { error } = await supabase.from("concession_types").insert(input);
  if (error) throw new Error(error.message);
}
export async function deleteConcessionType(id: string) {
  const { error } = await supabase.from("concession_types").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

export async function fetchStudentConcessions() {
  return unwrap(
    await supabase
      .from("student_concessions")
      .select("*, students(first_name, last_name, admission_no), concession_types(name, calc_type, value)")
      .order("created_at", { ascending: false })
      .limit(300),
  );
}
export async function requestConcession(admissionNo: string, concessionId: string) {
  const student = unwrap(
    await supabase.from("students").select("id").eq("admission_no", admissionNo.trim()).maybeSingle(),
  );
  if (!student) throw new Error(`No student with admission no. ${admissionNo}`);
  const { data: auth } = await supabase.auth.getUser();
  const { error } = await supabase
    .from("student_concessions")
    .insert({ student_id: student.id, concession_id: concessionId, requested_by: auth.user?.id ?? null });
  if (error) throw new Error(error.code === "23505" ? "This concession is already assigned to the student" : error.message);
}
export async function approveConcession(id: string) {
  const { error } = await supabase.rpc("approve_concession", { _id: id });
  if (error) throw new Error(error.message);
}
export async function rejectConcession(id: string) {
  const { error } = await supabase.from("student_concessions").update({ status: "rejected" }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function fetchGuardianLinks() {
  return unwrap(
    await supabase
      .from("guardian_students")
      .select("id, relation, user_id, students(first_name, last_name, admission_no, classes(name))")
      .limit(500),
  );
}
/** Links a parent login (found by the email they signed up with) to a student (by admission no.). */
export async function linkGuardianByEmail(email: string, admissionNo: string, relation: string) {
  const profile = unwrap(
    await supabase.from("profiles").select("id, full_name").ilike("email", email.trim()).maybeSingle(),
  );
  if (!profile) throw new Error("No login found for that email. Ask the parent to sign up first.");
  const student = unwrap(
    await supabase.from("students").select("id").eq("admission_no", admissionNo.trim()).maybeSingle(),
  );
  if (!student) throw new Error(`No student with admission no. ${admissionNo}`);
  const { error } = await supabase
    .from("guardian_students")
    .insert({ user_id: profile.id, student_id: student.id, relation: relation || null });
  if (error) throw new Error(error.code === "23505" ? "Already linked" : error.message);
  await logAudit("link_guardian", "guardian_students", student.id, { email, admissionNo });
  return profile.full_name;
}
export async function unlinkGuardian(id: string) {
  const { error } = await supabase.from("guardian_students").delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/* ---- reminder delivery helpers ---- */

export async function requeueFailedReminders() {
  const { error } = await supabase
    .from("reminder_log")
    .update({ status: "queued", error: null })
    .eq("status", "failed")
    .is("payment_link_id", null);
  if (error) throw new Error(error.message);
}

export async function markReminderSent(id: string) {
  const { error } = await supabase
    .from("reminder_log")
    .update({ status: "sent", sent_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(error.message);
}

/** wa.me click-to-chat URL carrying the message and the payment link. */
export function whatsappUrl(phone: string | null, body: string, payLink: string | null): string | null {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.length < 10) return null;
  const full = digits.length === 10 ? `91${digits}` : digits;
  return `https://wa.me/${full}?text=${encodeURIComponent(payLink ? `${body}\n${payLink}` : body)}`;
}
