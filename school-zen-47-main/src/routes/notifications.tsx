import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { Bell, Send } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createNotification, fetchNotifications } from "@/lib/erp/api";
import { shortDate, titleCase } from "@/lib/erp/format";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/notifications")({
  head: () => ({
    meta: [
      { title: "Notifications — Western English School ERP" },
      {
        name: "description",
        content: "Publish fee reminders, circulars and exam announcements to parents, students and staff from one place.",
      },
      { property: "og:title", content: "School Notifications" },
      { property: "og:description", content: "Send circulars, fee reminders and announcements to any audience." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <NotificationsPage />
    </AppShell>
  ),
});

const AUDIENCES = ["all", "parents", "students", "staff"];
const TYPES = ["general", "fee_reminder", "exam", "event"];

const schema = z.object({
  title: z.string().trim().min(3).max(120),
  body: z.string().trim().max(1000),
});

function NotificationsPage() {
  const queryClient = useQueryClient();
  const { isStaff } = useSession();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState("all");
  const [type, setType] = useState("general");

  const { data: notifications = [], isPending } = useQuery({
    queryKey: ["notifications"],
    queryFn: fetchNotifications,
  });

  const publish = useMutation({
    mutationFn: async () => {
      const parsed = schema.safeParse({ title, body });
      if (!parsed.success) throw new Error("Add a title of at least 3 characters");
      return createNotification({ title: parsed.data.title, body: parsed.data.body || null, audience, type });
    },
    onSuccess: () => {
      toast.success("Notification published");
      setTitle("");
      setBody("");
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  return (
    <>
      <PageHeader title="Notifications" description="Circulars, fee reminders and announcements sent from the office." />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Published"
          value={String(notifications.length)}
          icon={<Bell className="size-4" />}
          tone="primary"
        />
        <StatCard
          label="Fee reminders"
          value={String(notifications.filter((row) => row.type === "fee_reminder").length)}
          tone="warning"
        />
        <StatCard label="Latest" value={notifications[0] ? shortDate(notifications[0].created_at) : "—"} />
      </div>

      {isStaff && (
        <div className="panel grid gap-3 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_180px_180px]">
            <div className="grid gap-1.5">
              <Label htmlFor="notif-title">Title</Label>
              <Input
                id="notif-title"
                value={title}
                maxLength={120}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Term 2 fee due on 10th"
              />
            </div>
            <div className="grid gap-1.5">
              <Label>Audience</Label>
              <Select value={audience} onValueChange={setAudience}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {AUDIENCES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {titleCase(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label>Type</Label>
              <Select value={type} onValueChange={setType}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {TYPES.map((item) => (
                    <SelectItem key={item} value={item}>
                      {titleCase(item)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="notif-body">Message</Label>
            <Textarea
              id="notif-body"
              value={body}
              maxLength={1000}
              rows={3}
              onChange={(event) => setBody(event.target.value)}
            />
          </div>
          <Button
            size="sm"
            className="justify-self-start"
            onClick={() => publish.mutate()}
            disabled={publish.isPending}
          >
            <Send className="mr-2 size-4" /> {publish.isPending ? "Publishing…" : "Publish"}
          </Button>
        </div>
      )}

      <div className="grid gap-3">
        {notifications.map((row) => (
          <div key={row.id} className="panel flex flex-wrap items-start justify-between gap-3 p-4">
            <div className="min-w-0">
              <p className="font-medium">{row.title}</p>
              {row.body && <p className="mt-1 text-sm text-muted-foreground">{row.body}</p>}
              <p className="mt-2 text-xs text-muted-foreground">{shortDate(row.created_at)}</p>
            </div>
            <div className="flex gap-2">
              <Badge variant="secondary">{titleCase(row.audience)}</Badge>
              <Badge variant="outline">{titleCase(row.type)}</Badge>
            </div>
          </div>
        ))}
        {notifications.length === 0 && (
          <div className="panel py-10 text-center text-muted-foreground">
            {isPending ? "Loading notifications…" : "No notifications published yet."}
          </div>
        )}
      </div>
    </>
  );
}
