import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { CalendarRange, Printer } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader } from "@/components/erp/StatCard";
import { TimetableGrid } from "@/components/erp/TimetableGrid";
import { TeacherLoadPanel } from "@/components/erp/TeacherLoadPanel";
import { TeacherManager } from "@/components/erp/TeacherManager";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  fetchAcademicYears,
  fetchClasses,
  fetchSections,
  fetchTeachers,
  fetchTimetableEntries,
  fetchTimetablePeriods,
} from "@/lib/erp/api";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/timetable")({
  head: () => ({
    meta: [
      { title: "Timetable & Teacher Load — Western English School ERP" },
      {
        name: "description",
        content:
          "Build class timetables period by period and equalize the weekly teaching load across the current teaching staff.",
      },
      { property: "og:title", content: "Timetable & Teacher Load Balancer" },
      {
        property: "og:description",
        content: "Create weekly class timetables and spread teaching periods evenly across available teachers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <TimetablePage />
    </AppShell>
  ),
});

const ALL_SECTIONS = "all";

function TimetablePage() {
  const { canManageMasters } = useSession();
  const [classId, setClassId] = useState("");
  const [sectionId, setSectionId] = useState(ALL_SECTIONS);

  const { data: classes = [] } = useQuery({ queryKey: ["classes"], queryFn: fetchClasses });
  const { data: sections = [] } = useQuery({ queryKey: ["sections"], queryFn: fetchSections });
  const { data: periods = [] } = useQuery({ queryKey: ["timetable-periods"], queryFn: fetchTimetablePeriods });
  const { data: teachers = [] } = useQuery({ queryKey: ["teachers"], queryFn: fetchTeachers });
  const { data: years = [] } = useQuery({ queryKey: ["academic-years"], queryFn: fetchAcademicYears });
  const { data: allEntries = [] } = useQuery({
    queryKey: ["timetable-entries", "all"],
    queryFn: () => fetchTimetableEntries(),
  });

  useEffect(() => {
    if (!classId && classes.length > 0) setClassId(classes[0]!.id);
  }, [classId, classes]);

  const classSections = useMemo(
    () => sections.filter((section) => section.class_id === classId),
    [sections, classId],
  );

  useEffect(() => {
    setSectionId(classSections[0]?.id ?? ALL_SECTIONS);
  }, [classId, classSections]);


  const currentYear = years.find((year) => year.is_current) ?? years[0] ?? null;

  const entriesForGrid = useMemo(
    () =>
      allEntries.filter(
        (entry) =>
          entry.class_id === classId &&
          (sectionId === ALL_SECTIONS ? entry.section_id === null : entry.section_id === sectionId),
      ),
    [allEntries, classId, sectionId],
  );

  return (
    <div className="grid gap-5 p-4 sm:p-6">
      <PageHeader
        title="Timetable & teacher load"
        description="Plan the weekly timetable, then equalize the teaching load across your current teachers."
        actions={
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="mr-2 size-4" /> Print
          </Button>
        }
      />

      {!canManageMasters && (
        <Card className="border-amber-500/40 bg-amber-500/10 print:hidden">
          <CardContent className="pt-6 text-sm">
            Timetable editing is read-only for your account. Sign in as a{" "}
            <span className="font-medium">Super Admin</span> or{" "}
            <span className="font-medium">Principal</span> to assign subjects and teachers to periods.
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="grid" className="grid gap-4">
        <TabsList className="w-full justify-start overflow-x-auto print:hidden">
          <TabsTrigger value="grid">Class timetable</TabsTrigger>
          <TabsTrigger value="load">Load balancing</TabsTrigger>
          <TabsTrigger value="teachers">Teachers</TabsTrigger>
        </TabsList>

        <TabsContent value="grid" className="grid gap-4">
          <Card className="border-border/60 bg-card/70 backdrop-blur print:hidden">
            <CardContent className="grid gap-3 pt-6 sm:grid-cols-2 lg:grid-cols-4">
              <div className="grid gap-1.5">
                <Label>Class</Label>
                <Select value={classId} onValueChange={setClassId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select class" />
                  </SelectTrigger>
                  <SelectContent>
                    {classes.map((item) => (
                      <SelectItem key={item.id} value={item.id}>
                        {item.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>Section</Label>
                <Select value={sectionId} onValueChange={setSectionId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Whole class" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_SECTIONS}>Whole class</SelectItem>
                    {classSections.map((section) => (
                      <SelectItem key={section.id} value={section.id}>
                        Section {section.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid gap-1.5 sm:col-span-2">
                <Label>Academic year</Label>
                <div className="flex h-9 items-center gap-2 rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
                  <CalendarRange className="size-4" />
                  {currentYear?.name ?? "No academic year set"}
                </div>
              </div>
            </CardContent>
          </Card>

          {classId ? (
            <TimetableGrid
              classId={classId}
              sectionId={sectionId === ALL_SECTIONS ? null : sectionId}
              academicYearId={currentYear?.id ?? null}
              periods={periods}
              teachers={teachers}
              entries={entriesForGrid}
              allEntries={allEntries}
              canEdit={canManageMasters}
            />
          ) : (
            <Card className="border-border/60 bg-card/70">
              <CardContent className="py-10 text-center text-muted-foreground">
                Create classes first, then build their timetable here.
              </CardContent>
            </Card>
          )}
        </TabsContent>

        <TabsContent value="load">
          <TeacherLoadPanel
            teachers={teachers}
            entries={allEntries}
            periods={periods}
            canEdit={canManageMasters}
          />
        </TabsContent>

        <TabsContent value="teachers">
          <TeacherManager teachers={teachers} canEdit={canManageMasters} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
