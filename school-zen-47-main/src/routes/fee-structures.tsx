import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { z } from "zod";
import { ListTree, Plus, Trash2 } from "lucide-react";
import { AppShell } from "@/components/erp/AppShell";
import { PageHeader, StatCard } from "@/components/erp/StatCard";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  createFeeStructure,
  fetchAcademicYears,
  fetchClasses,
  fetchFeeCategories,
  fetchFeeStructures,
} from "@/lib/erp/api";
import { inr, titleCase } from "@/lib/erp/format";
import { useSession } from "@/hooks/useSession";

export const Route = createFileRoute("/fee-structures")({
  head: () => ({
    meta: [
      { title: "Fee Structures — Western English School ERP" },
      {
        name: "description",
        content: "Define class-wise fee structures with heads, amounts, instalment frequency and due days for each academic year.",
      },
      { property: "og:title", content: "Fee Structures" },
      { property: "og:description", content: "Build class-wise fee heads, amounts and instalment schedules." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => (
    <AppShell>
      <FeeStructuresPage />
    </AppShell>
  ),
});

type Frequency = "monthly" | "quarterly" | "half_yearly" | "annual" | "one_time";
const FREQUENCIES: Frequency[] = ["monthly", "quarterly", "half_yearly", "annual", "one_time"];

interface DraftItem {
  category_id: string;
  amount: string;
  frequency: Frequency;
  due_day: string;
  extension_limit_days: string;
  late_interest_rate: string;
}

const headerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  class_id: z.string().uuid(),
  academic_year_id: z.string().uuid(),
});

function FeeStructuresPage() {
  const queryClient = useQueryClient();
  const { canManageMasters } = useSession();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [classId, setClassId] = useState("");
  const [yearId, setYearId] = useState("");
  const [items, setItems] = useState<DraftItem[]>([
    { category_id: "", amount: "", frequency: "monthly", due_day: "10", extension_limit_days: "0", late_interest_rate: "0" },
  ]);

  const { data: structures = [], isPending } = useQuery({ queryKey: ["fee-structures"], queryFn: fetchFeeStructures });
  const { data: classes = [] } = useQuery({ queryKey: ["classes"], queryFn: fetchClasses });
  const { data: years = [] } = useQuery({ queryKey: ["academic-years"], queryFn: fetchAcademicYears });
  const { data: categories = [] } = useQuery({ queryKey: ["fee-categories"], queryFn: fetchFeeCategories });

  const totalAnnual = useMemo(
    () =>
      structures.reduce(
        (sum, structure) =>
          sum +
          structure.fee_structure_items.reduce((inner, item) => {
            const periods =
              item.frequency === "monthly"
                ? 12
                : item.frequency === "quarterly"
                  ? 4
                  : item.frequency === "half_yearly"
                    ? 2
                    : 1;
            return inner + Number(item.amount) * periods;
          }, 0),
        0,
      ),
    [structures],
  );

  const create = useMutation({
    mutationFn: async () => {
      const header = headerSchema.safeParse({ name, class_id: classId, academic_year_id: yearId });
      if (!header.success) throw new Error("Enter a name and pick a class plus academic year");
      const parsedItems = items
        .filter((item) => item.category_id && item.amount)
        .map((item) => ({
          category_id: item.category_id,
          amount: Number(item.amount),
          frequency: item.frequency,
          due_day: Math.min(28, Math.max(1, Number(item.due_day) || 10)),
          extension_limit_days: Math.min(366, Math.max(0, Number(item.extension_limit_days) || 0)),
          late_interest_rate: Math.min(100, Math.max(0, Number(item.late_interest_rate) || 0)),
        }));
      if (parsedItems.length === 0) throw new Error("Add at least one fee head with an amount");
      if (parsedItems.some((item) => !Number.isFinite(item.amount) || item.amount <= 0))
        throw new Error("Fee amounts must be positive numbers");
      return createFeeStructure({ ...header.data, items: parsedItems });
    },
    onSuccess: () => {
      toast.success("Fee structure created");
      setOpen(false);
      setName("");
       setItems([{ category_id: "", amount: "", frequency: "monthly", due_day: "10", extension_limit_days: "0", late_interest_rate: "0" }]);
      queryClient.invalidateQueries({ queryKey: ["fee-structures"] });
    },
    onError: (error) => toast.error((error as Error).message),
  });

  return (
    <>
      <PageHeader
        title="Fee Structures"
        description="Class-wise fee heads, instalment frequency and due days used to build every student ledger."
        actions={
          canManageMasters && (
            <Dialog open={open} onOpenChange={setOpen}>
              <DialogTrigger asChild>
                <Button size="sm">
                  <Plus className="mr-2 size-4" /> New structure
                </Button>
              </DialogTrigger>
              <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
                <DialogHeader>
                  <DialogTitle>New fee structure</DialogTitle>
                </DialogHeader>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="grid gap-1.5">
                    <Label>Name</Label>
                    <Input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
                  </div>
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
                    <Label>Academic year</Label>
                    <Select value={yearId} onValueChange={setYearId}>
                      <SelectTrigger>
                        <SelectValue placeholder="Select year" />
                      </SelectTrigger>
                      <SelectContent>
                        {years.map((year) => (
                          <SelectItem key={year.id} value={year.id}>
                            {year.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <div className="grid gap-2">
                  <Label>Fee heads</Label>
                  {items.map((item, index) => (
                    <div key={index} className="grid gap-2 sm:grid-cols-[1fr_120px_150px_90px_110px_110px_40px]">
                      <Select
                        value={item.category_id}
                        onValueChange={(value) =>
                          setItems(items.map((row, i) => (i === index ? { ...row, category_id: value } : row)))
                        }
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Fee head" />
                        </SelectTrigger>
                        <SelectContent>
                          {categories.map((category) => (
                            <SelectItem key={category.id} value={category.id}>
                              {category.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={item.amount}
                        inputMode="numeric"
                        placeholder="Amount"
                        onChange={(event) =>
                          setItems(items.map((row, i) => (i === index ? { ...row, amount: event.target.value } : row)))
                        }
                      />
                      <Input
                        value={item.extension_limit_days}
                        inputMode="numeric"
                        placeholder="Extension days"
                        aria-label="Extension limit in days"
                        onChange={(event) =>
                          setItems(items.map((row, i) => (i === index ? { ...row, extension_limit_days: event.target.value } : row)))
                        }
                      />
                      <Input
                        value={item.late_interest_rate}
                        inputMode="decimal"
                        placeholder="Late % / 30 days"
                        aria-label="Late interest rate per 30 days"
                        onChange={(event) =>
                          setItems(items.map((row, i) => (i === index ? { ...row, late_interest_rate: event.target.value } : row)))
                        }
                      />
                      <Select
                        value={item.frequency}
                        onValueChange={(value) =>
                          setItems(
                            items.map((row, i) => (i === index ? { ...row, frequency: value as Frequency } : row)),
                          )
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {FREQUENCIES.map((frequency) => (
                            <SelectItem key={frequency} value={frequency}>
                              {titleCase(frequency)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <Input
                        value={item.due_day}
                        inputMode="numeric"
                        placeholder="Due day"
                        onChange={(event) =>
                          setItems(items.map((row, i) => (i === index ? { ...row, due_day: event.target.value } : row)))
                        }
                      />
                      <Button
                        variant="ghost"
                        size="icon"
                        onClick={() => setItems(items.filter((_, i) => i !== index))}
                        disabled={items.length === 1}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  ))}
                  <Button
                    variant="outline"
                    size="sm"
                    className="justify-self-start"
                    onClick={() =>
                       setItems([
                         ...items,
                         { category_id: "", amount: "", frequency: "monthly", due_day: "10", extension_limit_days: "0", late_interest_rate: "0" },
                       ])
                    }
                  >
                    <Plus className="mr-2 size-4" /> Add head
                  </Button>
                </div>

                <DialogFooter>
                  <Button onClick={() => create.mutate()} disabled={create.isPending}>
                    {create.isPending ? "Saving…" : "Create structure"}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          )
        }
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard
          label="Structures"
          value={String(structures.length)}
          icon={<ListTree className="size-4" />}
          tone="primary"
        />
        <StatCard label="Fee heads defined" value={String(categories.length)} />
        <StatCard label="Combined annual value" value={inr(totalAnnual)} tone="success" />
      </div>

      {structures.length === 0 && (
        <div className="panel py-10 text-center text-muted-foreground">
          {isPending ? "Loading fee structures…" : "No fee structures yet. Create one to start billing students."}
        </div>
      )}

      <div className="grid gap-4">
        {structures.map((structure) => (
          <Card key={structure.id} className="border-border/60 bg-card/70 backdrop-blur">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle className="text-base">
                {structure.name}
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {structure.classes?.name ?? "—"} · {structure.academic_years?.name ?? "—"}
                </span>
              </CardTitle>
              <Badge variant="secondary">{structure.fee_structure_items.length} heads</Badge>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Fee head</TableHead>
                    <TableHead>Frequency</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                     <TableHead className="text-right">Due day</TableHead>
                     <TableHead className="text-right">Extension</TableHead>
                     <TableHead className="text-right">Late interest</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {structure.fee_structure_items.map((item) => (
                    <TableRow key={item.id}>
                      <TableCell>{item.fee_categories?.name ?? "Fee"}</TableCell>
                      <TableCell>{titleCase(item.frequency)}</TableCell>
                      <TableCell className="text-right tabular-nums">{inr(Number(item.amount))}</TableCell>
                      <TableCell className="text-right tabular-nums">{item.due_day}</TableCell>
                      <TableCell className="text-right tabular-nums">{item.extension_limit_days} days</TableCell>
                      <TableCell className="text-right tabular-nums">{Number(item.late_interest_rate)}% / 30d</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        ))}
      </div>
    </>
  );
}
