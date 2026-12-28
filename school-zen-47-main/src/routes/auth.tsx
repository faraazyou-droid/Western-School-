import { createFileRoute } from "@tanstack/react-router";
import { AdminAuthForm } from "@/components/auth/AdminAuthForm";

export const Route = createFileRoute("/auth")({
  head: () => ({
    meta: [
      { title: "Western English School" },
      { name: "description", content: "Western English School — Excellence · Discipline · Character." },
      { property: "og:title", content: "Western English School" },
      { property: "og:description", content: "Western English School — Excellence · Discipline · Character." },
    ],
  }),
  component: AuthPage,
});

function AuthPage() {
  return <AdminAuthForm />;
}
