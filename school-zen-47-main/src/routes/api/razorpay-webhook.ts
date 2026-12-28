import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay webhook. Configure in the Razorpay dashboard:
 *   URL:     https://<your-domain>/api/razorpay-webhook
 *   Events:  payment.captured, payment_link.paid, payment_link.partially_paid
 *   Secret:  same value as env RAZORPAY_WEBHOOK_SECRET
 * Payments + receipts are created here (server-side, signature-verified), never from the browser.
 * Retries are safe: _collect_fee_internal is idempotent per online_payments row.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PaymentEntity { id: string; order_id?: string; amount?: number; method?: string }
interface LinkEntity { id: string; reference_id?: string }
interface RzpEvent {
  event: string;
  payload?: { payment?: { entity?: PaymentEntity }; payment_link?: { entity?: LinkEntity } };
}

export const Route = createFileRoute("/api/razorpay-webhook")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
        if (!secret) return new Response("not configured", { status: 500 });

        const raw = await request.text(); // must stay unparsed for the signature
        const signature = request.headers.get("x-razorpay-signature") ?? "";
        const expected = createHmac("sha256", secret).update(raw).digest("hex");
        const a = Buffer.from(signature);
        const b = Buffer.from(expected);
        if (a.length !== b.length || !timingSafeEqual(a, b)) return new Response("bad signature", { status: 401 });

        const event = JSON.parse(raw) as RzpEvent;
        const payment = event.payload?.payment?.entity;
        if (!payment?.id) return new Response("ignored", { status: 200 });

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const today = new Date().toISOString().slice(0, 10);

        /* ---- 1. Parent paid from the portal (order created by createPaymentOrder) ---- */
        if (event.event === "payment.captured") {
          if (!payment.order_id) return new Response("no order", { status: 200 });
          const { data: op } = await supabaseAdmin
            .from("online_payments").select("*").eq("gateway_order_id", payment.order_id).maybeSingle();
          // Not one of our portal orders (e.g. a payment-link payment): handled by the link events.
          if (!op) return new Response("not a portal order", { status: 200 });

          await supabaseAdmin.from("online_payments").update({ gateway_payment_id: payment.id }).eq("id", op.id);
          const { error } = await supabaseAdmin.rpc("_collect_fee_internal", {
            _student: op.student_id, _amount: Number(op.amount), _method: "online", _paid_on: today,
            _reference: payment.id, _remarks: `Online (${payment.method ?? "razorpay"})`,
            _collector: op.initiated_by, _collector_name: "Online Payment", _online_payment_id: op.id,
          });
          return error ? new Response(error.message, { status: 500 }) : new Response("ok", { status: 200 });
        }

        /* ---- 2. Parent paid a reminder's payment link (full or partial) ---- */
        if (event.event === "payment_link.paid" || event.event === "payment_link.partially_paid") {
          const link = event.payload?.payment_link?.entity;
          const reminderId = link?.reference_id;
          if (!link || !reminderId || !UUID.test(reminderId)) return new Response("not ours", { status: 200 });

          // The student comes from OUR reminder row, never from data inside the webhook body.
          const { data: reminder } = await supabaseAdmin
            .from("reminder_log").select("id, student_id").eq("id", reminderId).maybeSingle();
          if (!reminder?.student_id) return new Response("unknown reminder", { status: 200 });

          // One row per Razorpay payment: a link can take several partial payments.
          const amount = (payment.amount ?? 0) / 100;
          if (!(amount > 0)) return new Response("no amount", { status: 200 });
          const { error: insertError } = await supabaseAdmin.from("online_payments").insert({
            student_id: reminder.student_id, amount, gateway_payment_id: payment.id, payment_link_id: link.id,
          });
          if (insertError && insertError.code !== "23505") return new Response(insertError.message, { status: 500 });

          const { data: op } = await supabaseAdmin
            .from("online_payments").select("id").eq("gateway_payment_id", payment.id).single();
          const { error } = await supabaseAdmin.rpc("_collect_fee_internal", {
            _student: reminder.student_id, _amount: amount, _method: "online", _paid_on: today,
            _reference: payment.id, _remarks: `Payment link (${payment.method ?? "razorpay"})`,
            _collector: null, _collector_name: "Online Payment", _online_payment_id: op!.id,
          });
          if (error) return new Response(error.message, { status: 500 }); // Razorpay retries; safe
          await supabaseAdmin.from("reminder_log").update({ paid_at: new Date().toISOString() }).eq("id", reminder.id);
          return new Response("ok", { status: 200 });
        }

        return new Response("ignored", { status: 200 });
      },
    },
  },
});
