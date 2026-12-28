import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BATCH = 40; // per call; the UI repeats until nothing is left

/** "98200 12345" / "+91 98200…" -> "+919820012345"; null when it does not look like a phone number. */
function normalizePhone(raw: string | null | undefined): string | null {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith("91")) return `+${digits}`;
  return digits.length >= 11 && digits.length <= 15 ? `+${digits}` : null;
}

/**
 * Turns queued reminders into Razorpay Payment Links.
 *  - sms / email: Razorpay itself sends the message (notify.sms / notify.email) with the pay link.
 *  - whatsapp:   the link is created without notification; staff tap "Open WhatsApp" in the log.
 * Env (server only): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET.
 */
export const sendQueuedReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: roles } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId);
    if (!(roles ?? []).some((r) => ["super_admin", "principal", "accountant"].includes(r.role)))
      throw new Error("Only finance staff can send reminders");

    const keyId = process.env.RAZORPAY_KEY_ID;
    const keySecret = process.env.RAZORPAY_KEY_SECRET;
    if (!keyId || !keySecret) throw new Error("Razorpay is not configured");
    const auth = `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`;

    const { data: queued, error } = await supabaseAdmin
      .from("reminder_log")
      .select("id, student_id, channel, body")
      .eq("status", "queued")
      .is("payment_link_id", null)
      .order("created_at")
      .limit(BATCH);
    if (error) throw new Error(error.message);

    let sent = 0;
    let failed = 0;

    async function handleRow(row: NonNullable<typeof queued>[number]) {
      const fail = async (message: string) => {
        failed += 1;
        await supabaseAdmin.from("reminder_log").update({ status: "failed", error: message.slice(0, 300) }).eq("id", row.id);
      };
      try {
        const [{ data: student }, { data: lines }] = await Promise.all([
          supabaseAdmin.from("students").select("first_name,last_name,admission_no,guardian_phone,guardian_email").eq("id", row.student_id!).maybeSingle(),
          supabaseAdmin.from("fee_assignments").select("amount,fine,late_fee,discount,scholarship,paid_amount").eq("student_id", row.student_id!),
        ]);
        if (!student) return fail("Student not found");

        // Always use the CURRENT balance, not the one at queue time.
        const balance = (lines ?? []).reduce(
          (s, l) => s + Math.max(0, Number(l.amount) + Number(l.fine) + Number(l.late_fee) - Number(l.discount) - Number(l.scholarship) - Number(l.paid_amount)),
          0,
        );
        if (balance <= 0) return fail("No dues pending");

        const phone = normalizePhone(student.guardian_phone);
        const email = student.guardian_email?.trim() || null;
        const wantsSms = row.channel === "sms";
        const wantsEmail = row.channel === "email";
        if (wantsSms && !phone) return fail("No valid phone number");
        if (wantsEmail && !email) return fail("No email address");

        const customer: Record<string, string> = { name: `${student.first_name} ${student.last_name}`.trim() };
        if (phone) customer.contact = phone;
        if (email) customer.email = email;

        const payload: Record<string, unknown> = {
          amount: Math.round(balance * 100),
          currency: "INR",
          reference_id: row.id, // our reminder id; the webhook maps the payment back through it
          description: row.body.slice(0, 500),
          customer,
          notify: { sms: wantsSms, email: wantsEmail },
          reminder_enable: false,
          expire_by: Math.floor(Date.now() / 1000) + 30 * 24 * 3600,
          notes: { admission_no: student.admission_no },
        };
        if (balance > 100) {
          payload.accept_partial = true;
          payload.first_min_partial_amount = 10000; // ₹100 minimum for the first partial payment
        }

        const response = await fetch("https://api.razorpay.com/v1/payment_links", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: auth },
          body: JSON.stringify(payload),
        });
        const body = (await response.json()) as { id?: string; short_url?: string; error?: { description?: string } };
        if (!response.ok || !body.id) return fail(body.error?.description ?? `Razorpay error ${response.status}`);

        const isWhatsapp = row.channel === "whatsapp";
        await supabaseAdmin
          .from("reminder_log")
          .update({
            payment_link_id: body.id,
            payment_link_url: body.short_url ?? null,
            to_address: wantsEmail ? email : phone,
            // WhatsApp rows stay "queued" until staff send them; sms/email were sent by Razorpay.
            status: isWhatsapp ? "queued" : "sent",
            sent_at: isWhatsapp ? null : new Date().toISOString(),
            error: null,
          })
          .eq("id", row.id);
        sent += 1;
      } catch (e) {
        await fail(e instanceof Error ? e.message : "Unexpected error");
      }
    }

    // 5 at a time keeps us well inside Razorpay's rate limits.
    const rows = queued ?? [];
    for (let i = 0; i < rows.length; i += 5) await Promise.all(rows.slice(i, i + 5).map(handleRow));

    const { count } = await supabaseAdmin
      .from("reminder_log")
      .select("id", { count: "exact", head: true })
      .eq("status", "queued")
      .is("payment_link_id", null);

    return { sent, failed, remaining: count ?? 0 };
  });
