import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Download, GraduationCap } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { fetchExams, fetchMarks, fetchSubjects } from "@/lib/erp/api";
import { exportExcel } from "@/lib/erp/export";
import { shortDate } from "@/lib/erp/format";

export const Route = createFileRoute("/academics")({
  head: () => ({
    meta: [
      { title: "Academics — Western English School ERP" },
      {
        name: "description",
        content: "Subjects, exam calendar and exam-wise marks with averages, pass rates and Excel export.",
      },
      { property: "og:title", content: "Academics & Exam Results" },
      { property: "og:description", content: "Review subjects, exams and student marks in one place." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <AcademicsPage />
    </AppShell>
  ),
});

function AcademicsPage() {
  const [examId, setExamId] = useState("");

  const { data: subjects = [] } = useQuery({ queryKey: ["subjects"], queryFn: fetchSubjects });
  const { data: exams = [] } = useQuery({ queryKey: ["exams"], queryFn: fetchExams });
  const { data: marks = [] } = useQuery({
    queryKey: ["marks", examId],
    queryFn: () => fetchMarks(examId),
    enabled: Boolean(examId),
  });

  useEffect(() => {
    if (!examId && exams.length > 0) setExamId(exams[0]!.id);
  }, [examId, exams]);

  const stats = useMemo(() => {
    if (marks.length === 0) return { average: 0, passRate: 0, top: 0 };
    const percentages = marks.map((row) => (Number(row.marks_obtained) / Math.max(1, Number(row.max_marks))) * 100);
    const average = percentages.reduce((sum, value) => sum + value, 0) / percentages.length;
    const passRate = (percentages.filter((value) => value >= 33).length / percentages.length) * 100;
    return { average, passRate, top: Math.max(...percentages) };
  }, [marks]);

  function exportMarks() {
    exportExcel(
      marks.map((row) => ({
        "Admission No": row.students?.admission_no ?? "—",
        Student: `${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim(),
        Subject: row.subjects?.name ?? "—",
        Obtained: Number(row.marks_obtained),
        Max: Number(row.max_marks),
        Grade: row.grade ?? "—",
      })),
      "exam-marks",
      "Marks",
    );
  }

  return (
    <>
      <PageHeader title="Academics" description="Subjects, exam calendar and exam-wise results." />

      <Tabs defaultValue="results" className="grid gap-4">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="results">Exam results</TabsTrigger>
          <TabsTrigger value="exams">Exams</TabsTrigger>
          <TabsTrigger value="subjects">Subjects</TabsTrigger>
        </TabsList>

        <TabsContent value="results" className="grid gap-4">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatCard
              label="Mark entries"
              value={String(marks.length)}
              icon={<GraduationCap className="size-4" />}
              tone="primary"
            />
            <StatCard label="Average score" value={`${stats.average.toFixed(1)}%`} />
            <StatCard label="Pass rate" value={`${stats.passRate.toFixed(1)}%`} tone="success" />
            <StatCard label="Highest" value={`${stats.top.toFixed(1)}%`} tone="warning" />
          </div>

          <div className="panel grid gap-3 p-4 sm:grid-cols-[1fr_auto] sm:items-end">
            <div className="grid gap-1.5">
              <Label>Exam</Label>
              <Select value={examId} onValueChange={setExamId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select exam" />
                </SelectTrigger>
                <SelectContent>
                  {exams.map((exam) => (
                    <SelectItem key={exam.id} value={exam.id}>
                      {exam.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button variant="outline" size="sm" onClick={exportMarks} disabled={marks.length === 0}>
              <Download className="mr-2 size-4" /> Export marks
            </Button>
          </div>

          <div className="panel overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Admission no</TableHead>
                  <TableHead>Student</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead className="text-right">Marks</TableHead>
                  <TableHead className="text-right">Grade</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {marks.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="tabular-nums">{row.students?.admission_no ?? "—"}</TableCell>
                    <TableCell>{`${row.students?.first_name ?? ""} ${row.students?.last_name ?? ""}`.trim() || "—"}</TableCell>
                    <TableCell>{row.subjects?.name ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">
                      {Number(row.marks_obtained)} / {Number(row.max_marks)}
                    </TableCell>
                    <TableCell className="text-right">{row.grade ?? "—"}</TableCell>
                  </TableRow>
                ))}
                {marks.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className="py-10 text-center text-muted-foreground">
                      No marks recorded for this exam yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="exams">
          <div className="panel overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Exam</TableHead>
                  <TableHead>Starts</TableHead>
                  <TableHead>Ends</TableHead>
                  <TableHead className="text-right">Max marks</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {exams.map((exam) => (
                  <TableRow key={exam.id}>
                    <TableCell className="font-medium">{exam.name}</TableCell>
                    <TableCell>{exam.start_date ? shortDate(exam.start_date) : "—"}</TableCell>
                    <TableCell>{exam.end_date ? shortDate(exam.end_date) : "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{exam.max_marks}</TableCell>
                  </TableRow>
                ))}
                {exams.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={4} className="py-10 text-center text-muted-foreground">
                      No exams scheduled yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>

        <TabsContent value="subjects">
          <div className="panel overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subject</TableHead>
                  <TableHead>Code</TableHead>
                  <TableHead>Class</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {subjects.map((subject) => (
                  <TableRow key={subject.id}>
                    <TableCell className="font-medium">
                      <span className="inline-flex items-center gap-2">
                        <BookOpen className="size-4 text-muted-foreground" />
                        {subject.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{subject.code ?? "—"}</Badge>
                    </TableCell>
                    <TableCell>{subject.classes?.name ?? "All classes"}</TableCell>
                  </TableRow>
                ))}
                {subjects.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={3} className="py-10 text-center text-muted-foreground">
                      No subjects added yet.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </TabsContent>
      </Tabs>
    </>
  );
}
