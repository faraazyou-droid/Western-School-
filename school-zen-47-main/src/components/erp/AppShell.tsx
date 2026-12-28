import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { LogOut } from "lucide-react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { AppSidebar } from "./AppSidebar";
import { GlobalSearch } from "./GlobalSearch";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useSession";

/** Authenticated ERP shell: sidebar, sticky toolbar with global search, sign out. */
export function AppShell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { session, role, isPending } = useSession();

  async function signOut() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  }

  if (isPending) {
    return <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">Checking admin access…</div>;
  }

  if (!session || role !== "super_admin") {
    return <div className="flex min-h-screen items-center justify-center bg-background px-4 text-center text-sm text-destructive">Super Admin access is required to open this application.</div>;
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b bg-background/85 px-3 py-2 backdrop-blur print:hidden">
            <SidebarTrigger />
            <GlobalSearch />
            <div className="ml-auto flex items-center gap-2">
              {session ? (
                <>
                  <span className="hidden text-sm text-muted-foreground sm:inline">{session.email}</span>
                  <Button variant="ghost" size="sm" onClick={signOut}>
                    <LogOut className="mr-2 size-4" /> Sign out
                  </Button>
                </>
              ) : (
                !isPending && (
                  <Button size="sm" onClick={() => navigate({ to: "/auth" })}>
                    Sign in
                  </Button>
                )
              )}
            </div>
          </header>
          <main className="min-w-0 flex-1 space-y-6 p-4 sm:p-6">{children}</main>
        </div>
      </div>
    </SidebarProvider>
  );
}
