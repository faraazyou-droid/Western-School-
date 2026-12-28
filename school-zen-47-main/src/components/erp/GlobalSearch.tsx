import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Search } from "lucide-react";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Button } from "@/components/ui/button";
import { fetchStudents } from "@/lib/erp/api";

/** Instant global student search: admission no, name, parent, phone, roll no, student ID. */
export function GlobalSearch() {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [debounced, setDebounced] = useState("");
  const navigate = useNavigate();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDebounced(term), 180);
    return () => clearTimeout(timer.current);
  }, [term]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const { data: students = [] } = useQuery({
    queryKey: ["global-search", debounced],
    queryFn: () => fetchStudents(debounced),
    enabled: open,
  });

  return (
    <>
      <Button
        variant="outline"
        onClick={() => setOpen(true)}
        className="h-9 w-full justify-start gap-2 text-muted-foreground sm:w-72"
      >
        <Search className="size-4" />
        <span className="truncate text-sm">Search students…</span>
        <kbd className="ml-auto hidden rounded border bg-muted px-1.5 text-[10px] sm:inline">⌘K</kbd>
      </Button>

      <CommandDialog open={open} onOpenChange={setOpen}>
        <CommandInput
          value={term}
          onValueChange={setTerm}
          placeholder="Admission no, name, parent, phone, roll no…"
        />
        <CommandList>
          <CommandEmpty>No students found.</CommandEmpty>
          <CommandGroup heading="Students">
            {students.slice(0, 25).map((student) => (
              <CommandItem
                key={student.id}
                value={`${student.admission_no} ${student.first_name} ${student.last_name} ${student.father_name ?? ""} ${student.guardian_phone ?? ""}`}
                onSelect={() => {
                  setOpen(false);
                  navigate({ to: "/fees", search: { student: student.id } });
                }}
              >
                <div className="flex w-full items-center justify-between gap-3">
                  <span className="truncate">
                    {student.first_name} {student.last_name}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {student.admission_no} · {student.classes?.name ?? "—"} {student.sections?.name ?? ""}
                  </span>
                </div>
              </CommandItem>
            ))}
          </CommandGroup>
        </CommandList>
      </CommandDialog>
    </>
  );
}
