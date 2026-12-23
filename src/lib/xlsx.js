// Excel workbooks for the grant library (0.9.106).
//
// Writing and reading real .xlsx files uses exceljs (MIT), loaded only when someone exports or
// imports, so it costs nothing at start-up. Reading also accepts .csv (Excel's "CSV UTF-8").
// Everything happens on this computer; no file leaves it except where you save it.
import { OPP_COLUMNS, oppToRow } from "./grantlib.js";
import { parseCSV, readCSVText } from "./csvimport.js";

async function loadExcel() { const m = await import("exceljs"); return m.default || m; }

// a workbook with the library sheet (header row bold and frozen, column widths, dates and money
// formatted) and an "About these columns" sheet explaining each column
async function libraryWorkbook(opps, { template } = {}) {
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  wb.creator = "Hestia"; wb.created = new Date();
  const ws = wb.addWorksheet("Grant library", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = OPP_COLUMNS.map((c) => ({ header: c.header, key: c.key, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE8E8E8" } };
  const rows = template
    ? [oppToRow({ funder: "Example Foundation", program: "Local history grants", funderType: "Foundation", focus: "History, preservation", eligibility: "501(c)(3) in Texas", geography: "Texas",
        amountMin: 1000, amountMax: 10000, deadline: `${new Date().getFullYear() + 1}-03-01`, cycle: "yearly", fit: 4, status: "Watching", website: "https://example.org", source: "Delete this example row" })]
    : (opps || []).map(oppToRow);
  rows.forEach((r) => ws.addRow(r));
  OPP_COLUMNS.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    if (c.type === "date") col.numFmt = "yyyy-mm-dd";
    if (c.type === "money") col.numFmt = "$#,##0";
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: OPP_COLUMNS.length } };
  const about = wb.addWorksheet("About these columns");
  about.columns = [{ header: "Column", key: "h", width: 18 }, { header: "What to put in it", key: "d", width: 90 }];
  about.getRow(1).font = { bold: true };
  OPP_COLUMNS.forEach((c) => about.addRow({ h: c.header, d: c.help || "" }));
  about.addRow({});
  about.addRow({ h: "Importing", d: "Hestia reads the first sheet. Only Funder is required; leave other cells blank if you don't know them. Columns can be in any order, and unknown columns are ignored. Hestia shows what will be added and changed before saving anything." });
  return wb;
}
async function downloadWorkbook(wb, filename) {
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
async function exportLibraryXLSX(opps, filename) { await downloadWorkbook(await libraryWorkbook(opps), filename); }
async function downloadLibraryTemplate(filename) { await downloadWorkbook(await libraryWorkbook([], { template: true }), filename); }

// a cell as plain data: text, a number, or a Date (formulas give their result; links their text)
function cellValue(v) {
  if (v == null) return "";
  if (v instanceof Date || typeof v === "number" || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "object") {
    if ("result" in v) return cellValue(v.result);
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text || "").join("");
    if ("text" in v) return cellValue(v.text);
    if ("hyperlink" in v) return String(v.hyperlink || "");
  }
  return String(v);
}
// A chosen file's first sheet (or a CSV) as rows of cells: [[header…], [cell…], …]
async function readSheetFile(file) {
  const name = String((file && file.name) || "").toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) return parseCSV(await readCSVText(file));
  if (!name.endsWith(".xlsx")) throw new Error("Choose an Excel workbook (.xlsx) or a CSV file. Older .xls files: open them in Excel and Save As .xlsx first.");
  const ExcelJS = await loadExcel();
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0]; if (!ws) return [];
  const rows = [];
  ws.eachRow({ includeEmpty: false }, (row) => { const vals = row.values.slice(1).map(cellValue); rows.push(vals); });
  const width = rows.reduce((m, r) => Math.max(m, r.length), 0);
  return rows.map((r) => { const out = r.slice(); while (out.length < width) out.push(""); return out; });
}

export { exportLibraryXLSX, downloadLibraryTemplate, readSheetFile, libraryWorkbook, cellValue };
