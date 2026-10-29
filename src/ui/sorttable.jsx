import React from "react";
import { columnSortKind, compareCells, contactIdForName, isPersonColumn } from "../lib/tablesort.js";
import { OPEN_RECORD } from "../lib/runtime.js";
import { useRemembered } from "./remember.js";

// ════ SortTable (0.9.102; rows open people since 0.9.104) ════
// A drop-in for <table> in the live reports:
// - Click a column heading to put the rows in that column's order, click again to reverse. Names
//   sort by last name; money, numbers and dates by value; blanks last. A trailing "Total…" row
//   stays at the bottom. The order is remembered (by the table's headings) while Hestia is open,
//   so coming back from a person you opened finds the table as you left it.
// - A row that names a contact opens that person when clicked (anywhere on the row except its own
//   buttons, links and boxes). Back on their page returns to the report.
//
// It reads the table it is given (thead > tr > th, tbody > tr > td), so a report only swaps
// <table> for <SortTable>. Tables it can't safely re-order — a row with merged cells, a
// "nothing here" row, grouped rows — keep their order and get no clickable headings.
// Rows are React elements with their own keys, so re-ordering never mixes up their buttons.
// The arrows are drawn by CSS from data-sortdir (HestiaApp's global styles), so a heading's
// text stays exactly as written.

// the visible text of a React node
function textOf(node) {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (node.props) return textOf(node.props.children);
  return "";
}
const cellsOf = (row) => React.Children.toArray(row.props.children).filter((c) => React.isValidElement(c));
const isTotalRow = (row) => { const c = cellsOf(row)[0]; return !!c && /^(grand )?(sub)?total\b/i.test(textOf(c).trim()); };
const INTERACTIVE = "button, a, input, select, textarea, label, [role=button]";

// A row that names a known contact in a people column (Member, Donor, Name, …), made to open them.
// Rows that already do something when clicked keep their own behaviour.
function linkRow(r, personCols) {
  if (!personCols.length || !React.isValidElement(r) || r.type !== "tr" || r.props.onClick) return r;
  let id = null, who = "";
  const cells = cellsOf(r);
  for (const i of personCols) { const t = cells[i] ? textOf(cells[i]).trim() : ""; const hit = contactIdForName(t); if (hit) { id = hit; who = t; break; } }
  if (!id) return r;
  return React.cloneElement(r, {
    "data-open": "contact:" + id, title: "Open " + who,
    style: { ...(r.props.style || {}), cursor: "pointer" },
    onClick: (e) => { if (e.target && e.target.closest && e.target.closest(INTERACTIVE)) return; if (OPEN_RECORD) OPEN_RECORD({ kind: "contact", id }); },
  });
}

function SortTable({ children, ...tableProps }) {
  const kids = React.Children.toArray(children);
  const thead = kids.find((k) => React.isValidElement(k) && k.type === "thead");
  const tbody = kids.find((k) => React.isValidElement(k) && k.type === "tbody");
  const headRows = thead ? React.Children.toArray(thead.props.children).filter((r) => React.isValidElement(r)) : [];
  const heads = headRows.length === 1 && headRows[0].type === "tr" ? cellsOf(headRows[0]) : [];
  const labels = heads.map((h) => textOf(h).trim());
  const [sort, setSort] = useRemembered("sorttable:" + labels.join("|"), null); // { i, dir }

  if (!thead || !tbody || !heads.length) return <table {...tableProps}>{children}</table>;
  const rows = React.Children.toArray(tbody.props.children).filter((r) => React.isValidElement(r));
  let end = rows.length; while (end > 0 && isTotalRow(rows[end - 1])) end--;
  const body = rows.slice(0, end), tail = rows.slice(end);
  const sortable = heads.length > 1 && body.length > 1 && body.every((r) => r.type === "tr" && cellsOf(r).length === heads.length && !cellsOf(r).some((c) => c.props && Number(c.props.colSpan) > 1));

  const personCols = labels.map((l, i) => (isPersonColumn(l) ? i : -1)).filter((i) => i >= 0);
  let ordered = body;
  if (sortable && sort && labels[sort.i]) {
    const vals = body.map((r) => textOf(cellsOf(r)[sort.i]));
    const kind = columnSortKind(labels[sort.i], vals);
    ordered = body.map((r, n) => ({ r, n, v: vals[n] }))
      .sort((a, b) => compareCells(a.v, b.v, kind, sort.dir) || a.n - b.n)
      .map((x) => x.r);
  }
  const click = (i) => setSort((s) => (s && s.i === i ? { i, dir: s.dir === "asc" ? "desc" : "asc" } : { i, dir: "asc" }));
  const headCells = !sortable ? heads : heads.map((h, i) => {
    if (!labels[i]) return h; // an unlabeled column (buttons) isn't sortable
    const on = sort && sort.i === i;
    return React.cloneElement(h, { key: h.key || "h" + i, "aria-sort": on ? (sort.dir === "asc" ? "ascending" : "descending") : undefined },
      <span role="button" tabIndex={0} title={`Sort by ${labels[i]}`} data-sorthead={labels[i]} data-sortdir={on ? sort.dir : "none"}
        onClick={() => click(i)} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); click(i); } }}
        style={{ cursor: "pointer", userSelect: "none" }}>
        {h.props.children}
      </span>);
  });
  return (
    <table {...tableProps}>
      {kids.map((k) => {
        if (k === thead) return React.cloneElement(thead, { key: thead.key || "thead" }, React.cloneElement(headRows[0], { key: headRows[0].key || "hr" }, headCells));
        if (k === tbody) return React.cloneElement(tbody, { key: tbody.key || "tbody" }, [...ordered.map((r) => linkRow(r, personCols)), ...tail]);
        return k;
      })}
    </table>
  );
}

export { SortTable };
