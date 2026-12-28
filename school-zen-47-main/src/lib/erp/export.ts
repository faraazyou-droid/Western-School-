/** Excel / CSV / PDF export helpers used by reports, ledgers and receipts. */
import jsPDF from "jspdf";
import * as XLSX from "xlsx";
import { SCHOOL } from "./format";

export type Row = Record<string, string | number>;

export function exportExcel(rows: Row[], fileName: string, sheet = "Sheet1") {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, sheet);
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
}

export function exportCsv(rows: Row[], fileName: string) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, `${fileName}.csv`);
}

export function exportPdfTable(title: string, rows: Row[], fileName: string) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const columns = rows.length ? Object.keys(rows[0]!) : [];
  const marginX = 32;
  let y = 48;

  doc.setFontSize(15);
  doc.text(SCHOOL.name, marginX, y);
  doc.setFontSize(11);
  y += 18;
  doc.text(title, marginX, y);
  y += 8;
  doc.setDrawColor(180);
  doc.line(marginX, y, 810, y);
  y += 18;

  const colWidth = columns.length ? (778 - marginX) / columns.length : 0;
  doc.setFontSize(9);
  columns.forEach((column, index) => doc.text(String(column), marginX + index * colWidth, y));
  y += 6;
  doc.line(marginX, y, 810, y);
  y += 14;

  for (const row of rows) {
    if (y > 560) {
      doc.addPage();
      y = 48;
    }
    columns.forEach((column, index) => {
      doc.text(String(row[column] ?? ""), marginX + index * colWidth, y, { maxWidth: colWidth - 6 });
    });
    y += 14;
  }

  doc.save(`${fileName}.pdf`);
}

/** Renders a DOM node to a single-page PDF using the browser print pipeline fallback. */
export function exportNodeAsPdf(node: HTMLElement, fileName: string) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const text = node.innerText.split("\n").filter((line) => line.trim().length > 0);
  let y = 56;
  doc.setFontSize(10);
  for (const line of text) {
    if (y > 780) {
      doc.addPage();
      y = 56;
    }
    doc.text(line, 48, y, { maxWidth: 500 });
    y += 15;
  }
  doc.save(`${fileName}.pdf`);
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  URL.revokeObjectURL(url);
}

export function importExcel(file: File): Promise<Row[]> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const workbook = XLSX.read(reader.result, { type: "array" });
        const first = workbook.SheetNames[0];
        if (!first) return resolve([]);
        resolve(XLSX.utils.sheet_to_json<Row>(workbook.Sheets[first]!));
      } catch (error) {
        reject(error as Error);
      }
    };
    reader.onerror = () => reject(new Error("Could not read the file"));
    reader.readAsArrayBuffer(file);
  });
}
