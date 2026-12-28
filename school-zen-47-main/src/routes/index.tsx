import { createFileRoute } from "@tanstack/react-router";
import { AdminAuthForm } from "@/components/auth/AdminAuthForm";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Western English School" },
      {
        name: "description",
        content: "Western English School — Excellence · Discipline · Character.",
      },
      { property: "og:title", content: "Western English School" },
      {
        property: "og:description",
        content: "Western English School — Excellence · Discipline · Character.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Landing,
});

function Landing() {
  return <AdminAuthForm />;
}
