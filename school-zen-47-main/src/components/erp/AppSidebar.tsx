import { Link, useRouterState } from "@tanstack/react-router";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CalendarCheck,
  CalendarClock,
  GraduationCap,
  IndianRupee,
  LayoutDashboard,
  ListTree,
  Receipt,
  Bell,
  Settings,
  Percent,
  Link2,
  BellRing,
  Wallet,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { ROLE_LABELS } from "@/lib/erp/format";
import { useSchool } from "@/lib/erp/useSchool";
import { useSession } from "@/hooks/useSession";

const groups = [
  {
    label: "Overview",
    items: [{ title: "Dashboard", url: "/dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Fee Management",
    items: [
      { title: "Fee Ledger & Collection", url: "/fees", icon: IndianRupee },
      { title: "Fee Structures", url: "/fee-structures", icon: ListTree },
      { title: "Receipts", url: "/receipts", icon: Receipt },
      { title: "Fee Reminders", url: "/reminders", icon: BellRing },
      { title: "Parent Portal", url: "/portal", icon: Wallet },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "Concessions", url: "/concessions", icon: Percent },
      { title: "Parent Links", url: "/guardians", icon: Link2 },
      { title: "Settings", url: "/settings", icon: Settings },
    ],
  },
  {
    label: "School",
    items: [
      { title: "Students", url: "/students", icon: Users },
      { title: "Attendance", url: "/attendance", icon: CalendarCheck },
      { title: "Academics", url: "/academics", icon: BookOpen },
      { title: "Timetable & Load", url: "/timetable", icon: CalendarClock },
    ],
  },
  {
    label: "Insights",
    items: [
      { title: "Outstanding Dues", url: "/outstanding", icon: AlertTriangle },
      { title: "Reports", url: "/reports", icon: BarChart3 },
      { title: "Notifications", url: "/notifications", icon: Bell },
      { title: "Audit Log", url: "/audit", icon: ShieldCheck },
    ],
  },
];

export function AppSidebar() {
  const SCHOOL = useSchool();
  const { state } = useSidebar();
  const collapsed = state === "collapsed";
  const pathname = useRouterState({ select: (router) => router.location.pathname });
  const { session } = useSession();

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="border-b border-sidebar-border px-3 py-4">
        <div className="flex items-center gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-sidebar-primary text-sidebar-primary-foreground">
            <GraduationCap className="size-5" />
          </span>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold leading-tight">{SCHOOL.name}</p>
              <p className="truncate text-xs text-sidebar-foreground/60">School ERP</p>
            </div>
          )}
        </div>
      </SidebarHeader>

      <SidebarContent>
        {groups.map((group) => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarGroupContent>
              <SidebarMenu>
                {group.items.map((item) => (
                  <SidebarMenuItem key={item.url}>
                    <SidebarMenuButton asChild isActive={pathname.startsWith(item.url)} tooltip={item.title}>
                      <Link to={item.url} className="flex items-center gap-2">
                        <item.icon className="size-4" />
                        {!collapsed && <span className="truncate">{item.title}</span>}
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </SidebarGroupContent>
          </SidebarGroup>
        ))}
      </SidebarContent>

      <SidebarFooter className="border-t border-sidebar-border">
        {!collapsed && session && (
          <div className="px-2 py-1">
            <p className="truncate text-sm font-medium">{session.fullName}</p>
            <p className="truncate text-xs text-sidebar-foreground/60">{ROLE_LABELS[session.role] ?? session.role}</p>
          </div>
        )}
      </SidebarFooter>
    </Sidebar>
  );
}
