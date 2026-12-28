/**
 * Fee arithmetic used by the ledger, receipts, dashboards and reports.
 * A ledger line ("assignment") is the single source of truth:
 *   net payable = amount + fine + late_fee - discount - scholarship
 *   balance     = net payable - paid_amount
 */

export interface LedgerLine {
  id: string;
  period_label: string;
  amount: number;
  discount: number;
  scholarship: number;
  fine: number;
  late_fee: number;
  paid_amount: number;
  due_date: string;
  category_id: string;
  original_due_date?: string | null;
  extension_limit_days?: number;
  late_interest_rate?: number;
  late_interest_amount?: number;
}

export interface LedgerTotals {
  gross: number;
  discount: number;
  scholarship: number;
  fine: number;
  lateFee: number;
  netPayable: number;
  paid: number;
  balance: number;
  overdue: number;
}

export function lineNet(line: LedgerLine): number {
  return (
    Number(line.amount) +
    Number(line.fine) +
    Number(line.late_fee) -
    Number(line.discount) -
    Number(line.scholarship)
  );
}

export function lineBalance(line: LedgerLine): number {
  return Math.max(0, lineNet(line) - Number(line.paid_amount));
}

export function lineStatus(line: LedgerLine): "paid" | "partial" | "overdue" | "pending" {
  const balance = lineBalance(line);
  if (balance <= 0) return "paid";
  if (Number(line.paid_amount) > 0) return "partial";
  if (new Date(line.due_date) < new Date(new Date().toDateString())) return "overdue";
  return "pending";
}

export function lateInterestPreview(line: LedgerLine, paidOn: string): number {
  const rate = Number(line.late_interest_rate ?? 0);
  if (!rate || paidOn <= line.due_date) return 0;
  const daysLate = Math.max(0, Math.floor((Date.parse(`${paidOn}T00:00:00Z`) - Date.parse(`${line.due_date}T00:00:00Z`)) / 86_400_000));
  const periods = Math.max(1, Math.ceil(daysLate / 30));
  return Math.round((Number(line.amount) * rate * periods) / 100 * 100) / 100;
}

export function totalsFor(lines: LedgerLine[]): LedgerTotals {
  const today = new Date(new Date().toDateString());
  return lines.reduce<LedgerTotals>(
    (acc, line) => {
      const balance = lineBalance(line);
      acc.gross += Number(line.amount);
      acc.discount += Number(line.discount);
      acc.scholarship += Number(line.scholarship);
      acc.fine += Number(line.fine);
      acc.lateFee += Number(line.late_fee);
      acc.netPayable += lineNet(line);
      acc.paid += Number(line.paid_amount);
      acc.balance += balance;
      if (balance > 0 && new Date(line.due_date) < today) acc.overdue += balance;
      return acc;
    },
    {
      gross: 0,
      discount: 0,
      scholarship: 0,
      fine: 0,
      lateFee: 0,
      netPayable: 0,
      paid: 0,
      balance: 0,
      overdue: 0,
    },
  );
}

/**
 * Allocates a payment across outstanding lines, oldest due date first.
 * Returns the per-line allocations plus any unallocated remainder (advance).
 */
export function allocatePayment(
  lines: LedgerLine[],
  amount: number,
): { allocations: { assignment_id: string; amount: number; newPaid: number }[]; unallocated: number } {
  let remaining = Math.max(0, amount);
  const allocations: { assignment_id: string; amount: number; newPaid: number }[] = [];
  const ordered = [...lines]
    .filter((line) => lineBalance(line) > 0)
    .sort((a, b) => a.due_date.localeCompare(b.due_date));

  for (const line of ordered) {
    if (remaining <= 0) break;
    const due = lineBalance(line);
    const take = Math.min(due, remaining);
    allocations.push({
      assignment_id: line.id,
      amount: take,
      newPaid: Number(line.paid_amount) + take,
    });
    remaining -= take;
  }

  return { allocations, unallocated: remaining };
}
