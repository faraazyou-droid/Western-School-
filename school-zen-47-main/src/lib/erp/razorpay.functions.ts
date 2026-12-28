import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Creates a Razorpay order for a parent paying a child's fees online.
 * Env (server only): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET.
 * The identity comes from the validated bearer token, never from the client.
 */
export const createPaymentOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ studentId: z.string().uuid(), amount: z.number().positive().max(10_000_000) }))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Only a linked guardian (or finance staff) may start a payment for this student.
    const [{ data: link }, { data: roles }] = await Promise.all([
      supabaseAdmin
        .from("guardian_students")
        .select("id")
        .eq("user_id", context.userId)
        .eq("student_id", data.studentId)
        .maybeSingle(),
      supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId),
    ]);
    const isFinance = (roles ?? []).some((r) => ["super_admin", "principal", "accountant"].includes(r.role));
    if (!link && !isFinance) throw new Error("You are not linked to this student");

    // Never trust the client amount beyond the real dues + a sane cap: clamp to outstanding balance.
    const { data: lines, error: ledgerError } = await supabaseAdmin
      .from("fee_assignments")
      .select("amount, fine, late_fee, discount, scholarship, paid_amount")
      .eq("student_id", data.studentId);
    if (ledgerError) throw new Error(ledgerError.message);
    const balance = (lines ?? []).reduce(
      (sum, l) =>
        sum + Math.max(0, Number(l.amount) + Number(l.fine) + Number(l.late_fee) - Number(l.discount) - Number(l.scholarship) - Number(l.paid_amount)),
      0,
    );
    if (balance <= 0) throw new Error("No dues pending");
    const amount = Math.min(data.amount, balance);

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new Error("Online payments are not configured");

    const response = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
      },
      body: JSON.stringify({
        amount: Math.round(amount * 100), // paise
        currency: "INR",
        notes: { student_id: data.studentId },
      }),
    });
    if (!response.ok) throw new Error(`Gateway error (${response.status})`);
    const order = (await response.json()) as { id: string };

    const { error } = await supabaseAdmin.from("online_payments").insert({
      student_id: data.studentId,
      initiated_by: context.userId,
      amount,
      gateway_order_id: order.id,
    });
    if (error) throw new Error(error.message);

    return { orderId: order.id, keyId, amount };
  });
