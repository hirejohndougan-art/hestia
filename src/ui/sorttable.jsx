import React, { useState } from "react";
import { columnSortKind, compareCells } from "../lib/tablesort.js";

// ════ SortTable (0.9.102) ════
// A drop-in for <table> in the live reports: click a column heading to put the rows in that
// column's order, click again to reverse. Names sort by last name; money, numbers and dates by
// value; blanks last. A trailing "Total…" row stays at the bottom.
//
// It reads the table it is given (thead > tr > th, tbody > tr > td), so a report only swaps
// <table> for <SortTable>. Tables it can't safely re-order — a row with merged cells, a
// "nothing here" row, grouped rows — are shown exactly as built, without clickable headings.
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

function SortTable({ children, ...tableProps }) {
  const [sort, setSort] = useState(null); // { i, dir }
  const kids = React.Children.toArray(children);
  const thead = kids.find((k) => React.isValidElement(k) && k.type === "thead");
  const tbody = kids.find((k) => React.isValidElement(k) && k.type === "tbody");
  const plain = <table {...tableProps}>{children}</table>;
  if (!thead || !tbody) return plain;
  const headRows = React.Children.toArray(thead.props.children).filter((r) => React.isValidElement(r));
  if (headRows.length !== 1 || headRows[0].type !== "tr") return plain;
  const heads = cellsOf(headRows[0]);
  const rows = React.Children.toArray(tbody.props.children).filter((r) => React.isValidElement(r));
  let end = rows.length; while (end > 0 && isTotalRow(rows[end - 1])) end--;
  const body = rows.slice(0, end), tail = rows.slice(end);
  const sortable = heads.length > 1 && body.length > 1 && body.every((r) => r.type === "tr" && cellsOf(r).length === heads.length && !cellsOf(r).some((c) => c.props && Number(c.props.colSpan) > 1));
  if (!sortable) return plain;

  const labels = heads.map((h) => textOf(h).trim());
  let ordered = body;
  if (sort && labels[sort.i]) {
    const vals = body.map((r) => textOf(cellsOf(r)[sort.i]));
    const kind = columnSortKind(labels[sort.i], vals);
    ordered = body.map((r, n) => ({ r, n, v: vals[n] }))
      .sort((a, b) => compareCells(a.v, b.v, kind, sort.dir) || a.n - b.n)
      .map((x) => x.r);
  }
  const click = (i) => setSort((s) => (s && s.i === i ? { i, dir: s.dir === "asc" ? "desc" : "asc" } : { i, dir: "asc" }));
  const headCells = heads.map((h, i) => {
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
        if (k === tbody) return React.cloneElement(tbody, { key: tbody.key || "tbody" }, [...ordered, ...tail]);
        return k;
      })}
    </table>
  );
}

export { SortTable };
