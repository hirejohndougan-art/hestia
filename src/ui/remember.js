import { useState, useCallback } from "react";

// useRemembered (0.9.104): useState that survives leaving the page and coming back.
//
// Opening a person from a report leaves the Reports page, so the report's own state (which report,
// its filters, dates and sort order) would reset when you come back. Keeping it here, keyed by a
// name, means the report reopens exactly as you left it. Kept in memory only, for this session:
// restarting Hestia starts the reports fresh.
const MEMORY = new Map();

function useRemembered(key, initial) {
  const [value, setValue] = useState(() => (MEMORY.has(key) ? MEMORY.get(key) : (typeof initial === "function" ? initial() : initial)));
  const set = useCallback((next) => {
    setValue((prev) => {
      const v = typeof next === "function" ? next(prev) : next;
      MEMORY.set(key, v);
      return v;
    });
  }, [key]);
  return [value, set];
}

export { useRemembered };
