import { supabase } from '@/integrations/supabase/client'

export interface FeeItem {
  id?: string
  student_id?: string
  title?: string
  amount?: number
  paid?: number | boolean
  paid_amount?: number
  balance?: number
  status?: string
  created_at?: string
}

export function lineBalance(item: FeeItem): number {
  if (typeof item.balance === 'number') return Math.max(0, item.balance)
  const total = Number(item.amount ?? 0)
  const paid =
    typeof item.paid_amount === 'number'
      ? item.paid_amount
      : typeof item.paid === 'number'
        ? item.paid
        : item.paid === true
          ? total
          : 0
  return Math.max(0, total - paid)
}

export function lineStatus(item: FeeItem): string {
  if (item.status) return item.status
  const bal = lineBalance(item)
  if (bal <= 0 && Number(item.amount ?? 0) > 0) return 'Paid'
  if (bal > 0 && bal < Number(item.amount ?? 0)) return 'Partial'
  return 'Pending'
}

export function totalsFor(items: FeeItem[] = []) {
  let totalAmount = 0
  let totalPaid = 0
  let totalBalance = 0

  for (const item of items) {
    const amt = Number(item.amount ?? 0)
    const bal = lineBalance(item)
    const paid = Math.max(0, amt - bal)
    totalAmount += amt
    totalPaid += paid
    totalBalance += bal
  }

  return {
    totalAmount,
    totalPaid,
    totalBalance,
    amount: totalAmount,
    paid: totalPaid,
    balance: totalBalance,
  }
}

export async function getFeeItems() {
  const { data, error } = await supabase.from('fees').select('*')
  if (error) return []
  return data ?? []
}

export async function recordFeePayment(payload: Record<string, unknown>) {
  const { data, error } = await supabase.from('payments').insert(payload).select().single()
  if (error) throw error
  return data
}