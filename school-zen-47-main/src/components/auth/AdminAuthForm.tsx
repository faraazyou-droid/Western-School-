import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Loader2, LogIn, ShieldCheck, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useSession } from "@/hooks/useSession";
import { SCHOOL } from "@/lib/erp/format";

type AuthMode = "sign-in" | "sign-up";

export function AdminAuthForm() {
  const navigate = useNavigate();
  const { session, role, isPending } = useSession();
  const [mode, setMode] = useState<AuthMode>("sign-in");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [confirmationSent, setConfirmationSent] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (session && role === "super_admin") navigate({ to: "/dashboard", replace: true });
  }, [navigate, role, session]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSubmitting(true);
    setErrorMessage("");
    setConfirmationSent(false);

    try {
      if (mode === "sign-up") {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: window.location.origin,
            data: { full_name: fullName.trim() },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setConfirmationSent(true);
          return;
        }
      } else {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) throw error;
      }

      const { data: userData } = await supabase.auth.getUser();
      if (userData.user) {
        toast.success("Signed in successfully");
        navigate({ to: "/dashboard", replace: true });
      }
    } catch (authError) {
      setErrorMessage(authError instanceof Error ? authError.message : "Authentication failed. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (isPending || (session && role === "super_admin")) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-primary" aria-label="Loading" />
      </div>
    );
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-background px-4 py-8">
      <section className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-primary text-primary-foreground shadow-lg">
            <ShieldCheck className="size-8" />
          </div>
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-primary">Admin access</p>
          <h1 className="mt-2 font-display text-3xl font-semibold tracking-tight text-foreground">{SCHOOL.name}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Secure administration for fees, students and timetables.</p>
        </div>

        <div className="panel p-6 sm:p-8">
          <div className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1">
            <Button
              type="button"
              variant={mode === "sign-in" ? "default" : "ghost"}
              size="sm"
              onClick={() => setMode("sign-in")}
            >
              <LogIn /> Sign in
            </Button>
            <Button
              type="button"
              variant={mode === "sign-up" ? "default" : "ghost"}
              size="sm"
              onClick={() => setMode("sign-up")}
            >
              <UserPlus /> First admin
            </Button>
          </div>

          <div className="mb-5">
            <h2 className="font-display text-xl font-semibold">{mode === "sign-in" ? "Welcome back" : "Create the first admin"}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {mode === "sign-in" ? "Use the verified admin email for this school." : "Email verification is required before access is granted."}
            </p>
          </div>

          <form className="space-y-4" onSubmit={submit}>
            {mode === "sign-up" && (
              <div className="space-y-2">
                <Label htmlFor="full-name">Full name</Label>
                <Input id="full-name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} required />
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="admin-email">Admin email</Label>
              <Input id="admin-email" type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label htmlFor="admin-password">Password</Label>
              <Input id="admin-password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
              <p className="text-xs text-muted-foreground">Use at least 8 characters.</p>
            </div>

            {confirmationSent && (
              <p className="rounded-md border border-success/30 bg-success/10 px-3 py-2 text-sm text-success">
                Check your email to verify the admin account, then return here to sign in.
              </p>
            )}
            {errorMessage && <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{errorMessage}</p>}

            <Button className="w-full" type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="animate-spin" />}
              {mode === "sign-in" ? "Sign in as admin" : "Create admin account"}
            </Button>
          </form>
        </div>
        <p className="mt-5 text-center text-xs text-muted-foreground">Only accounts with the Super Admin role can open the school system.</p>
      </section>
    </main>
  );
}