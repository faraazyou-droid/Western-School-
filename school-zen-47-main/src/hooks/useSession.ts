import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import type { AppRole } from "@/lib/erp/api";
import { FINANCE_ROLES, STAFF_ROLES } from "@/lib/erp/format";
import { bootstrapSession } from "@/lib/erp/session.functions";

/**
 * Current session, profile and role. The server-side bootstrap makes sure the
 * signed-in account has a profile row and a role (the first account created
 * becomes the Super Admin, later accounts default to Teacher).
 */
export function useSession() {
  const bootstrap = useServerFn(bootstrapSession);
  const query = useQuery({
    queryKey: ["session"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const user = userData.user;
      if (!user) return null;

      const result = await bootstrap();

      const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();

      return {
        userId: user.id,
        email: user.email ?? "",
        fullName: profile?.full_name ?? result.fullName ?? user.email ?? "User",
        role: (result.role ?? "teacher") as AppRole,
      };
    },
    staleTime: 60_000,
  });


  const role = query.data?.role;
  return {
    ...query,
    session: query.data ?? null,
    role,
    isStaff: role ? STAFF_ROLES.includes(role) : false,
    canCollectFees: role ? FINANCE_ROLES.includes(role) : false,
    canManageMasters: role ? ["super_admin", "principal"].includes(role) : false,
  };
}
