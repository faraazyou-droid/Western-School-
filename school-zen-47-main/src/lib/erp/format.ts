/** Shared formatting helpers for the ERP (INR currency, dates, initials). */

export const SCHOOL = {
  name: "Western English School",
  tagline: "Excellence · Discipline · Character",
  address: "Station Road, Pune, Maharashtra 411001",
  phone: "+91 20 2612 8800",
  email: "office@westernenglishschool.edu.in",
};

export function inr(value: number | null | undefined): string {
  const amount = Number(value ?? 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(amount);
}

export function num(value: number | null | undefined): number {
  return Number(value ?? 0);
}

export function shortDate(value: string | Date | null | undefined): string {
  if (!value) return "—";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export function isoDate(value: Date = new Date()): string {
  return value.toISOString().slice(0, 10);
}

export function initials(first?: string | null, last?: string | null): string {
  return `${first?.[0] ?? ""}${last?.[0] ?? ""}`.toUpperCase() || "ST";
}

export function titleCase(value: string): string {
  return value
    .split(/[_\s]+/)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export const ROLE_LABELS: Record<string, string> = {
  super_admin: "Super Admin",
  principal: "Principal",
  accountant: "Accountant",
  teacher: "Teacher",
  parent: "Parent",
  student: "Student",
};

/** Roles allowed to record money movement / edit master data. */
export const STAFF_ROLES = ["super_admin", "principal", "accountant", "teacher"];
export const FINANCE_ROLES = ["super_admin", "principal", "accountant"];
