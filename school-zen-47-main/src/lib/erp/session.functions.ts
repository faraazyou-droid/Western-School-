import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Ensures the signed-in account has a profile row and a role.
 * The privileged bootstrap routine is only reachable from the server, and the
 * user identity comes from the validated bearer token — never from the client.
 */
export const bootstrapSession = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const claims = context.claims as Record<string, unknown> | null;
    const email = (claims?.["email"] as string | undefined) ?? "";
    const metadata = (claims?.["user_metadata"] as Record<string, unknown> | undefined) ?? {};
    const fullName = (metadata["full_name"] as string | undefined) ?? email;

    const { data, error } = await supabaseAdmin.rpc("bootstrap_user", {
      _user_id: context.userId,
      _full_name: fullName,
      _email: email,
    });
    if (error) throw new Error(error.message);

    return { userId: context.userId, email, fullName, role: data };
  });
